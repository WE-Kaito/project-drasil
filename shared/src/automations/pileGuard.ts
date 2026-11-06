import type { ReducerContext } from '../reducers/context';
import { resolveCard } from '../reducers/context';
import type { PileZone } from '../types/state';

/**
 * Pile type guard (human 2026-11-06, divergence #95): Digi-Eggs never go into the deck, every
 * other card (tokens included) never into the egg deck. A UI rule for the own player's moves (drag
 * & drop, "Move to…", choose mode); the reducer and the server do not enforce it (manual
 * simulator). Shuffle / draw / hatch / mulligan are unaffected.
 */

/** Whether a card id is a Digi-Egg; `undefined` when the id resolves to nothing (unknown card). */
export function isEggCard(ctx: ReducerContext, cardId: string): boolean | undefined {
  const card = resolveCard(ctx, cardId);
  return card ? card.cardType === 'Digi-Egg' : undefined;
}

/**
 * Whether every card of `cardIds` (one card, a selection or a stack) may be placed into `zone`:
 * the deck takes no egg, the egg deck only eggs; any other zone takes everything. A group is
 * accepted only when every card fits (one wrong card rejects the whole move). Unknown ids never
 * block a move (no catalog entry, nothing to judge).
 */
export function canPlaceInPile(
  ctx: ReducerContext,
  cardIds: readonly string[],
  zone: PileZone,
): boolean {
  if (zone !== 'deck' && zone !== 'eggDeck') return true;
  return cardIds.every((id) => {
    const egg = isEggCard(ctx, id);
    return egg === undefined || egg === (zone === 'eggDeck');
  });
}
