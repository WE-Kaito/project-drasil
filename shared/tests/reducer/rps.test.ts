import { describe, expect, it } from 'vitest';
import { RPS_CHOICES, isRpsChoice, rpsWinner, type RpsChoice, type Seat } from '../../src';

describe('rpsWinner (ADR-061)', () => {
  const cases: [RpsChoice, RpsChoice, Seat | null][] = [
    ['scissors', 'scissors', null],
    ['stone', 'stone', null],
    ['paper', 'paper', null],
    ['scissors', 'paper', 0],
    ['stone', 'scissors', 0],
    ['paper', 'stone', 0],
    ['paper', 'scissors', 1],
    ['scissors', 'stone', 1],
    ['stone', 'paper', 1],
  ];

  it.each(cases)('%s vs %s → %s', (a, b, winner) => {
    expect(rpsWinner(a, b)).toBe(winner);
  });

  it('covers all 9 combinations', () => {
    const seen = new Set(cases.map(([a, b]) => `${a}-${b}`));
    for (const a of RPS_CHOICES)
      for (const b of RPS_CHOICES) expect(seen.has(`${a}-${b}`)).toBe(true);
  });

  it('isRpsChoice accepts only the three moves', () => {
    for (const c of RPS_CHOICES) expect(isRpsChoice(c)).toBe(true);
    for (const v of ['rock', '', null, undefined, 1, {}]) expect(isRpsChoice(v)).toBe(false);
  });
});
