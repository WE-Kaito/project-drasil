import { describe, expect, it } from 'vitest';
import { FALLBACK_CARD, sortStacks, type Card, type Stack } from '../src';

const stack = (
  key: string,
  dp: number | null,
  level: number | null,
  playCost: number | null,
): Stack => {
  const card: Card = {
    ...FALLBACK_CARD,
    uniqueCardNumber: key,
    cardNumber: key,
    dp,
    level,
    playCost,
  };
  return { key, card, count: 1 };
};

// Legacy order as given; A and D tie on every field, N has no values at all.
const STACKS = [
  stack('A', 5000, 4, 5),
  stack('N', null, null, null),
  stack('B', 3000, 3, 7),
  stack('C', 12000, 6, 2),
  stack('D', 5000, 4, 5),
  stack('E', null, 5, null),
];

const keys = (stacks: Stack[]) => stacks.map((s) => s.key);

describe('sortStacks', () => {
  it('neutral keeps the legacy order and returns a new array', () => {
    for (const [key, dir] of [
      [null, null],
      ['dp', null],
      [null, 'asc'],
    ] as const) {
      const sorted = sortStacks(STACKS, key, dir);
      expect(keys(sorted)).toEqual(['A', 'N', 'B', 'C', 'D', 'E']);
      expect(sorted).not.toBe(STACKS);
    }
  });

  it('dp desc / asc, nulls last, ties in legacy order', () => {
    expect(keys(sortStacks(STACKS, 'dp', 'desc'))).toEqual(['C', 'A', 'D', 'B', 'N', 'E']);
    expect(keys(sortStacks(STACKS, 'dp', 'asc'))).toEqual(['B', 'A', 'D', 'C', 'N', 'E']);
  });

  it('level desc / asc, nulls last', () => {
    expect(keys(sortStacks(STACKS, 'level', 'desc'))).toEqual(['C', 'E', 'A', 'D', 'B', 'N']);
    expect(keys(sortStacks(STACKS, 'level', 'asc'))).toEqual(['B', 'A', 'D', 'E', 'C', 'N']);
  });

  it('cost sorts by playCost, nulls last', () => {
    expect(keys(sortStacks(STACKS, 'cost', 'desc'))).toEqual(['B', 'A', 'D', 'C', 'N', 'E']);
    expect(keys(sortStacks(STACKS, 'cost', 'asc'))).toEqual(['C', 'A', 'D', 'B', 'N', 'E']);
  });

  it('zero is a value, not null', () => {
    const zero = [stack('Z', 0, 0, 0), stack('N', null, null, null), stack('P', 1, 1, 1)];
    expect(keys(sortStacks(zero, 'dp', 'asc'))).toEqual(['Z', 'P', 'N']);
    expect(keys(sortStacks(zero, 'dp', 'desc'))).toEqual(['P', 'Z', 'N']);
  });

  it('does not mutate the input', () => {
    const copy = [...STACKS];
    sortStacks(STACKS, 'dp', 'asc');
    expect(STACKS).toEqual(copy);
  });
});
