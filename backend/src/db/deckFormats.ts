import {
  allowedFormats,
  deckHasCustomCards,
  deckTraits,
  normalizeFormats,
  type DeckFormat,
} from '@drasil/shared';
import { and, eq } from 'drizzle-orm';
import { getCardIndex } from '../cards/cardIndex';
import { db } from './client';
import { decks } from './schema';

/** The formats of two lists with the current card set (ADR-080); null before the first load. */
export function computeFormats(
  main: readonly string[],
  egg: readonly string[],
): DeckFormat[] | null {
  const index = getCardIndex();
  return index ? allowedFormats({ main, egg }, index) : null;
}

/**
 * A row's formats: the stored value, else (a row the boot refresh has not reached yet) computed
 * from the current card set, else none. A deck with custom cards has none (ADR-096), whatever a row
 * saved before that rule still holds.
 */
export function rowFormats(row: {
  main: readonly string[];
  egg: readonly string[];
  allowedFormats: readonly string[] | null;
}): DeckFormat[] {
  if (deckHasCustomCards(row)) return [];
  if (row.allowedFormats) return normalizeFormats(row.allowedFormats);
  return computeFormats(row.main, row.egg) ?? [];
}

const same = (a: readonly string[] | null | undefined, b: readonly string[]) =>
  a != null && a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Recomputes every deck's stored formats (ADR-080) and traits (ADR-082) with the current card set
 * and writes the rows whose values changed: the backfill of the rows from before migrations 0012
 * (formats) and 0013 (traits), and the follow-up of a changed ban list (a deploy) or card set
 * (rarities, traits). Run after each card set load; a no-op before the first one. Returns the
 * number of rows written.
 */
export async function refreshDeckFormats(database = db): Promise<number> {
  const index = getCardIndex();
  if (!index) return 0;
  const rows = await database
    .select({
      id: decks.id,
      main: decks.main,
      egg: decks.egg,
      allowedFormats: decks.allowedFormats,
      traits: decks.traits,
    })
    .from(decks);
  let written = 0;
  for (const row of rows) {
    const formats = allowedFormats(row, index);
    const traits = deckTraits(row.main, row.egg, index);
    if (same(row.allowedFormats, formats) && same(row.traits, traits)) continue;
    // `updatedAt` stays: the user did not change the deck. Only while the lists are still the
    // ones computed from: a save in between already stored its own formats.
    const updated = await database
      .update(decks)
      .set({ allowedFormats: formats, traits })
      .where(and(eq(decks.id, row.id), eq(decks.main, row.main), eq(decks.egg, row.egg)))
      .returning({ id: decks.id });
    written += updated.length;
  }
  return written;
}
