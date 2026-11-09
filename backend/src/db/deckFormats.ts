import { allowedFormats, normalizeFormats, type DeckFormat } from '@drasil/shared';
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
 * from the current card set, else none.
 */
export function rowFormats(row: {
  main: readonly string[];
  egg: readonly string[];
  allowedFormats: readonly string[] | null;
}): DeckFormat[] {
  if (row.allowedFormats) return normalizeFormats(row.allowedFormats);
  return computeFormats(row.main, row.egg) ?? [];
}

const same = (a: readonly string[] | null, b: readonly string[]) =>
  a !== null && a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Recomputes every deck's stored formats with the current card set and writes the rows whose value
 * changed (ADR-080): the backfill of the rows from before migration 0012, and the follow-up of a
 * changed ban list (a deploy) or card set (rarities). Run after each card set load; a no-op
 * before the first one. Returns the number of rows written.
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
    })
    .from(decks);
  let written = 0;
  for (const row of rows) {
    const formats = allowedFormats(row, index);
    if (same(row.allowedFormats, formats)) continue;
    // `updatedAt` stays: the user did not change the deck. Only while the lists are still the
    // ones computed from: a save in between already stored its own formats.
    const updated = await database
      .update(decks)
      .set({ allowedFormats: formats })
      .where(and(eq(decks.id, row.id), eq(decks.main, row.main), eq(decks.egg, row.egg)))
      .returning({ id: decks.id });
    written += updated.length;
  }
  return written;
}
