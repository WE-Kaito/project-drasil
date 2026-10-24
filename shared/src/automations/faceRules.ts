import type { ZoneKind } from './zoneRules';

/**
 * Facing after a move (legacy server `shouldBeFaceDown` / `shouldBeFaceUp`, checked in that order):
 * 1. to hand / deck / eggDeck → face down (server matched "Deck", which also hits "EggDeck");
 * 2. from eggDeck, or to reveal / trash → face up;
 * 3. from hand (to anything else) → face up;
 * 4. otherwise unchanged.
 * An explicit `faceUp` on the action overrides this (security drop buttons, training).
 */
export function faceUpAfterMove(from: ZoneKind, to: ZoneKind, current: boolean): boolean {
  if (to === 'hand' || to === 'deck' || to === 'eggDeck') return false;
  if (from === 'eggDeck' || to === 'reveal' || to === 'trash') return true;
  if (from === 'hand') return true;
  return current;
}
