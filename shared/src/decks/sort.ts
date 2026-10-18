import type { Card } from '../types/card';

const TYPE_ORDER: Readonly<Record<string, number>> = {
  'Digi-Egg': 0,
  Option: 1,
  Tamer: 2,
  Digimon: 3,
  'Digimon/Option': 3,
};

// The three comparators are the old app's (useDeckStates.ts), including their JS semantics:
// unknown types and falsy levels compare equal, `cardNumber` is compared with `<`/`>`.
function compareCardNumbers(a: Card, b: Card) {
  const x = a.cardNumber as string;
  const y = b.cardNumber as string;
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

function compareCardLevels(a: Card, b: Card) {
  if (a.level === null && b.level === null) return 0;
  if (a.level === null) return -1;
  if (b.level === null) return 1;
  if (a.level && b.level && a.level < b.level) return -1;
  if (a.level && b.level && a.level > b.level) return 1;
  return 0;
}

function compareCardTypes(a: Card, b: Card) {
  const x = TYPE_ORDER[a.cardType] as number;
  const y = TYPE_ORDER[b.cardType] as number;
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

/**
 * Deck display order (old `sortCards`): three stable sorts in sequence (card number, then level
 * with null first, then type Digi-Egg < Option < Tamer < Digimon), so type is the primary key.
 * Pure: returns a new array. Feed `[...egg, ...main]`: eggs and main share one stack area.
 */
export function sortDeck(cards: readonly Card[]): Card[] {
  const sorted = [...cards];
  sorted.sort(compareCardNumbers);
  sorted.sort(compareCardLevels);
  sorted.sort(compareCardTypes);
  return sorted;
}

/** One stack of identical cards (same unique card number, so alt arts stack separately). */
export interface Stack {
  key: string;
  card: Card;
  count: number;
}

/**
 * Groups sorted cards into stacks in order of first appearance. A `Map` keeps the sorted order for
 * every key; the old plain object enumerated integer-like keys (the fallback card "1110101") first
 * (divergence #4).
 */
export function groupStacks(cards: readonly Card[]): Stack[] {
  const stacks = new Map<string, Stack>();
  for (const card of cards) {
    const stack = stacks.get(card.uniqueCardNumber);
    if (stack) stack.count++;
    else stacks.set(card.uniqueCardNumber, { key: card.uniqueCardNumber, card, count: 1 });
  }
  return [...stacks.values()];
}
