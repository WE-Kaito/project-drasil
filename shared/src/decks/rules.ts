import { CARD_IMAGE_BASE_URL, FALLBACK_CARD, FALLBACK_CARD_NUMBER, type Card } from '../types/card';
import type { CardIndex } from './resolveCard';
import { sortDeck } from './sort';

/** Deck size limits and the copy limit (old `useDeckStates.addCardToDeck`). */
export const MAX_MAIN = 50;
export const MAX_EGG = 5;
export const MAX_COPIES = 4;
export const DECK_NAME_MAX = 35;
/** Default name of a new deck. */
export const NEW_DECK_NAME = 'New Deck';
/** Decks per account (old app: 16, client-side only; divergence #17). */
export const MAX_DECKS = 40; // raised from 32 (human 2026-11-17)

/** Base numbers whose "Rule" effect lifts the copy limit in the main deck (old `cardsWithoutLimit`). */
export const CARDS_WITHOUT_LIMIT: ReadonlySet<string> = new Set([
  'BT11-061',
  'EX2-046',
  'BT6-085',
  'BT22-079',
  'EX9-048',
  'EX11-027',
]);

/** The two lists of a deck, one unique card number per copy. */
export interface DeckLists {
  main: readonly string[];
  egg: readonly string[];
}

export type AddCardResult =
  | { ok: true; target: 'main' | 'egg' }
  | { ok: false; reason: 'egg_full' | 'main_full' | 'copy_limit' };

/** Deck entry → card as the deckbuilder loads decks: exact unique number, else the fallback card. */
export const deckCard = (index: CardIndex, id: string): Card => index.byId.get(id) ?? FALLBACK_CARD;

/** Copies in `list` whose card has this base number (`null` counts with `null`, as before). */
function copies(list: readonly string[], cardNumber: string | null, index: CardIndex): number {
  let count = 0;
  for (const id of list) if (deckCard(index, id).cardNumber === cardNumber) count++;
  return count;
}

/** No copy limit: a "Rule" card (main deck only) or the fallback card. */
const unlimited = (card: Card, target: 'main' | 'egg') =>
  card.cardNumber === FALLBACK_CARD_NUMBER ||
  (target === 'main' && card.cardNumber !== null && CARDS_WITHOUT_LIMIT.has(card.cardNumber));

const targetOf = (card: Card) => (card.cardType === 'Digi-Egg' ? 'egg' : 'main');

/**
 * Whether `card` may be added: Digi-Eggs go to the egg deck (at most 5, at most 4 per base
 * number), everything else to the main deck (at most 50, at most 4 per base number unless
 * exempt). Bans and one-copy restrictions do not block (the ready chip reports them).
 */
export function canAddCard(deck: DeckLists, card: Card, index: CardIndex): AddCardResult {
  const target = targetOf(card);
  const list = deck[target];
  if (target === 'egg' && list.length >= MAX_EGG) return { ok: false, reason: 'egg_full' };
  if (target === 'main' && list.length >= MAX_MAIN) return { ok: false, reason: 'main_full' };
  if (!unlimited(card, target) && copies(list, card.cardNumber, index) >= MAX_COPIES) {
    return { ok: false, reason: 'copy_limit' };
  }
  return { ok: true, target };
}

/** Adds one copy at the front of its list (old order); returns `deck` itself when not allowed. */
export function addCard<T extends DeckLists>(deck: T, card: Card, index: CardIndex): T {
  const check = canAddCard(deck, card, index);
  if (!check.ok) return deck;
  return { ...deck, [check.target]: [card.uniqueCardNumber, ...deck[check.target]] };
}

/** Removes the last copy of `id`; returns `list` itself when it has none. */
export function removeOne(list: readonly string[], id: string): readonly string[] {
  const at = list.lastIndexOf(id);
  if (at === -1) return list;
  return [...list.slice(0, at), ...list.slice(at + 1)];
}

/** Removes one copy of `id` from the main deck, else from the egg deck. */
export function removeFromDeck<T extends DeckLists>(deck: T, id: string): T {
  const main = removeOne(deck.main, id);
  if (main !== deck.main) return { ...deck, main };
  const egg = removeOne(deck.egg, id);
  return egg === deck.egg ? deck : { ...deck, egg };
}

/**
 * True when the deck holds more copies of this card's base number than allowed (more than 4 in
 * its list, unless exempt there). Drives the stack's warning glow.
 */
export function isOverCopyLimit(card: Card, deck: DeckLists, index: CardIndex): boolean {
  return (['main', 'egg'] as const).some(
    (target) =>
      !unlimited(card, target) && copies(deck[target], card.cardNumber, index) > MAX_COPIES,
  );
}

export type DeckIssue = 'name' | 'main_size' | 'egg_size';

/**
 * Save checks: name at most 35 characters and not blank, main deck 1..50 cards, egg deck 0..5.
 */
export function validateDeck(deck: { name: string } & DeckLists): DeckIssue[] {
  const issues: DeckIssue[] = [];
  if (deck.name.trim().length < 1 || deck.name.length > DECK_NAME_MAX) issues.push('name');
  if (deck.main.length < 1 || deck.main.length > MAX_MAIN) issues.push('main_size');
  if (deck.egg.length > MAX_EGG) issues.push('egg_size');
  return issues;
}

/**
 * Ids in the old save order (`sortCards`: type, then level, then base number; stable). Unknown ids
 * sort as the fallback card but keep their own id.
 */
export function sortDeckIds(ids: readonly string[], index: CardIndex): string[] {
  const cards = ids.map((id) => ({ ...deckCard(index, id), uniqueCardNumber: id }));
  return sortDeck(cards).map((card) => card.uniqueCardNumber);
}

/** Image code of a card (`cardImageUrl(code) === card.imgUrl`), else its unique number. */
export function coverCode(card: Card): string {
  const { imgUrl } = card;
  if (imgUrl.startsWith(CARD_IMAGE_BASE_URL) && imgUrl.endsWith('.webp')) {
    return imgUrl.slice(CARD_IMAGE_BASE_URL.length, -'.webp'.length);
  }
  return card.uniqueCardNumber;
}

/**
 * Cover when none was chosen (old `saveDeck`): the last card of the sorted main deck, else of the
 * sorted egg deck, else none.
 */
export function defaultCover(
  main: readonly string[],
  egg: readonly string[],
  index: CardIndex,
): string | null {
  const last = sortDeckIds(main, index).at(-1) ?? sortDeckIds(egg, index).at(-1);
  return last === undefined ? null : coverCode(deckCard(index, last));
}

/** True when some deck entry shows this cover (its image code, or the id itself). */
export function hasCoverCard(deck: DeckLists, cover: string, index: CardIndex): boolean {
  return [...deck.main, ...deck.egg].some(
    (id) => id === cover || coverCode(deckCard(index, id)) === cover,
  );
}

/**
 * The cover after a change: kept while a card of the deck still shows it, otherwise the default
 * cover (`defaultCover`, `null` for an empty deck). `null` (not chosen yet) stays `null`.
 */
export function reconcileCover(
  deck: DeckLists & { coverCardNumber: string | null },
  index: CardIndex,
): string | null {
  const cover = deck.coverCardNumber;
  if (cover === null || hasCoverCard(deck, cover, index)) return cover;
  return defaultCover(deck.main, deck.egg, index);
}
