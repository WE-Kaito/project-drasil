import {
  NO_INHERITED_SOURCES,
  inheritedSources,
  linkedCardsInfo,
  resolveGameCard,
  type BoardStack,
  type GameState,
  type InheritedSource,
  type LinkedCardsInfo,
  type PlayerState,
  type ReducerContext,
} from '@drasil/shared';

/**
 * Per-stack details of a stack top (legacy `inheritCardInfo` / `linkCardInfo`): the digivolution
 * sources' inherited effects ("DIGIVOLUTION CARDS") and the linked cards ("LINKED CARDS").
 * Computed once per stack object in the game store's write path for both seats (the reducer's
 * structural sharing keeps unchanged stacks identical), so the details only look them up; the
 * same stack content always yields the same reference, so selectors stay quiet until it changes.
 */
interface StackDetails {
  inherited: readonly InheritedSource[];
  linked: LinkedCardsInfo | null;
}

const cache = new WeakMap<BoardStack, StackDetails>();

function details(stack: BoardStack, ctx: ReducerContext): StackDetails {
  let d = cache.get(stack);
  if (!d) {
    const catalog = (id: string) => resolveGameCard(ctx, id);
    d = {
      inherited: inheritedSources(stack.cards, catalog),
      linked: linkedCardsInfo(stack.linked, catalog),
    };
    cache.set(stack, d);
  }
  return d;
}

const stacksOf = (p: PlayerState): BoardStack[] =>
  p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;

/** Precomputes the details of every stack of both seats (no-op for unchanged stacks). */
export function warmStackDetails(game: GameState, ctx: ReducerContext | null): void {
  if (!ctx) return;
  for (const p of game.players) for (const s of stacksOf(p)) details(s, ctx);
}

/**
 * The stack whose top card is `uid` (battle area or breeding, either seat), else null: under
 * cards, linked cards, piles and the hand have no stack details (legacy `inheritAllowed`).
 */
function stackOfTop(game: GameState, uid: string): BoardStack | null {
  for (const p of game.players)
    for (const s of stacksOf(p)) if (s.cards.at(-1)?.uid === uid) return s;
  return null;
}

/** "DIGIVOLUTION CARDS" of the card `uid`: its stack's sources when it is a stack top. */
export function inheritedForCard(
  game: GameState,
  ctx: ReducerContext | null,
  uid: string | null,
): readonly InheritedSource[] {
  const stack = ctx && uid ? stackOfTop(game, uid) : null;
  return stack && ctx ? details(stack, ctx).inherited : NO_INHERITED_SOURCES;
}

/**
 * "LINKED CARDS" of the card `uid`: its stack's linked cards when it is a battle-area top (legacy
 * link fields belong to `Digi1..16` only; the breeding area has none).
 */
export function linkedForCard(
  game: GameState,
  ctx: ReducerContext | null,
  uid: string | null,
): LinkedCardsInfo | null {
  const stack = ctx && uid ? stackOfTop(game, uid) : null;
  if (!stack || !ctx) return null;
  const breeding = game.players.some((p) => p.breedingArea === stack);
  return breeding ? null : details(stack, ctx).linked;
}
