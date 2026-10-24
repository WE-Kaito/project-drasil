import type { PlayerState, Stack } from '../types/state';

/** All stacks of a seat: battle area (left → right), then the breeding stack. */
export const stacksOf = (p: PlayerState): Stack[] =>
  p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;

/**
 * Deterministic stack id: `s-<uid of the founding card>`, suffixed `~2`, `~3`, … if that id is taken
 * (the same card can found a stack again while its old stack still exists). No randomness, so every
 * client derives the same id.
 */
export function makeStackId(p: PlayerState, founderUid: string): string {
  const taken = new Set(stacksOf(p).map((s) => s.id));
  const base = `s-${founderUid}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}~${n}`)) n++;
  return `${base}~${n}`;
}

/** A stack disappears once it has neither cards nor linked cards (battle area re-packs, no gaps). */
export const isEmptyStack = (s: Stack): boolean => s.cards.length === 0 && s.linked.length === 0;

/** Legacy `isSickStack`: the top card carries the SICK keyword. */
export const isSickStack = (s: Stack): boolean =>
  s.cards.at(-1)?.modifiers.keywords.includes('SICK') ?? false;

/** Legacy `areCardsSuspended()`: any battle-area or breeding stack of the seat is suspended. */
export const anySuspended = (p: PlayerState): boolean => stacksOf(p).some((s) => s.suspended);

/** Unsuspend every stack except sick ones; untouched stacks keep their identity. */
export function unsuspendStacks(p: PlayerState): PlayerState {
  const fix = (s: Stack): Stack =>
    s.suspended && !isSickStack(s) ? { ...s, suspended: false } : s;
  const battleArea = p.battleArea.map(fix);
  const changedBattle = battleArea.some((s, i) => s !== p.battleArea[i]);
  const breedingArea = p.breedingArea ? fix(p.breedingArea) : null;
  if (!changedBattle && breedingArea === p.breedingArea) return p;
  return { ...p, battleArea: changedBattle ? battleArea : p.battleArea, breedingArea };
}
