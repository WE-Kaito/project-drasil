import { createHash } from 'node:crypto';
import type { Card } from '@drasil/shared';
import type { CardDb } from './cardDb';
import { getCards, setCards } from './cardStore';
import {
  CARD_MAPPING_VERSION,
  UPSTREAM_CARDS_URL,
  UPSTREAM_EXTRA_CARDS_URLS,
  mapUpstreamCard,
} from './mapUpstreamCard';
import { isOfferedCard } from './offeredCards';

export const SYNC_TIMEOUT_MS = 30_000;
/** A card list older than this is refetched. */
export const SYNC_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How often the age rule is checked. */
export const SYNC_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export interface SyncDeps {
  fetch: typeof globalThis.fetch;
  now: () => Date;
  db: CardDb;
  log: Pick<Console, 'info' | 'warn' | 'error'>;
  timeoutMs?: number;
  /**
   * Runs after the in-memory card set changed (boot load, an updated sync), e.g. to refresh the
   * decks' stored formats (ADR-080). Its failure is logged, never thrown.
   */
  onCardsChanged?: () => Promise<unknown>;
}

/** Prefix of the stored hash: the mapping version the stored cards were mapped with. */
const HASH_PREFIX = `m${CARD_MAPPING_VERSION}:`;

/**
 * Stored hash of the upstream bodies (main list, then the extra lists that arrived):
 * `m<mapping version>:` + sha256 over them in order, so a new mapping (`CARD_MAPPING_VERSION`)
 * re-maps unchanged bodies instead of skipping them, and the boot sees that the stored cards
 * predate it (`predatesMapping`).
 */
export function sourceHashOf(...bodies: string[]): string {
  const hash = createHash('sha256');
  for (const body of bodies) hash.update(body);
  return HASH_PREFIX + hash.digest('hex');
}

/** The stored sync state was written by an older mapping (or none is stored). */
export const predatesMapping = (state: { sourceHash: string } | null) =>
  !state?.sourceHash.startsWith(HASH_PREFIX);

/**
 * Stored cards of an older mapping (also cards upstream dropped, never re-mapped: rows are not
 * deleted) get the defaults of the newer fields.
 */
const withCurrentFields = (card: Card): Card =>
  'rarity' in card ? card : { ...(card as Card), rarity: null };

async function cardsChanged(deps: SyncDeps) {
  if (!deps.onCardsChanged) return;
  try {
    await deps.onCardsChanged();
  } catch (err) {
    deps.log.error('cards: post-load hook failed', describeError(err));
  }
}

export type SyncResult = 'updated' | 'unchanged' | 'failed';

/**
 * One compact log line for an error: message cut to 200 chars (Drizzle's message embeds the whole
 * query and its params) plus the wrapped driver error's code and message. Never prints params.
 */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err).slice(0, 200);
  const message = err.message.length > 200 ? `${err.message.slice(0, 200)}…` : err.message;
  const cause = err.cause as { code?: unknown; message?: unknown } | undefined;
  const parts = [message];
  if (cause?.code !== undefined) parts.push(`cause.code=${String(cause.code)}`);
  if (typeof cause?.message === 'string') parts.push(`cause=${cause.message.slice(0, 300)}`);
  return parts.join(' | ');
}

async function fetchText(deps: SyncDeps, url: string, signal: AbortSignal): Promise<string> {
  const res = await deps.fetch(url, { signal });
  if (!res.ok) throw new Error(`upstream responded ${res.status}`);
  return await res.text();
}

/** The body's entries; throws unless it is a JSON array. */
function parseList(body: string): unknown[] {
  const raw = JSON.parse(body) as unknown;
  if (!Array.isArray(raw)) throw new Error('upstream body is not an array');
  return raw;
}

/**
 * The main list and, best effort, the extra lists (`UPSTREAM_EXTRA_CARDS_URLS`), under one
 * timeout. The main list must arrive; an extra list that fails or is no JSON array is logged and
 * left out (its cards stay as stored: nothing is deleted).
 */
async function fetchBodies(deps: SyncDeps): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? SYNC_TIMEOUT_MS);
  try {
    const [main, ...extra] = await Promise.all([
      fetchText(deps, UPSTREAM_CARDS_URL, controller.signal),
      ...UPSTREAM_EXTRA_CARDS_URLS.map(async (url) => {
        try {
          const body = await fetchText(deps, url, controller.signal);
          parseList(body);
          return body;
        } catch (err) {
          deps.log.warn('cards: extra list skipped', url, describeError(err));
          return null;
        }
      }),
    ]);
    return [main!, ...extra.filter((body) => body !== null)];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Maps every entry; a malformed card is logged and skipped, never aborting the sync. Upstream
 * repeats some ids (9 on 2026-10-18); the first occurrence wins, as the old frontend's
 * `filter(...)[0]` lookup did (so the main list also wins over an extra list), and one upsert
 * statement may not touch a row twice (Postgres 21000).
 */
function mapAll(raw: readonly unknown[], log: SyncDeps['log']): Card[] {
  const byNumber = new Map<string, Card>();
  let skipped = 0;
  let duplicates = 0;
  for (const entry of raw) {
    try {
      const card = mapUpstreamCard(entry);
      if (!card) skipped++;
      else if (byNumber.has(card.uniqueCardNumber)) duplicates++;
      else byNumber.set(card.uniqueCardNumber, card);
    } catch (err) {
      skipped++;
      const id = (entry as { id?: unknown } | null)?.id;
      log.warn('cards: skipped malformed card', id, describeError(err));
    }
  }
  if (skipped > 0) log.info(`cards: ${skipped} upstream entries skipped`);
  if (duplicates > 0) log.info(`cards: ${duplicates} duplicate upstream ids ignored (first wins)`);
  return [...byNumber.values()];
}

/**
 * Fetches the upstream lists and stores them: unchanged bodies (same sha256) only refresh
 * `fetched_at`; changed ones are upserted in one transaction and swapped into the in-memory store
 * (merged over the previous set; nothing is deleted). Never throws; failures are logged and leave
 * DB and store untouched.
 */
export async function syncCards(deps: SyncDeps): Promise<SyncResult> {
  try {
    const bodies = await fetchBodies(deps);
    const sourceHash = sourceHashOf(...bodies);
    const now = deps.now();
    const state = await deps.db.getSyncState();
    if (state?.sourceHash === sourceHash) {
      await deps.db.touchFetchedAt(now);
      deps.log.info('cards: upstream unchanged');
      return 'unchanged';
    }
    // only the cards we serve: of the Alysion list the starter decks' cards (`isOfferedCard`)
    const mapped = mapAll(bodies.flatMap(parseList), deps.log).filter(isOfferedCard);
    if (mapped.length === 0) throw new Error('upstream list has no valid cards');
    await deps.db.saveCards(mapped, { fetchedAt: now, sourceHash, count: mapped.length });
    setCards([...(getCards() ?? []), ...mapped]);
    deps.log.info(`cards: synced ${mapped.length} cards`);
    await cardsChanged(deps);
    return 'updated';
  } catch (err) {
    deps.log.error('cards: sync failed', describeError(err));
    return 'failed';
  }
}

/** True when there was no successful fetch yet or the last one is at least 24 h old. */
export const isStale = (fetchedAt: Date | undefined, now: Date) =>
  !fetchedAt || now.getTime() - fetchedAt.getTime() >= SYNC_MAX_AGE_MS;

let inFlight: Promise<unknown> | null = null;

/** Syncs when stale; overlapping calls share the running check. */
export function syncIfStale(deps: SyncDeps): Promise<unknown> {
  inFlight ??= (async () => {
    const state = await deps.db.getSyncState();
    if (isStale(state?.fetchedAt, deps.now())) await syncCards(deps);
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/**
 * Boot: load the stored cards into memory, then sync if stale (or at once when the stored cards
 * predate the current mapping, `predatesMapping`), then re-check every hour. Every promise is
 * caught here; nothing escapes as an unhandled rejection.
 */
export function startCardSync(deps: SyncDeps): void {
  const boot = async () => {
    // rows stored before the Alysion rule stay in the table; they are left out here
    const stored = (await deps.db.loadCards()).filter(isOfferedCard);
    if (stored.length > 0) setCards(stored.map(withCurrentFields));
    deps.log.info(`cards: loaded ${stored.length} cards from the database`);
    if (stored.length > 0 && predatesMapping(await deps.db.getSyncState())) {
      deps.log.info('cards: stored cards predate the current mapping, re-syncing');
      if ((await syncCards(deps)) === 'updated') return;
    } else await syncIfStale(deps);
    // An unchanged / failed / skipped sync left the loaded set: refresh its dependants once.
    if (stored.length > 0) await cardsChanged(deps);
  };
  boot().catch((err: unknown) => deps.log.error('cards: boot load failed', describeError(err)));
  setInterval(() => {
    syncIfStale(deps).catch((err: unknown) =>
      deps.log.error('cards: scheduled sync failed', describeError(err)),
    );
  }, SYNC_CHECK_INTERVAL_MS).unref();
}
