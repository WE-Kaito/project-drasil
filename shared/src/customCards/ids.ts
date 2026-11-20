/*
 * Custom card numbers (ADR-091). A saved custom card gets the serial number of its database row,
 * shown as `CUSTOM-` + at least three digits (CUSTOM-001 … CUSTOM-999, CUSTOM-1000 …). The number
 * is both `uniqueCardNumber` and `cardNumber`, so decks, the copy limit and the game resolve it
 * like any other card. No imports: the deck filter and the deck rules use it.
 */

export const CUSTOM_CARD_PREFIX = 'CUSTOM-';

const CUSTOM_ID = /^CUSTOM-(\d{3,})$/;

/** `CUSTOM-001` for 1, `CUSTOM-1000` for 1000. */
export function customCardNumber(serial: number): string {
  if (!Number.isSafeInteger(serial) || serial < 1) throw new RangeError(`bad serial ${serial}`);
  return `${CUSTOM_CARD_PREFIX}${String(serial).padStart(3, '0')}`;
}

/**
 * The serial of a custom card number, or null when `id` is none (only the canonical form:
 * `CUSTOM-01` and `CUSTOM-0001` are not numbers of a saved card).
 */
export function parseCustomCardNumber(id: string): number | null {
  const match = CUSTOM_ID.exec(id);
  if (!match) return null;
  const serial = Number(match[1]);
  if (!Number.isSafeInteger(serial) || serial < 1) return null;
  return customCardNumber(serial) === id ? serial : null;
}

/** Whether a card id / deck entry is a custom card number (approved or not, existing or not). */
export const isCustomCardId = (id: string) => parseCustomCardNumber(id) !== null;

/** Whether a deck holds a custom card (any `CUSTOM-…` entry, also a revoked or deleted one). */
export const deckHasCustomCards = (deck: {
  main: readonly string[];
  egg: readonly string[];
}): boolean => deck.main.some(isCustomCardId) || deck.egg.some(isCustomCardId);
