import type { Stack } from './sort';

/** Deck view sort key: DP, level or play/use cost; `null` = the legacy deck order. */
export type StackSortKey = 'dp' | 'level' | 'cost';
export type StackSortDir = 'asc' | 'desc';

const FIELD = { dp: 'dp', level: 'level', cost: 'playCost' } as const;

/**
 * Deck view sort buttons (divergence #13). Neutral (`key` or `dir` null) returns the legacy order
 * unchanged. Otherwise a stable sort by the numeric field: stacks without a value (`null`) go last
 * in both directions, ties keep their legacy order. Pure: returns a new array.
 */
export function sortStacks(
  stacks: readonly Stack[],
  key: StackSortKey | null,
  dir: StackSortDir | null,
): Stack[] {
  if (key === null || dir === null) return [...stacks];
  const field = FIELD[key];
  const sign = dir === 'asc' ? 1 : -1;
  return [...stacks].sort((a, b) => {
    const x = a.card[field];
    const y = b.card[field];
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * sign;
  });
}
