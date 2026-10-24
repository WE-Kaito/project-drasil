import { describe, expect, it } from 'vitest';
import { board, card, ok, p0, rejects, stack, uids, up, withSeat } from './helpers';

describe('draw', () => {
  it('moves deck[0] to the end of the hand, face down', () => {
    const s = ok(board({ deck: [up('a'), card('b')], hand: [card('h')] }), {
      type: 'draw',
      seat: 0,
    });
    expect(uids(p0(s).hand)).toEqual(['h', 'a']);
    expect(p0(s).hand[1]!.faceUp).toBe(false);
    expect(uids(p0(s).deck)).toEqual(['b']);
  });
  it('draws n cards in deck order', () => {
    const s = ok(board({ deck: [card('a'), card('b'), card('c')] }), {
      type: 'draw',
      seat: 0,
      count: 2,
    });
    expect(uids(p0(s).hand)).toEqual(['a', 'b']);
  });
  it('stops at the end of the deck when n is larger', () => {
    const s = ok(board({ deck: [card('a')] }), { type: 'draw', seat: 0, count: 3 });
    expect(uids(p0(s).hand)).toEqual(['a']);
    expect(p0(s).deck).toEqual([]);
  });
  it('is a no-op on an empty deck (approved divergence)', () => {
    rejects(board({}), { type: 'draw', seat: 0 }, 'empty-deck');
  });
  it('rejects a non-positive count', () => {
    rejects(board({ deck: [card('a')] }), { type: 'draw', seat: 0, count: 0 }, 'bad-count');
  });
  it('resets the drawn card modifiers', () => {
    const a = card('a', 'D2', {
      modifiers: { plusDp: 1000, plusSecurityAttacks: 1, keywords: ['X'], colors: ['Red'] },
    });
    const s = ok(board({ deck: [a] }), { type: 'draw', seat: 0 });
    expect(p0(s).hand[0]!.modifiers).toEqual({
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: [],
      colors: ['Blue'],
    });
  });
});

describe('hatch', () => {
  it('moves eggDeck[0] face up into an empty breeding area as a new stack', () => {
    const s = ok(board({ eggDeck: [card('e1', 'EGG'), card('e2', 'EGG')] }), {
      type: 'hatch',
      seat: 0,
    });
    expect(p0(s).breedingArea).toEqual({
      id: 's-e1',
      cards: [up('e1', 'EGG')],
      linked: [],
      suspended: false,
    });
    expect(uids(p0(s).eggDeck)).toEqual(['e2']);
  });
  it('puts the egg on top of an occupied breeding stack (no occupancy check, legacy)', () => {
    const s = ok(
      board({ eggDeck: [card('e2', 'EGG')], breedingArea: stack('b', [up('e1', 'EGG')]) }),
      {
        type: 'hatch',
        seat: 0,
      },
    );
    expect(uids(p0(s).breedingArea!.cards)).toEqual(['e1', 'e2']);
  });
  it('is a no-op on an empty egg deck', () => {
    rejects(board({}), { type: 'hatch', seat: 0 }, 'empty-egg-deck');
  });
});

describe('shuffle', () => {
  const deck = [card('a'), card('b'), card('c')];
  it.each(['deck', 'security', 'eggDeck'] as const)(
    'permutes %s with the supplied order',
    (zone) => {
      const s = ok(board({ [zone]: deck }), { type: 'shuffle', seat: 0, zone, order: [2, 0, 1] });
      expect(uids(p0(s)[zone])).toEqual(['c', 'a', 'b']);
    },
  );
  it('rejects a non-permutation', () => {
    rejects(
      board({ deck }),
      { type: 'shuffle', seat: 0, zone: 'deck', order: [0, 1, 1] },
      'bad-order',
    );
  });
  it('rejects an order of the wrong length', () => {
    rejects(
      board({ deck }),
      { type: 'shuffle', seat: 0, zone: 'deck', order: [0, 1] },
      'bad-order',
    );
  });
  it('rejects non-integer indices', () => {
    rejects(
      board({ deck }),
      { type: 'shuffle', seat: 0, zone: 'deck', order: [0, 1, 1.5] },
      'bad-order',
    );
  });
});

describe('reveal helpers', () => {
  const deck = [card('top'), card('mid'), card('bot')];
  it('revealFromDeck top: deck[0] to the reveal area, face up', () => {
    const s = ok(board({ deck }), { type: 'revealFromDeck', seat: 0, position: 'top' });
    expect(p0(s).reveal).toEqual([up('top')]);
  });
  it('revealFromDeck bottom: the last deck card', () => {
    const s = ok(board({ deck, reveal: [up('r')] }), {
      type: 'revealFromDeck',
      seat: 0,
      position: 'bottom',
    });
    expect(uids(p0(s).reveal)).toEqual(['r', 'bot']);
  });
  it('revealFromDeck is blocked while the opponent reveals', () => {
    const s = withSeat(1, { reveal: [up('x')] }, board({ deck }));
    rejects(s, { type: 'revealFromDeck', seat: 0, position: 'top' }, 'opponent-revealing');
  });
  it('revealFromDeck rejects an empty deck', () => {
    rejects(board({}), { type: 'revealFromDeck', seat: 0, position: 'top' }, 'empty-deck');
  });
  it('deckTopToTrash: deck[0] onto the trash top (last), face up', () => {
    const s = ok(board({ deck, trash: [up('t')] }), { type: 'deckTopToTrash', seat: 0 });
    expect(p0(s).trash).toEqual([up('t'), up('top')]);
  });
  it('deckTopToTrash rejects an empty deck', () => {
    rejects(board({}), { type: 'deckTopToTrash', seat: 0 }, 'empty-deck');
  });
  it('deckTopToSecurity: deck[0] onto the security top, face down', () => {
    const s = ok(board({ deck: [up('top')], security: [card('s')] }), {
      type: 'deckTopToSecurity',
      seat: 0,
    });
    expect(p0(s).security).toEqual([card('top'), card('s')]);
  });
  it('deckTopToSecurity rejects an empty deck', () => {
    rejects(board({}), { type: 'deckTopToSecurity', seat: 0 }, 'empty-deck');
  });
  it('securityTopToReveal: security[0] to the reveal area, face up', () => {
    const s = ok(board({ security: [card('s1'), card('s2')] }), {
      type: 'securityTopToReveal',
      seat: 0,
    });
    expect(p0(s).reveal).toEqual([up('s1')]);
    expect(uids(p0(s).security)).toEqual(['s2']);
  });
  it('securityTopToReveal rejects an empty security stack', () => {
    rejects(board({}), { type: 'securityTopToReveal', seat: 0 }, 'empty-security');
  });
});
