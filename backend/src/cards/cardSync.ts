import { createHash } from 'node:crypto';
import type { Card } from '@drasil/shared';
import type { CardDb } from './cardDb';
import { getCards, setCards } from './cardStore';
import { UPSTREAM_CARDS_URL, mapUpstreamCard } from './mapUpstreamCard';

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

async function fetchBody(deps: SyncDeps): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? SYNC_TIMEOUT_MS);
  try {
    const res = await deps.fetch(UPSTREAM_CARDS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`upstream responded ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Maps every entry; a malformed card is logged and skipped, never aborting the sync. Upstream
 * repeats some ids (9 on 2026-10-18); the first occurrence wins, as the old frontend's
 * `filter(...)[0]` lookup did, and one upsert statement may not touch a row twice (Postgres 21000).
 */
function mapAll(raw: unknown, log: SyncDeps['log']): Card[] {
  if (!Array.isArray(raw)) throw new Error('upstream body is not an array');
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
 * Fetches the upstream list and stores it: an unchanged body (same sha256) only refreshes
 * `fetched_at`; a changed one is upserted in one transaction and swapped into the in-memory store
 * (merged over the previous set; nothing is deleted). Never throws; failures are logged and leave
 * DB and store untouched.
 */
export async function syncCards(deps: SyncDeps): Promise<SyncResult> {
  try {
    const body = await fetchBody(deps);
    const sourceHash = createHash('sha256').update(body).digest('hex');
    const now = deps.now();
    const state = await deps.db.getSyncState();
    if (state?.sourceHash === sourceHash) {
      await deps.db.touchFetchedAt(now);
      deps.log.info('cards: upstream unchanged');
      return 'unchanged';
    }
    const mapped = mapAll(JSON.parse(body) as unknown, deps.log);
    if (mapped.length === 0) throw new Error('upstream list has no valid cards');
    await deps.db.saveCards(mapped, { fetchedAt: now, sourceHash, count: mapped.length });
    setCards([...(getCards() ?? []), ...mapped]);
    deps.log.info(`cards: synced ${mapped.length} cards`);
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
 * Boot: load the stored cards into memory, then sync if stale, then re-check every hour. Every
 * promise is caught here; nothing escapes as an unhandled rejection.
 */
export function startCardSync(deps: SyncDeps): void {
  const boot = async () => {
    const stored = await deps.db.loadCards();
    if (stored.length > 0) setCards(stored);
    deps.log.info(`cards: loaded ${stored.length} cards from the database`);
    await syncIfStale(deps);
  };
  boot().catch((err: unknown) => deps.log.error('cards: boot load failed', describeError(err)));
  setInterval(() => {
    syncIfStale(deps).catch((err: unknown) =>
      deps.log.error('cards: scheduled sync failed', describeError(err)),
    );
  }, SYNC_CHECK_INTERVAL_MS).unref();
}
