import { STARTER_DECKS, deckHasCustomCards, expandDeck, type DeckFormat } from '@drasil/shared';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { computeFormats, rowFormats } from '../db/deckFormats';
import { decks } from '../db/schema';

/** A deck as the queue and the game room use it, loaded server-side (ADR-060). */
export interface QuickPlayDeck {
  kind: 'mine' | 'starter';
  name: string;
  main: string[];
  egg: string[];
  mainSleeveId: string;
  eggSleeveId: string;
  /** Server-computed formats (ADR-080): stored on own decks, computed for starters. */
  allowedFormats: DeckFormat[];
  /** The deck holds a custom card (ADR-091): never in Quick Play, only in `custom` rooms (ADR-096). */
  hasCustomCards: boolean;
}

/**
 * Loads the deck behind a lobby deck key: `starter:<id>` from the shared starter registry,
 * `mine:<id>` from the database (only the user's own deck). Null for an unknown, foreign or
 * malformed key. Clients never send card lists, so nobody can queue with an arbitrary list.
 */
export async function loadQuickPlayDeck(
  userId: string,
  deckKey: string,
): Promise<QuickPlayDeck | null> {
  const colon = deckKey.indexOf(':');
  if (colon < 0) return null;
  const kind = deckKey.slice(0, colon);
  const id = deckKey.slice(colon + 1);
  if (kind === 'starter') {
    const starter = STARTER_DECKS.find((d) => d.id === id);
    if (!starter) return null;
    const main = expandDeck(starter.main);
    const egg = expandDeck(starter.egg);
    return {
      kind: 'starter',
      name: starter.name,
      main,
      egg,
      mainSleeveId: starter.mainSleeveId,
      eggSleeveId: starter.eggSleeveId,
      allowedFormats: computeFormats(main, egg) ?? [],
      hasCustomCards: false,
    };
  }
  if (kind !== 'mine' || id.length === 0 || id.length > 64) return null;
  const [row] = await db
    .select()
    .from(decks)
    .where(and(eq(decks.id, id), eq(decks.ownerId, userId)))
    .limit(1);
  if (!row) return null;
  return {
    kind: 'mine',
    name: row.name,
    main: row.main,
    egg: row.egg,
    mainSleeveId: row.mainSleeveId,
    eggSleeveId: row.eggSleeveId,
    allowedFormats: rowFormats(row),
    hasCustomCards: deckHasCustomCards(row),
  };
}
