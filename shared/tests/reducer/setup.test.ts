import { describe, expect, it } from 'vitest';
import { BLANK_TOKEN_ID, createInitialState } from '../../src';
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
  it('leaves the security stack untouched (dealt before the mulligan, divergence #124)', () => {
    const security = ['s1', 's2', 's3', 's4', 's5'].map((u) => card(u));
    const before = board({ hand, deck, security });
    const s = ok(before, { type: 'mulligan', seat: 0, order: [6, 5, 4, 3, 2, 1, 0] });
    expect(p0(s).security).toBe(p0(before).security);
    expect(uids(p0(s).security)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(uids([...p0(s).hand, ...p0(s).deck]).sort()).toEqual(uids([...hand, ...deck]).sort());
  });
});

describe('game start order (human 2026-11-11, divergence #124)', () => {
  it('security first, then the starting hand from the next deck cards; a mulligan keeps security', () => {
    const ten = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const s0 = ok(createInitialState(), {
      type: 'setup',
      seat: 0,
      deck: ten.map(() => 'D1'),
      egg: [],
      uids: ten,
      deckOrder: ten.map((_, i) => i),
      eggOrder: [],
    });
    const s1 = ok(s0, { type: 'dealSecurity', seat: 0 });
    const s2 = ok(s1, { type: 'dealStartingHand', seat: 0 });
    expect(uids(p0(s2).security)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4']);
    expect(uids(p0(s2).hand)).toEqual(['c5', 'c6', 'c7', 'c8', 'c9']);
    expect(uids(p0(s2).deck)).toEqual(['c10', 'c11']);
    const s3 = ok(s2, { type: 'mulligan', seat: 0, order: [6, 5, 4, 3, 2, 1, 0] });
    expect(p0(s3).security).toBe(p0(s2).security);
    expect(uids(p0(s3).hand)).toEqual(['c11', 'c10', 'c9', 'c8', 'c7']);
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

describe('test-mode opponent start (seat 1, same actions as the own seat)', () => {
  it('setup, starting hand, security and a blank token on seat 1 leave seat 0 untouched', () => {
    const deck = Array.from({ length: 12 }, () => 'D1');
    const ids = [...deck.map((_, i) => `o${i}`), 'oe1'];
    let s = createInitialState();
    const seat0 = s.players[0];
    s = ok(s, {
      type: 'setup',
      seat: 1,
      deck,
      egg: ['EGG'],
      uids: ids,
      deckOrder: deck.map((_, i) => 11 - i),
      eggOrder: [0],
    });
    s = ok(s, { type: 'dealStartingHand', seat: 1 });
    s = ok(s, { type: 'dealSecurity', seat: 1 });
    s = ok(s, { type: 'createToken', seat: 1, tokenId: BLANK_TOKEN_ID, uid: 'otok' });
    const p1 = s.players[1];
    expect(uids(p1.hand)).toEqual(['o11', 'o10', 'o9', 'o8', 'o7']);
    expect(p1.security).toHaveLength(5);
    expect(p1.deck).toHaveLength(2);
    expect(p1.eggDeck).toHaveLength(1);
    expect(p1.battleArea).toHaveLength(1);
    expect(p1.battleArea[0]!.cards[0]).toMatchObject({ cardId: BLANK_TOKEN_ID, faceUp: true });
    expect(
      [...p1.hand, ...p1.security, ...p1.deck, ...p1.eggDeck, p1.battleArea[0]!.cards[0]!].every(
        (c) => c.owner === 1,
      ),
    ).toBe(true);
    expect(s.players[0]).toBe(seat0);
  });
});
