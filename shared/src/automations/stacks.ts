import type { PlayerState, Stack } from '../types/state';
import { withoutSickMarker } from './modifiers';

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

/**
 * SICK cleared at the turn handover (human 2026-11-11, divergence #119): the SICK marker is
 * removed from the top card of every battle-area stack of the seat whose turn ends (the cards
 * `isSickStack` reads; other keywords stay). Breeding area untouched. Untouched stacks keep their
 * identity; nothing sick returns `p` itself.
 */
export function clearSickStacks(p: PlayerState): PlayerState {
  let changed = false;
  const battleArea = p.battleArea.map((s) => {
    if (!isSickStack(s)) return s;
    changed = true;
    const top = s.cards[s.cards.length - 1]!;
    const cards = [
      ...s.cards.slice(0, -1),
      { ...top, modifiers: withoutSickMarker(top.modifiers) },
    ];
    return { ...s, cards };
  });
  return changed ? { ...p, battleArea } : p;
}
