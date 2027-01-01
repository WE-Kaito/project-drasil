import type { BoardStack, GameState } from '@drasil/shared';

// The pure part of the stack sheen (`stackSheen.ts`), free of the DOM for the unit tests.

const stacksOf = (player: GameState['players'][number]): BoardStack[] =>
  player.breedingArea ? [...player.battleArea, player.breedingArea] : player.battleArea;

/**
 * The cards that were just placed on top of a stack that already held a card: the stack's new top
 * card, if it was not in that stack before. A card played to an empty place (a new stack, a
 * hatched egg) has nothing under it and does not shimmer; neither does the card that becomes the
 * top because the one above it left.
 */
export function placedOnTop(prev: GameState, next: GameState): string[] {
  const placed: string[] = [];
  for (const seat of [0, 1] as const) {
    const before = prev.players[seat];
    const after = next.players[seat];
    if (after.battleArea === before.battleArea && after.breedingArea === before.breedingArea)
      continue;
    const known = new Map(stacksOf(before).map((stack) => [stack.id, stack]));
    for (const stack of stacksOf(after)) {
      const old = known.get(stack.id);
      if (stack === old || stack.cards.length < 2) continue;
      const top = stack.cards[stack.cards.length - 1]!;
      // A stack new to the board counts when it is built on cards that lay there before (a move
      // may re-create the stack object's id); a brand-new stack of several cards does not.
      const was = old?.cards ?? [];
      if (was.length === 0 || was.some((card) => card.uid === top.uid)) continue;
      placed.push(top.uid);
    }
  }
  return placed;
}
