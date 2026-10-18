import { isStarterDeckId, type DeckDto, type DeckNotFound } from '@drasil/shared';
import { and, asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { db } from '../db/client';
import { decks, type Deck } from '../db/schema';

const toDeckDto = (deck: Deck): DeckDto => ({
  id: deck.id,
  ownerId: deck.ownerId,
  name: deck.name,
  main: deck.main,
  egg: deck.egg,
  coverCardNumber: deck.coverCardNumber,
  mainSleeveId: deck.mainSleeveId,
  eggSleeveId: deck.eggSleeveId,
  createdAt: deck.createdAt.toISOString(),
  updatedAt: deck.updatedAt.toISOString(),
});

const notFound = { error: 'not_found' } as const satisfies DeckNotFound;

export const deckRoutes = new Hono<{ Variables: SessionVariables }>();

deckRoutes.use(requireSession);

/** The session user's decks, oldest first. */
deckRoutes.get('/', async (c) => {
  const rows = await db
    .select()
    .from(decks)
    .where(eq(decks.ownerId, c.get('user').id))
    .orderBy(asc(decks.createdAt));
  return c.json<DeckDto[]>(rows.map(toDeckDto));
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
