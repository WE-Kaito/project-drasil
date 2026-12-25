import { describe, expect, it } from 'vitest';
import {
  STARTER_DECKS,
  STARTER_MATCHUPS,
  isKnownStarterDeckId,
  nextMatchup,
  resolveDeckPick,
} from '../../src';

/** `ST-n` decks by number, the community decks by name. */
const label = (id: string) => {
  const name = STARTER_DECKS.find((d) => d.id === id)!.name;
  return name.match(/\(ST-(\d+)\)/)?.[1] ?? name;
};

describe('STARTER_MATCHUPS (ADR-066)', () => {
  it('holds the eleven fixed pairs newest first, every id a real starter deck', () => {
    expect(STARTER_MATCHUPS).toHaveLength(11);
    expect(STARTER_MATCHUPS.map(([l, r]) => `${label(l)}-${label(r)}`)).toEqual([
      '25-26',
      'Eater-Hudie',
      'Seven Code-Gaiamon',
      '23-24',
      '20-21',
      '18-19',
      '15-16',
      '14-17',
      '12-13',
      '9-10',
      '7-8',
    ]);
    for (const pair of STARTER_MATCHUPS)
      for (const id of pair) expect(isKnownStarterDeckId(id)).toBe(true);
  });

  it('isKnownStarterDeckId rejects junk', () => {
    expect(isKnownStarterDeckId('starter-nope')).toBe(false);
    expect(isKnownStarterDeckId(42)).toBe(false);
  });
});

describe('nextMatchup', () => {
  it('without a current matchup: any index, wrapped into range', () => {
    expect(nextMatchup(null, 0)).toBe(0);
    expect(nextMatchup(null, 10)).toBe(10);
    expect(nextMatchup(null, 12)).toBe(1);
  });

  it('never returns the current matchup and reaches every other one', () => {
    for (let current = 0; current < STARTER_MATCHUPS.length; current++) {
      const seen = new Set<number>();
      for (let rand = 0; rand < STARTER_MATCHUPS.length - 1; rand++) {
        const next = nextMatchup(current, rand);
        expect(next).not.toBe(current);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(STARTER_MATCHUPS.length);
        seen.add(next);
      }
      expect(seen.size).toBe(STARTER_MATCHUPS.length - 1);
    }
  });
});

describe('resolveDeckPick', () => {
  const matchup = STARTER_MATCHUPS[0]!;
  const [left, right] = matchup;

  it('different decks: each seat its own, not forced', () => {
    expect(resolveDeckPick(matchup, [right, left], 0)).toEqual({
      decks: [right, left],
      forced: false,
    });
    expect(resolveDeckPick(matchup, [left, right], 1)).toEqual({
      decks: [left, right],
      forced: false,
    });
  });

  it('the same deck: the coin assigns both decks, forced', () => {
    expect(resolveDeckPick(matchup, [left, left], 0)).toEqual({
      decks: [left, right],
      forced: true,
    });
    expect(resolveDeckPick(matchup, [left, left], 1)).toEqual({
      decks: [right, left],
      forced: true,
    });
    expect(resolveDeckPick(matchup, [right, right], 1)).toEqual({
      decks: [right, left],
      forced: true,
    });
  });
});
