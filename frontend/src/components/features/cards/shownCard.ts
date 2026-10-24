import {
  FALLBACK_CARD,
  FALLBACK_CARD_NUMBER,
  findToken,
  type Card,
  type CardIndex,
} from '@drasil/shared';

/**
 * Card by unique number for the details view; the fallback card and the board tokens are not in
 * the card list.
 */
export function lookupCard(index: CardIndex | undefined, id: string | null): Card | null {
  if (id === null) return null;
  if (id === FALLBACK_CARD_NUMBER) return FALLBACK_CARD;
  return index?.byId.get(id) ?? findToken(id) ?? null;
}

/**
 * The card the details show (old CardDetails): the hovered card wins over the selected one, field
 * by field without falling back to the selected card's values, except `cardNumber`, which the old
 * code read as `hover?.cardNumber ?? selected?.cardNumber`.
 */
export function shownCard(hover: Card | null, selected: Card | null): Card | null {
  if (!hover) return selected;
  if (hover.cardNumber !== null || !selected) return hover;
  return { ...hover, cardNumber: selected.cardNumber };
}
