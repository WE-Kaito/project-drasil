import { describe, expect, it } from 'vitest';
import { endedPeeks, isPilePeekRequest, peekEnds, type PeekPile } from '../src/index';
import { card, withSeat } from './reducer/helpers';

/*
 * "Look at top card" (divergence #120 / #125, ADR-085): when a look ends, derived alike by the
 * owner's client and the room; the request shape the room accepts.
 */

const a = card('a');
const b = card('b');
const c = card('c');

describe('peekEnds', () => {
  it('ends when the top card changes or the pile empties', () => {
    expect(peekEnds('a', [a, b], [b])).toBe(true);
    expect(peekEnds('a', [a], [])).toBe(true);
    expect(peekEnds('a', [a, b], [c, a, b])).toBe(true);
  });
  it('ends on a reorder that keeps the top card (shuffle)', () => {
    expect(peekEnds('a', [a, b, c], [a, c, b])).toBe(true);
  });
  it('stays open when a card goes under the pile', () => {
    expect(peekEnds('a', [a, b], [a, b, c])).toBe(false);
  });
});

describe('endedPeeks', () => {
  const closed = { deck: null, eggDeck: null } as Record<PeekPile, string | null>;
  const base = withSeat(1, { deck: [card('x')] }, withSeat(0, { deck: [a, b], eggDeck: [c] }));

  it('lists the open looks whose pile changed, per seat and pile', () => {
    const next = withSeat(0, { deck: [b] }, base);
    expect(
      endedPeeks(
        [
          { deck: 'a', eggDeck: 'c' },
          { deck: 'x', eggDeck: null },
        ],
        base,
        next,
      ),
    ).toEqual([{ seat: 0, pile: 'deck' }]);
  });
  it('keeps looks whose pile is untouched or only grew underneath', () => {
    const next = withSeat(0, { deck: [a, b, c] }, base);
    expect(endedPeeks([{ deck: 'a', eggDeck: 'c' }, closed], base, next)).toEqual([]);
  });
  it('ends every open look once the game has a result', () => {
    const next = { ...base, result: { winner: 1 as const, reason: 'surrendered' as const } };
    expect(
      endedPeeks(
        [
          { deck: 'a', eggDeck: null },
          { deck: 'x', eggDeck: null },
        ],
        base,
        next,
      ),
    ).toEqual([
      { seat: 0, pile: 'deck' },
      { seat: 1, pile: 'deck' },
    ]);
  });
});

describe('isPilePeekRequest', () => {
  it('accepts a pile, an open flag and an optional uid', () => {
    expect(isPilePeekRequest({ pile: 'deck', open: true, uid: 'a' })).toBe(true);
    expect(isPilePeekRequest({ pile: 'eggDeck', open: false })).toBe(true);
  });
  it('rejects anything else', () => {
    expect(isPilePeekRequest(null)).toBe(false);
    expect(isPilePeekRequest({ pile: 'trash', open: true })).toBe(false);
    expect(isPilePeekRequest({ pile: 'deck', open: 'yes' })).toBe(false);
    expect(isPilePeekRequest({ pile: 'deck', open: true, uid: 3 })).toBe(false);
  });
});
