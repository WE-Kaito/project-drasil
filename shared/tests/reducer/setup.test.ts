import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../src';
import { board, card, ok, p0, rejects, run, uids, withSeat } from './helpers';

const setupAction = {
  type: 'setup' as const,
  seat: 0 as const,
  deck: ['D1', 'D2', 'D3'],
  egg: ['EGG', 'EGG'],
  uids: ['a', 'b', 'c', 'e1', 'e2'],
  deckOrder: [2, 0, 1],
  eggOrder: [1, 0],
};

describe('createInitialState', () => {
  it('starts in BREEDING, boot stage CLEAR, memory 0, empty boards', () => {
    const s = createInitialState();
    expect(s.phase).toBe('BREEDING');
    expect(s.bootStage).toBe(0);
    expect(s.memory).toBe(0);
    expect(s.turn).toBe(0);
    expect(s.startingPlayer).toBeNull();
    expect(s.attackPhase).toBeNull();
    expect(s.indicators).toEqual([]);
    expect(s.highlights).toEqual([]);
    expect(s.players[0]).toEqual(s.players[1]);
    expect(s.players[0].breedingArea).toBeNull();
  });
});

describe('setup', () => {
  it('builds deck and egg deck face down in the supplied order with server uids', () => {
    const s = ok(createInitialState(), setupAction);
    expect(uids(p0(s).deck)).toEqual(['c', 'a', 'b']);
    expect(p0(s).deck.map((c) => c.cardId)).toEqual(['D3', 'D1', 'D2']);
    expect(uids(p0(s).eggDeck)).toEqual(['e2', 'e1']);
    expect([...p0(s).deck, ...p0(s).eggDeck].every((c) => !c.faceUp && c.owner === 0)).toBe(true);
    expect(p0(s).hand).toEqual([]);
  });

  it('gives every card default modifiers with its printed colours', () => {
    const s = ok(createInitialState(), setupAction);
    expect(p0(s).deck[0]!.modifiers).toEqual({
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: [],
      colors: ['Green', 'Black'],
    });
  });

  it('resets the seat board and leaves the other seat alone', () => {
    const before = board({ trash: [card('old')] });
    const s = ok(before, setupAction);
    expect(p0(s).trash).toEqual([]);
    expect(s.players[1]).toBe(before.players[1]);
  });

  it('sets up seat 1 with owner 1', () => {
    const s = ok(createInitialState(), { ...setupAction, seat: 1 });
    expect(s.players[1].deck.every((c) => c.owner === 1)).toBe(true);
    expect(s.players[0].deck).toEqual([]);
  });

  it('rejects a uid count mismatch', () => {
    rejects(createInitialState(), { ...setupAction, uids: ['a'] }, 'uid-count-mismatch');
  });
  it('rejects duplicate uids', () => {
    rejects(
      createInitialState(),
      { ...setupAction, uids: ['a', 'a', 'c', 'e1', 'e2'] },
      'duplicate-uid',
    );
  });
  it('rejects an order that is not a permutation', () => {
    rejects(createInitialState(), { ...setupAction, deckOrder: [0, 0, 1] }, 'bad-order');
    rejects(createInitialState(), { ...setupAction, eggOrder: [0] }, 'bad-order');
  });
});

describe('dealStartingHand', () => {
  const deck = ['1', '2', '3', '4', '5', '6', '7'].map((u) => card(u));
  it('deals 5 from the deck top, face down, in order', () => {
    const s = ok(board({ deck }), { type: 'dealStartingHand', seat: 0 });
    expect(uids(p0(s).hand)).toEqual(['1', '2', '3', '4', '5']);
    expect(uids(p0(s).deck)).toEqual(['6', '7']);
  });
  it('deals what is left when the deck is short', () => {
    const s = ok(board({ deck: deck.slice(0, 2) }), { type: 'dealStartingHand', seat: 0 });
    expect(p0(s).hand).toHaveLength(2);
  });
  it('rejects an empty deck', () => {
    rejects(board({}), { type: 'dealStartingHand', seat: 0 }, 'empty-deck');
  });
});

describe('mulligan', () => {
  const hand = ['h1', 'h2', 'h3', 'h4', 'h5'].map((u) => card(u, 'D1', { faceUp: true }));
  const deck = ['d1', 'd2'].map((u) => card(u));
  it('reshuffles hand + deck with the supplied order and redeals 5 face down', () => {
    const s = ok(board({ hand, deck }), {
      type: 'mulligan',
      seat: 0,
      order: [6, 5, 4, 3, 2, 1, 0],
    });
    expect(uids(p0(s).hand)).toEqual(['d2', 'd1', 'h5', 'h4', 'h3']);
    expect(uids(p0(s).deck)).toEqual(['h2', 'h1']);
    expect(p0(s).hand.every((c) => !c.faceUp)).toBe(true);
  });
  it('rejects an order of the wrong length', () => {
    rejects(board({ hand, deck }), { type: 'mulligan', seat: 0, order: [0, 1] }, 'bad-order');
  });
});

describe('dealSecurity', () => {
  it('deals 5 from the deck top face down, security[0] = old deck[0]', () => {
    const deck = ['1', '2', '3', '4', '5', '6'].map((u) => card(u, 'D1', { faceUp: true }));
    const s = ok(board({ deck }), { type: 'dealSecurity', seat: 0 });
    expect(uids(p0(s).security)).toEqual(['1', '2', '3', '4', '5']);
    expect(p0(s).security.every((c) => !c.faceUp)).toBe(true);
    expect(uids(p0(s).deck)).toEqual(['6']);
  });
  it('rejects an empty deck', () => {
    rejects(board({}), { type: 'dealSecurity', seat: 0 }, 'empty-deck');
  });
});

describe('setBootStage / setStartingPlayer', () => {
  it('sets the boot stage', () => {
    expect(ok(createInitialState(), { type: 'setBootStage', seat: 0, stage: 3 }).bootStage).toBe(3);
  });
  it('rejects an unknown boot stage', () => {
    rejects(
      createInitialState(),
      { type: 'setBootStage', seat: 0, stage: 4 as never },
      'bad-boot-stage',
    );
  });
  it('gives the turn to the starting player and shows the coin flip (boot stage 1)', () => {
    const s = ok(createInitialState(), { type: 'setStartingPlayer', seat: 0, startingPlayer: 1 });
    expect(s.startingPlayer).toBe(1);
    expect(s.turn).toBe(1);
    expect(s.bootStage).toBe(1);
  });
  it('rejects an invalid seat', () => {
    const r = run(createInitialState(), {
      type: 'setStartingPlayer',
      seat: 0,
      startingPlayer: 2 as never,
    });
    expect(r.rejected).toBe('bad-seat');
  });
  it('does not touch the boards', () => {
    const before = withSeat(1, { hand: [card('x')] });
    const s = ok(before, { type: 'setStartingPlayer', seat: 0, startingPlayer: 0 });
    expect(s.players).toBe(before.players);
  });
});
