import { FALLBACK_CARD, FALLBACK_CARD_NUMBER, type Card } from '../types/card';

/** Lookup tables over the card list: by unique number, and by base number (first card wins). */
export interface CardIndex {
  byId: ReadonlyMap<string, Card>;
  byNumber: ReadonlyMap<string, Card>;
}

export function indexCards(cards: readonly Card[]): CardIndex {
  const byId = new Map<string, Card>();
  const byNumber = new Map<string, Card>();
  for (const card of cards) {
    byId.set(card.uniqueCardNumber, card);
    if (card.cardNumber !== null && !byNumber.has(card.cardNumber)) {
      byNumber.set(card.cardNumber, card);
    }
  }
  return { byId, byNumber };
}

/**
 * Card for a deck entry: exact unique number, else the first card whose base number equals the
 * part before `_` (an unknown alt art shows its base art), else `FALLBACK_CARD`.
 */
export function resolveCard(index: CardIndex, id: string): Card {
  return index.byId.get(id) ?? index.byNumber.get(id.split('_')[0]!) ?? FALLBACK_CARD;
}

/** Number of entries that resolved to the fallback card. */
export const missingCount = (cards: readonly Card[]) =>
  cards.filter((card) => card.cardNumber === FALLBACK_CARD_NUMBER).length;
