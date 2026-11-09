import {
  CARD_ID_MAX,
  allowedFormats,
  DEFAULT_EGG_SLEEVE_ID,
  DEFAULT_SLEEVE_ID,
  EMPTY_STATISTICS,
  MAX_DECKS,
  deckStatistics,
  defaultCover,
  isDeckStatistics,
  isDeckOrderOf,
  isEggSleeveId,
  isSleeveId,
  isStarterDeckId,
  validateDeck,
  type DeckDto,
  type DeckNotFound,
  type DeckOrderError,
  type DeckQuota,
  type DeckStatistics,
  type DeckWriteError,
  type StarterDeckDto,
} from '@drasil/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { getCardIndex, getStarterDtos } from '../cards/cardIndex';
import { db } from '../db/client';
import { rowFormats } from '../db/deckFormats';
import { decks, type Deck } from '../db/schema';

/**
 * Stored statistics; rows from before migration 0005 hold `{}` and are computed from the current
 * card set until their next save (zeros while no card set is loaded).
 */
function statisticsOf(deck: Deck): DeckStatistics {
  if (isDeckStatistics(deck.statistics)) return deck.statistics;
  const index = getCardIndex();
  return index ? deckStatistics(deck.main, deck.egg, index) : EMPTY_STATISTICS;
}

const toDeckDto = (deck: Deck): DeckDto => ({
  id: deck.id,
  ownerId: deck.ownerId,
  name: deck.name,
  main: deck.main,
  egg: deck.egg,
  coverCardNumber: deck.coverCardNumber,
  mainSleeveId: deck.mainSleeveId,
  eggSleeveId: deck.eggSleeveId,
  statistics: statisticsOf(deck),
  allowedFormats: rowFormats(deck),
  createdAt: deck.createdAt.toISOString(),
  updatedAt: deck.updatedAt.toISOString(),
});

const notFound = { error: 'not_found' } as const satisfies DeckNotFound;
const cardsUnavailable = { error: 'cards_unavailable' } as const satisfies DeckWriteError;

type Issues = Extract<DeckWriteError, { error: 'invalid_deck' }>['issues'];

interface DeckInput {
  name: string;
  main: string[];
  egg: string[];
  coverCardNumber?: string;
  mainSleeveId?: string;
  eggSleeveId?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= CARD_ID_MAX);

/** Image codes: letters, digits, `_`, `-`, `.` (e.g. "ST7-09", "P-038_P4-J"). */
const COVER_PATTERN = new RegExp(`^[A-Za-z0-9_.-]{1,${CARD_ID_MAX}}$`);

/** Validates a POST/PUT body; the name is stored as sent (the old app did not trim it). */
function parseDeckInput(
  body: unknown,
): { ok: true; input: DeckInput } | { ok: false; issues: Issues } {
  if (
    !isRecord(body) ||
    typeof body.name !== 'string' ||
    !isIdList(body.main) ||
    !isIdList(body.egg)
  ) {
    return { ok: false, issues: ['body'] };
  }
  const input: DeckInput = { name: body.name, main: body.main, egg: body.egg };
  const issues: Issues = validateDeck(input);
  const { coverCardNumber, mainSleeveId, eggSleeveId } = body;
  if (coverCardNumber !== undefined) {
    if (typeof coverCardNumber === 'string' && COVER_PATTERN.test(coverCardNumber)) {
      input.coverCardNumber = coverCardNumber;
    } else issues.push('cover');
  }
  if (mainSleeveId !== undefined) {
    if (typeof mainSleeveId === 'string' && isSleeveId(mainSleeveId)) {
      input.mainSleeveId = mainSleeveId;
    } else issues.push('main_sleeve');
  }
  if (eggSleeveId !== undefined) {
    if (typeof eggSleeveId === 'string' && isEggSleeveId(eggSleeveId)) {
      input.eggSleeveId = eggSleeveId;
    } else issues.push('egg_sleeve');
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, input };
}

async function readInput(c: Context) {
  const body: unknown = await c.req.json().catch(() => null);
  return parseDeckInput(body);
}

const invalid = (c: Context, issues: Issues) =>
  c.json<DeckWriteError>({ error: 'invalid_deck', issues }, 400);

const ownDecks = (ownerId: string) =>
  db
    .select({ id: decks.id, position: decks.position })
    .from(decks)
    .where(eq(decks.ownerId, ownerId));

/** Display order (ADR-074): position, ties (concurrent creates) by creation, then id. */
const displayOrder = [asc(decks.position), asc(decks.createdAt), asc(decks.id)];

const invalidOrder = { error: 'invalid_order' } as const satisfies DeckOrderError;

export const deckRoutes = new Hono<{ Variables: SessionVariables }>();

deckRoutes.use(requireSession);

// Banned users keep read access (the app shows them the banned page) but may not write.
deckRoutes.on(['POST', 'PUT', 'DELETE'], '*', async (c, next) => {
  const user = c.get('user');
  if (user.banned) return c.json({ error: 'banned', reason: user.banReason }, 403);
  await next();
});

/** The session user's decks in their display order (ADR-074). */
deckRoutes.get('/', async (c) => {
  const rows = await db
    .select()
    .from(decks)
    .where(eq(decks.ownerId, c.get('user').id))
    .orderBy(...displayOrder);
  return c.json<DeckDto[]>(rows.map(toDeckDto));
});

/** Number of own decks and the per-account limit. */
deckRoutes.get('/quota', async (c) => {
  const rows = await ownDecks(c.get('user').id);
  return c.json<DeckQuota>({ count: rows.length, max: MAX_DECKS });
});

/** The starter decks with statistics from the current card set; 503 before the first load. */
deckRoutes.get('/starters', (c) => {
  const starters = getStarterDtos();
  if (!starters) return c.json(cardsUnavailable, 503);
  return c.json<StarterDeckDto[]>(starters);
});

/**
 * One own deck. Unknown and foreign ids answer the same 404 (no 403, so ids of other users' decks
 * do not leak); starter ids live in code and never reach this route.
 */
deckRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  if (isStarterDeckId(id)) return c.json(notFound, 404);
  const [deck] = await db
    .select()
    .from(decks)
    .where(and(eq(decks.id, id), eq(decks.ownerId, c.get('user').id)))
    .limit(1);
  if (!deck) return c.json(notFound, 404);
  return c.json<DeckDto>(toDeckDto(deck));
});

/**
 * New deck: validated, at most `MAX_DECKS` per account (409), cover defaults to the last card of
 * the sorted main deck, sleeves to the defaults; statistics from the current card set (503 until
 * it is loaded, so no deck is stored with wrong statistics).
 */
deckRoutes.post('/', async (c) => {
  const parsed = await readInput(c);
  if (!parsed.ok) return invalid(c, parsed.issues);
  const index = getCardIndex();
  if (!index) return c.json(cardsUnavailable, 503);
  const ownerId = c.get('user').id;
  const owned = await ownDecks(ownerId);
  if (owned.length >= MAX_DECKS) {
    return c.json<DeckWriteError>({ error: 'deck_limit' }, 409);
  }
  // Appended last (ADR-074); the same query serves the limit check, so no extra round trip.
  const position = owned.reduce((max, d) => Math.max(max, d.position), -1) + 1;
  const { name, main, egg } = parsed.input;
  const [row] = await db
    .insert(decks)
    .values({
      ownerId,
      name,
      main,
      egg,
      position,
      coverCardNumber: parsed.input.coverCardNumber ?? defaultCover(main, egg, index) ?? '',
      mainSleeveId: parsed.input.mainSleeveId ?? DEFAULT_SLEEVE_ID,
      eggSleeveId: parsed.input.eggSleeveId ?? DEFAULT_EGG_SLEEVE_ID,
      statistics: deckStatistics(main, egg, index),
      // Server-computed, never taken from the body (ADR-080).
      allowedFormats: allowedFormats({ main, egg }, index),
    })
    .returning();
  if (!row) throw new Error('deck insert returned no row');
  return c.json<DeckDto>(toDeckDto(row), 201);
});

/**
 * Reorders the own decks (ADR-074): the body lists every own deck id exactly once (400
 * `invalid_order` otherwise: missing, foreign, unknown or duplicate ids). One transaction locks the
 * owner's rows, checks the list and rewrites positions 0..n-1 in a single UPDATE. Registered before
 * `/:id` so "order" is never taken for a deck id.
 */
deckRoutes.put('/order', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const deckIds =
    typeof body === 'object' && body !== null ? (body as { deckIds?: unknown }).deckIds : undefined;
  if (!Array.isArray(deckIds) || deckIds.length > MAX_DECKS) return c.json(invalidOrder, 400);
  const ownerId = c.get('user').id;
  const ok = await db.transaction(async (tx) => {
    const owned = await tx
      .select({ id: decks.id })
      .from(decks)
      .where(eq(decks.ownerId, ownerId))
      .for('update');
    if (
      !isDeckOrderOf(
        deckIds,
        owned.map((d) => d.id),
      )
    )
      return false;
    if (deckIds.length === 0) return true;
    const cases = sql.join(
      deckIds.map((id, i) => sql`when ${id} then ${i}`),
      sql` `,
    );
    await tx
      .update(decks)
      .set({ position: sql`(case ${decks.id} ${cases} end)::integer` })
      .where(eq(decks.ownerId, ownerId));
    return true;
  });
  if (!ok) return c.json(invalidOrder, 400);
  return c.body(null, 204);
});

/** Replaces name and lists of an own deck; cover and sleeves only when given. 404 otherwise. */
deckRoutes.put('/:id', async (c) => {
  const id = c.req.param('id');
  const ownerId = c.get('user').id;
  if (isStarterDeckId(id)) return c.json(notFound, 404);
  const parsed = await readInput(c);
  if (!parsed.ok) return invalid(c, parsed.issues);
  const index = getCardIndex();
  if (!index) return c.json(cardsUnavailable, 503);
  const { name, main, egg, coverCardNumber, mainSleeveId, eggSleeveId } = parsed.input;
  const [row] = await db
    .update(decks)
    .set({
      name,
      main,
      egg,
      ...(coverCardNumber !== undefined && { coverCardNumber }),
      ...(mainSleeveId !== undefined && { mainSleeveId }),
      ...(eggSleeveId !== undefined && { eggSleeveId }),
      statistics: deckStatistics(main, egg, index),
      allowedFormats: allowedFormats({ main, egg }, index),
      updatedAt: new Date(),
    })
    .where(and(eq(decks.id, id), eq(decks.ownerId, ownerId)))
    .returning();
  if (!row) return c.json(notFound, 404);
  return c.json<DeckDto>(toDeckDto(row));
});

/** Deletes an own deck; 404 for unknown and foreign ids. */
deckRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const [row] = await db
    .delete(decks)
    .where(and(eq(decks.id, id), eq(decks.ownerId, c.get('user').id)))
    .returning({ id: decks.id });
  if (!row) return c.json(notFound, 404);
  return c.body(null, 204);
});
