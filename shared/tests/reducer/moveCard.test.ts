import { describe, expect, it } from 'vitest';
import type { CardInstance, MoveTarget } from '../../src';
import { TOKEN_ID, board, card, ok, p0, rejects, stack, uids, up, withSeat } from './helpers';

const mods = (
  plusDp: number,
  plusSecurityAttacks: number,
  keywords: string[],
  colors: string[],
) => ({
  plusDp,
  plusSecurityAttacks,
  keywords,
  colors,
});
const pile = (
  zone: 'hand' | 'deck' | 'eggDeck' | 'security' | 'trash' | 'reveal',
  position: 'top' | 'bottom' = 'top',
): MoveTarget => ({
  kind: 'pile',
  zone,
  position,
});
const move = (uid: string, to: MoveTarget, faceUp?: boolean) =>
  ({ type: 'moveCard', seat: 0, uid, to, ...(faceUp === undefined ? {} : { faceUp }) }) as const;

describe('moveCard: pile positions', () => {
  const deck = [card('d1'), card('d2')];
  it('deck top = [0]', () => {
    const s = ok(board({ hand: [card('h')], deck }), move('h', pile('deck', 'top')));
    expect(uids(p0(s).deck)).toEqual(['h', 'd1', 'd2']);
  });
  it('deck bottom = last', () => {
    const s = ok(board({ hand: [card('h')], deck }), move('h', pile('deck', 'bottom')));
    expect(uids(p0(s).deck)).toEqual(['d1', 'd2', 'h']);
  });
  it('security top = [0], bottom = last', () => {
    const s1 = ok(board({ hand: [card('h')], security: deck }), move('h', pile('security', 'top')));
    expect(uids(p0(s1).security)[0]).toBe('h');
    const s2 = ok(
      board({ hand: [card('h')], security: deck }),
      move('h', pile('security', 'bottom')),
    );
    expect(uids(p0(s2).security).at(-1)).toBe('h');
  });
  it('eggDeck bottom = last', () => {
    const s = ok(
      board({ hand: [card('h', 'EGG')], eggDeck: deck }),
      move('h', pile('eggDeck', 'bottom')),
    );
    expect(uids(p0(s).eggDeck)).toEqual(['d1', 'd2', 'h']);
  });
  it('trash top = last (append), bottom = [0]', () => {
    const s1 = ok(board({ hand: [card('h')], trash: deck }), move('h', pile('trash', 'top')));
    expect(uids(p0(s1).trash)).toEqual(['d1', 'd2', 'h']);
    const s2 = ok(board({ hand: [card('h')], trash: deck }), move('h', pile('trash', 'bottom')));
    expect(uids(p0(s2).trash)).toEqual(['h', 'd1', 'd2']);
  });
  it('hand top = append, bottom = start, index inserts', () => {
    const base = board({ deck: [card('x')], hand: [card('a'), card('b')] });
    expect(uids(p0(ok(base, move('x', pile('hand', 'top')))).hand)).toEqual(['a', 'b', 'x']);
    expect(uids(p0(ok(base, move('x', pile('hand', 'bottom')))).hand)).toEqual(['x', 'a', 'b']);
    const at1 = ok(base, move('x', { kind: 'pile', zone: 'hand', position: 'top', index: 1 }));
    expect(uids(p0(at1).hand)).toEqual(['a', 'x', 'b']);
  });
});

describe('moveCard: face rules (legacy server order)', () => {
  it('to hand → face down', () => {
    const s = ok(board({ trash: [up('t')] }), move('t', pile('hand')));
    expect(p0(s).hand[0]!.faceUp).toBe(false);
  });
  it('to deck → face down', () => {
    const s = ok(board({ trash: [up('t')] }), move('t', pile('deck')));
    expect(p0(s).deck[0]!.faceUp).toBe(false);
  });
  it('to eggDeck → face down (server matched "Deck")', () => {
    const s = ok(board({ breedingArea: stack('b', [up('e', 'EGG')]) }), move('e', pile('eggDeck')));
    expect(p0(s).eggDeck[0]!.faceUp).toBe(false);
  });
  it('eggDeck → hand stays face down (face-down rule wins)', () => {
    const s = ok(board({ eggDeck: [card('e', 'EGG')] }), move('e', pile('hand')));
    expect(p0(s).hand[0]!.faceUp).toBe(false);
  });
  it('from eggDeck to the field → face up', () => {
    const s = ok(board({ eggDeck: [card('e', 'EGG')] }), move('e', { kind: 'newStack' }));
    expect(p0(s).battleArea[0]!.cards[0]!.faceUp).toBe(true);
  });
  it('to reveal → face up', () => {
    const s = ok(board({ security: [card('s')] }), move('s', pile('reveal')));
    expect(p0(s).reveal[0]!.faceUp).toBe(true);
  });
  it('to trash → face up', () => {
    const s = ok(board({ security: [card('s')] }), move('s', pile('trash')));
    expect(p0(s).trash[0]!.faceUp).toBe(true);
  });
  it('hand → field → face up', () => {
    const s = ok(board({ hand: [card('h')] }), move('h', { kind: 'newStack' }));
    expect(p0(s).battleArea[0]!.cards[0]!.faceUp).toBe(true);
  });
  it('hand → security → face up (server rule; buttons pass faceUp explicitly)', () => {
    const s = ok(board({ hand: [card('h')] }), move('h', pile('security')));
    expect(p0(s).security[0]!.faceUp).toBe(true);
  });
  it('field → security keeps the facing', () => {
    const s = ok(board({ battleArea: [stack('s', [up('a')])] }), move('a', pile('security')));
    expect(p0(s).security[0]!.faceUp).toBe(true);
  });
  it('deck → field keeps face down', () => {
    const s = ok(board({ deck: [card('d')] }), move('d', { kind: 'newStack' }));
    expect(p0(s).battleArea[0]!.cards[0]!.faceUp).toBe(false);
  });
  it('explicit faceUp overrides the rules', () => {
    const s1 = ok(board({ hand: [card('h')] }), move('h', pile('security'), false));
    expect(p0(s1).security[0]!.faceUp).toBe(false);
    const s2 = ok(board({ trash: [up('t')] }), move('t', pile('hand'), true));
    expect(p0(s2).hand[0]!.faceUp).toBe(true);
  });
});

describe('moveCard: modifier reset', () => {
  const modded = (uid: string) =>
    up(uid, 'D2', { modifiers: mods(2000, 1, ['Rush'], ['Red', 'Blue']) });
  it.each(['hand', 'deck', 'eggDeck', 'trash'] as const)(
    'resets on entering %s (colours back to printed)',
    (zone) => {
      const s = ok(board({ battleArea: [stack('s', [modded('a')])] }), move('a', pile(zone)));
      expect(p0(s)[zone][0]!.modifiers).toEqual(mods(0, 0, [], ['Blue']));
    },
  );
  it.each(['security', 'reveal'] as const)(
    'keeps modifiers on entering %s (server rule)',
    (zone) => {
      const s = ok(board({ battleArea: [stack('s', [modded('a')])] }), move('a', pile(zone)));
      expect(p0(s)[zone][0]!.modifiers).toEqual(mods(2000, 1, ['Rush'], ['Red', 'Blue']));
    },
  );
  it('keeps modifiers when moving to a new battle-area stack', () => {
    const s = ok(
      board({ battleArea: [stack('s', [card('x'), modded('a')])] }),
      move('a', { kind: 'newStack' }),
    );
    expect(p0(s).battleArea[1]!.cards[0]!.modifiers.plusDp).toBe(2000);
  });
});

describe('moveCard: tokens', () => {
  const tokenBoard = () =>
    board({ battleArea: [stack('t', [up('tok', TOKEN_ID)]), stack('o', [up('o')])] });
  it.each(['hand', 'deck', 'eggDeck', 'trash', 'security'] as const)(
    'is destroyed when moved to %s',
    (zone) => {
      const s = ok(tokenBoard(), move('tok', pile(zone)));
      expect(p0(s)[zone]).toEqual([]);
      expect(p0(s).battleArea.map((x) => x.id)).toEqual(['o']);
    },
  );
  it('is destroyed when moved to the breeding area', () => {
    const s = ok(tokenBoard(), move('tok', { kind: 'breeding' }));
    expect(p0(s).breedingArea).toBeNull();
    expect(p0(s).battleArea).toHaveLength(1);
  });
  it('survives a move to the reveal area', () => {
    const s = ok(tokenBoard(), move('tok', pile('reveal')));
    expect(uids(p0(s).reveal)).toEqual(['tok']);
  });
  it('survives stacking onto another battle-area stack', () => {
    const s = ok(tokenBoard(), move('tok', { kind: 'stack', stackId: 'o', position: 'top' }));
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['o', 'tok']);
  });
});

describe('moveCard: stacking onto a stack top', () => {
  const prevTop = up('old', 'D2', { modifiers: mods(3000, 1, ['Blocker'], ['Red']) });
  const target = () => stack('t', [up('src'), prevTop]);
  it('the new top inherits plusDp / security attacks / keywords and keeps its colours', () => {
    const s = ok(
      board({ hand: [card('new', 'D3')], battleArea: [target()] }),
      move('new', { kind: 'stack', stackId: 't', position: 'top' }),
    );
    const cards = p0(s).battleArea[0]!.cards;
    expect(uids(cards)).toEqual(['src', 'old', 'new']);
    expect(cards[2]!.modifiers).toEqual(mods(3000, 1, ['Blocker'], ['Green', 'Black']));
  });
  it('the old top is reset completely, colours back to printed', () => {
    const s = ok(
      board({ hand: [card('new', 'D3')], battleArea: [target()] }),
      move('new', { kind: 'stack', stackId: 't', position: 'top' }),
    );
    expect(p0(s).battleArea[0]!.cards[1]!.modifiers).toEqual(mods(0, 0, [], ['Blue']));
  });
  it('own non-zero values win over the old top', () => {
    const incoming = up('new', 'D3', { modifiers: mods(1000, 2, ['Rush'], ['Green']) });
    const s = ok(
      board({ reveal: [incoming], battleArea: [target()] }),
      move('new', { kind: 'stack', stackId: 't', position: 'top' }),
    );
    const cards = p0(s).battleArea[0]!.cards;
    expect(cards[2]!.modifiers).toEqual(mods(1000, 2, ['Rush'], ['Green']));
    expect(cards[1]!.modifiers).toEqual(mods(0, 0, [], ['Blue']));
  });
  it('mixed: only the zero / empty fields are inherited', () => {
    const incoming = up('new', 'D3', { modifiers: mods(0, 2, [], ['Green']) });
    const s = ok(
      board({ reveal: [incoming], battleArea: [target()] }),
      move('new', { kind: 'stack', stackId: 't', position: 'top' }),
    );
    expect(p0(s).battleArea[0]!.cards[2]!.modifiers).toEqual(mods(3000, 2, ['Blocker'], ['Green']));
  });
  it('a suspended stack stays suspended under the new top', () => {
    const s = ok(
      board({ hand: [card('new')], battleArea: [stack('t', [up('a')], { suspended: true })] }),
      move('new', { kind: 'stack', stackId: 't', position: 'top' }),
    );
    expect(p0(s).battleArea[0]!.suspended).toBe(true);
  });
  it('the moved card does not bring its own suspension onto an unsuspended stack', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('x')], { suspended: true }), stack('t', [up('y')])] }),
      move('x', { kind: 'stack', stackId: 't', position: 'top' }),
    );
    expect(p0(s).battleArea).toEqual([stack('t', [up('y'), up('x')])]);
  });
  it('onto the breeding stack (inheritance applies there too)', () => {
    const s = ok(
      board({ hand: [card('new', 'D3')], breedingArea: stack('b', [prevTop]) }),
      move('new', { kind: 'breeding' }),
    );
    expect(p0(s).breedingArea!.cards[1]!.modifiers.plusDp).toBe(3000);
  });
  it('rejects an unknown stack', () => {
    rejects(
      board({ hand: [card('h')] }),
      move('h', { kind: 'stack', stackId: 'nope', position: 'top' }),
      'unknown-stack',
    );
  });
});

describe('moveCard: under a stack', () => {
  it('goes to cards[0] without inheritance', () => {
    const top = up('top', 'D2', { modifiers: mods(1000, 0, [], ['Blue']) });
    const s = ok(
      board({ hand: [card('h')], battleArea: [stack('t', [top])] }),
      move('h', { kind: 'stack', stackId: 't', position: 'bottom' }),
    );
    const cards = p0(s).battleArea[0]!.cards;
    expect(uids(cards)).toEqual(['h', 'top']);
    expect(cards[1]!.modifiers.plusDp).toBe(1000);
    expect(cards[0]!.modifiers.plusDp).toBe(0);
  });
  it('keeps the stack suspension', () => {
    const s = ok(
      board({ hand: [card('h')], battleArea: [stack('t', [up('a')], { suspended: true })] }),
      move('h', { kind: 'stack', stackId: 't', position: 'bottom' }),
    );
    expect(p0(s).battleArea[0]!.suspended).toBe(true);
  });
});

describe('moveCard: leaving a stack', () => {
  it('removing the last card removes the stack; the battle area re-packs', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('1')]), stack('b', [up('2')]), stack('c', [up('3')])] }),
      move('2', pile('trash')),
    );
    expect(p0(s).battleArea.map((x) => x.id)).toEqual(['a', 'c']);
  });
  it('removing the top of a suspended stack carries the suspension to a new stack', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('1'), up('2')], { suspended: true })] }),
      move('2', { kind: 'newStack' }),
    );
    expect(p0(s).battleArea[0]!.suspended).toBe(false);
    expect(p0(s).battleArea[1]).toEqual(stack('s-2', [up('2')], { suspended: true }));
  });
  it('removing a lower card leaves the suspension on the stack', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('1'), up('2')], { suspended: true })] }),
      move('1', pile('trash')),
    );
    expect(p0(s).battleArea[0]).toEqual(stack('a', [up('2')], { suspended: true }));
  });
  it('a lone card leaving for a pile takes its linked cards into the trash (divergence #65; was: the stack stayed with only the linked cards)', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('1')], { linked: [up('L', 'APP')] })] }),
      move('1', pile('trash')),
    );
    expect(p0(s).battleArea).toEqual([]);
    expect(uids(p0(s).trash)).toEqual(['1', 'L']);
  });
  it('emptying the breeding stack clears the breeding area', () => {
    const s = ok(
      board({ breedingArea: stack('b', [up('e', 'EGG')]) }),
      move('e', { kind: 'newStack' }),
    );
    expect(p0(s).breedingArea).toBeNull();
    expect(p0(s).battleArea[0]!.cards[0]!.uid).toBe('e');
  });
  it('a suspended breeding stack moved by its only card keeps the suspension', () => {
    const s = ok(
      board({ breedingArea: stack('b', [up('e', 'EGG')], { suspended: true }) }),
      move('e', { kind: 'newStack' }),
    );
    expect(p0(s).battleArea[0]!.suspended).toBe(true);
  });
});

describe('moveCard: new battle-area stack', () => {
  const area = () => [stack('a', [up('1')]), stack('b', [up('2')])];
  it('appends at the end by default with a deterministic id', () => {
    const s = ok(board({ hand: [card('h')], battleArea: area() }), move('h', { kind: 'newStack' }));
    expect(p0(s).battleArea.map((x) => x.id)).toEqual(['a', 'b', 's-h']);
  });
  it('inserts at the given index', () => {
    const s = ok(
      board({ hand: [card('h')], battleArea: area() }),
      move('h', { kind: 'newStack', index: 1 }),
    );
    expect(p0(s).battleArea.map((x) => x.id)).toEqual(['a', 's-h', 'b']);
  });
  it('clamps an out-of-range index', () => {
    const s = ok(
      board({ hand: [card('h')], battleArea: area() }),
      move('h', { kind: 'newStack', index: 99 }),
    );
    expect(p0(s).battleArea.at(-1)!.id).toBe('s-h');
    const s2 = ok(
      board({ hand: [card('h')], battleArea: area() }),
      move('h', { kind: 'newStack', index: -3 }),
    );
    expect(p0(s2).battleArea[0]!.id).toBe('s-h');
  });
  it('a lone card on a new position moves its stack (same id, same suspension)', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('1')], { suspended: true }), stack('b', [up('2')])] }),
      move('1', { kind: 'newStack', index: 1 }),
    );
    expect(p0(s).battleArea).toEqual([
      stack('b', [up('2')]),
      stack('a', [up('1')], { suspended: true }),
    ]);
  });
  it('suffixes the stack id when the founding id is taken', () => {
    const s = ok(
      board({ battleArea: [stack('s-1', [up('1'), up('x')])] }),
      move('1', { kind: 'newStack' }),
    );
    expect(p0(s).battleArea[1]!.id).toBe('s-1~2');
  });
});

describe('moveCard: same-zone reorder (approved divergence: plain reorder)', () => {
  it('reorders the hand without touching facing', () => {
    const hand = [up('a'), card('b'), card('c')];
    const s = ok(
      board({ hand }),
      move('a', { kind: 'pile', zone: 'hand', position: 'top', index: 2 }),
    );
    expect(uids(p0(s).hand)).toEqual(['b', 'c', 'a']);
    expect(p0(s).hand[2]!.faceUp).toBe(true);
  });
  it('moves a security card from top to bottom', () => {
    const s = ok(
      board({ security: [card('a'), card('b')] }),
      move('a', pile('security', 'bottom')),
    );
    expect(uids(p0(s).security)).toEqual(['b', 'a']);
  });
  it('moves a card inside its stack to the top without inheritance', () => {
    const low = up('low', 'D2', { modifiers: mods(0, 0, [], ['Blue']) });
    const top = up('top', 'D1', { modifiers: mods(5000, 0, [], ['Red']) });
    const s = ok(
      board({ battleArea: [stack('a', [low, top], { suspended: true })] }),
      move('low', { kind: 'stack', stackId: 'a', position: 'top' }),
    );
    expect(p0(s).battleArea[0]).toEqual(stack('a', [top, low], { suspended: true }));
  });
  it('moves the breeding top under its own stack', () => {
    const s = ok(
      board({ breedingArea: stack('b', [up('1'), up('2')]) }),
      move('2', { kind: 'stack', stackId: 'b', position: 'bottom' }),
    );
    expect(uids(p0(s).breedingArea!.cards)).toEqual(['2', '1']);
  });
  it('applies an explicit facing on reorder', () => {
    const s = ok(
      board({ security: [card('a'), card('b')] }),
      move('a', pile('security', 'bottom'), true),
    );
    expect(p0(s).security[1]!.faceUp).toBe(true);
  });
});

describe('moveCard: preconditions and seat scope', () => {
  it('rejects an unknown uid', () => {
    rejects(board({}), move('nope', pile('trash')), 'unknown-card');
  });
  it("cannot move the opponent's card (seat 0 acting on a seat 1 uid)", () => {
    const s = withSeat(1, { hand: [card('theirs')] }, board({}));
    rejects(s, move('theirs', pile('trash')), 'unknown-card');
  });
  it('seat 1 moves only inside seat 1', () => {
    const s = withSeat(1, { hand: [card('x')] });
    const r = ok(s, { type: 'moveCard', seat: 1, uid: 'x', to: pile('trash') });
    expect(r.players[1].trash.map((c: CardInstance) => c.uid)).toEqual(['x']);
    expect(r.players[0]).toBe(s.players[0]);
  });
  it('rejects an unknown pile zone', () => {
    rejects(
      board({ hand: [card('h')] }),
      move('h', { kind: 'pile', zone: 'void' as never, position: 'top' }),
      'unknown-zone',
    );
  });
});
