import { describe, expect, it } from 'vitest';
import { MAX_KEYWORDS, TOKENS } from '../../src';
import { TOKEN_ID, board, card, ok, p0, rejects, stack, uids, up, withSeat } from './helpers';

const sick = (uid: string) =>
  up(uid, 'D1', {
    modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: ['SICK'], colors: ['Red'] },
  });

describe('toggleSuspend', () => {
  it('suspends and unsuspends a battle-area stack', () => {
    const s1 = ok(board({ battleArea: [stack('s', [up('1')])] }), {
      type: 'toggleSuspend',
      seat: 0,
      stackId: 's',
    });
    expect(p0(s1).battleArea[0]!.suspended).toBe(true);
    const s2 = ok(s1, { type: 'toggleSuspend', seat: 0, stackId: 's' });
    expect(p0(s2).battleArea[0]!.suspended).toBe(false);
  });
  it('suspends the breeding stack', () => {
    const s = ok(board({ breedingArea: stack('b', [up('e')]) }), {
      type: 'toggleSuspend',
      seat: 0,
      stackId: 'b',
    });
    expect(p0(s).breedingArea!.suspended).toBe(true);
  });
  it('rejects an unknown stack', () => {
    rejects(board({}), { type: 'toggleSuspend', seat: 0, stackId: 'x' }, 'unknown-stack');
  });
  it('rejects a stack without cards (linked only)', () => {
    rejects(
      board({ battleArea: [stack('s', [], { linked: [up('L', 'APP')] })] }),
      { type: 'toggleSuspend', seat: 0, stackId: 's' },
      'empty-stack',
    );
  });
});

describe('unsuspendAll', () => {
  const area = () => [
    stack('a', [up('1')], { suspended: true }),
    stack('b', [sick('2')], { suspended: true }),
    stack('c', [up('3')]),
  ];
  it('unsuspends every battle-area and breeding stack of the seat', () => {
    const s = ok(
      board({ battleArea: area(), breedingArea: stack('e', [up('e')], { suspended: true }) }),
      { type: 'unsuspendAll', seat: 0 },
    );
    expect(p0(s).battleArea.map((x) => x.suspended)).toEqual([false, true, false]);
    expect(p0(s).breedingArea!.suspended).toBe(false);
  });
  it('skips stacks whose top card is SICK', () => {
    const s = ok(board({ battleArea: [stack('b', [up('x'), sick('2')], { suspended: true })] }), {
      type: 'unsuspendAll',
      seat: 0,
    });
    expect(p0(s).battleArea[0]!.suspended).toBe(true);
  });
  it('a SICK card under the top does not block', () => {
    const s = ok(board({ battleArea: [stack('b', [sick('x'), up('2')], { suspended: true })] }), {
      type: 'unsuspendAll',
      seat: 0,
    });
    expect(p0(s).battleArea[0]!.suspended).toBe(false);
  });
  it('skips a SICK breeding stack', () => {
    const s = ok(board({ breedingArea: stack('e', [sick('e')], { suspended: true }) }), {
      type: 'unsuspendAll',
      seat: 0,
    });
    expect(p0(s).breedingArea!.suspended).toBe(true);
  });
  it('keeps untouched stacks and the other seat by reference', () => {
    const base = withSeat(
      1,
      { battleArea: [stack('o', [up('o')], { suspended: true })] },
      board({ battleArea: area() }),
    );
    const s = ok(base, { type: 'unsuspendAll', seat: 0 });
    expect(p0(s).battleArea[2]).toBe(p0(base).battleArea[2]);
    expect(s.players[1]).toBe(base.players[1]);
  });
  it('returns the same player when nothing is suspended', () => {
    const base = board({ battleArea: [stack('c', [up('3')])] });
    expect(ok(base, { type: 'unsuspendAll', seat: 0 }).players).toBe(base.players);
  });
});

describe('flip', () => {
  it.each(['hand', 'deck', 'security', 'trash', 'reveal', 'eggDeck'] as const)(
    'toggles faceUp in %s',
    (zone) => {
      const s = ok(board({ [zone]: [card('x')] }), { type: 'flip', seat: 0, uid: 'x' });
      expect(p0(s)[zone][0]!.faceUp).toBe(true);
    },
  );
  it('toggles faceUp in a stack', () => {
    const s = ok(board({ battleArea: [stack('s', [up('x')])] }), {
      type: 'flip',
      seat: 0,
      uid: 'x',
    });
    expect(p0(s).battleArea[0]!.cards[0]!.faceUp).toBe(false);
  });
  it('toggles faceUp in the breeding stack', () => {
    const s = ok(board({ breedingArea: stack('b', [card('x')]) }), {
      type: 'flip',
      seat: 0,
      uid: 'x',
    });
    expect(p0(s).breedingArea!.cards[0]!.faceUp).toBe(true);
  });
  it('rejects an unknown uid', () => {
    rejects(board({}), { type: 'flip', seat: 0, uid: 'x' }, 'unknown-card');
  });
});

describe('setModifiers / clearModifiers', () => {
  const m = (keywords: string[], colors: string[], plusDp = 1000) => ({
    plusDp,
    plusSecurityAttacks: 1,
    keywords,
    colors,
  });
  const area = () => board({ battleArea: [stack('s', [up('x', 'D2')])] });
  it('sets modifiers on a card', () => {
    const s = ok(area(), {
      type: 'setModifiers',
      seat: 0,
      uid: 'x',
      modifiers: m(['Rush'], ['Red']),
    });
    expect(p0(s).battleArea[0]!.cards[0]!.modifiers).toEqual(m(['Rush'], ['Red']));
  });
  // Limit 10 (legacy 6, human 2026-11-15, divergence #134); the markers never count.
  const TEN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  it('accepts 10 tags plus the SICK / TAUNT / IMMUNE markers', () => {
    expect(MAX_KEYWORDS).toBe(10);
    const tags = [...TEN, 'SICK', 'TAUNT', 'IMMUNE'];
    ok(area(), { type: 'setModifiers', seat: 0, uid: 'x', modifiers: m(tags, ['Red']) });
  });
  it('rejects an 11th keyword tag', () => {
    rejects(
      area(),
      {
        type: 'setModifiers',
        seat: 0,
        uid: 'x',
        modifiers: m([...TEN, 'K'], ['Red']),
      },
      'too-many-keywords',
    );
  });
  it('accepts 3 colours and rejects a 4th', () => {
    ok(area(), {
      type: 'setModifiers',
      seat: 0,
      uid: 'x',
      modifiers: m([], ['Red', 'Blue', 'Green']),
    });
    rejects(
      area(),
      {
        type: 'setModifiers',
        seat: 0,
        uid: 'x',
        modifiers: m([], ['Red', 'Blue', 'Green', 'Black']),
      },
      'too-many-colors',
    );
  });
  it('rejects no colours (legacy submit disabled)', () => {
    rejects(area(), { type: 'setModifiers', seat: 0, uid: 'x', modifiers: m([], []) }, 'no-colors');
  });
  it('rejects a non-finite value', () => {
    rejects(
      area(),
      { type: 'setModifiers', seat: 0, uid: 'x', modifiers: m([], ['Red'], Number.NaN) },
      'bad-modifier-value',
    );
  });
  it('rejects an unknown uid', () => {
    rejects(
      area(),
      { type: 'setModifiers', seat: 0, uid: 'nope', modifiers: m([], ['Red']) },
      'unknown-card',
    );
  });
  it('copies the arrays (no aliasing with the action)', () => {
    const modifiers = m(['Rush'], ['Red']);
    const s = ok(area(), { type: 'setModifiers', seat: 0, uid: 'x', modifiers });
    expect(p0(s).battleArea[0]!.cards[0]!.modifiers.keywords).not.toBe(modifiers.keywords);
  });
  it('clearModifiers resets to defaults with printed colours', () => {
    const s1 = ok(area(), {
      type: 'setModifiers',
      seat: 0,
      uid: 'x',
      modifiers: m(['Rush'], ['Red']),
    });
    const s2 = ok(s1, { type: 'clearModifiers', seat: 0, uid: 'x' });
    expect(p0(s2).battleArea[0]!.cards[0]!.modifiers).toEqual({
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: [],
      colors: ['Blue'],
    });
  });
  it('clearModifiers on a token uses the token colours', () => {
    const s = ok(
      board({ battleArea: [stack('t', [up('t', TOKEN_ID, { modifiers: m([], ['Blue']) })])] }),
      { type: 'clearModifiers', seat: 0, uid: 't' },
    );
    expect(p0(s).battleArea[0]!.cards[0]!.modifiers.colors).toEqual(['Red']);
  });
  it('clearModifiers rejects an unknown uid', () => {
    rejects(area(), { type: 'clearModifiers', seat: 0, uid: 'nope' }, 'unknown-card');
  });
});

describe('createToken', () => {
  it('creates a face-up token as a new stack at the end of the battle area', () => {
    const s = ok(board({ battleArea: [stack('a', [up('1')])] }), {
      type: 'createToken',
      seat: 0,
      tokenId: TOKEN_ID,
      uid: 'tok',
    });
    expect(p0(s).battleArea[1]).toEqual(
      stack('s-tok', [
        up('tok', TOKEN_ID, {
          modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: ['Red'] },
        }),
      ]),
    );
  });
  it('the token belongs to the creating seat', () => {
    const s = ok(board({}), { type: 'createToken', seat: 1, tokenId: TOKEN_ID, uid: 'tok' });
    expect(s.players[1].battleArea[0]!.cards[0]!.owner).toBe(1);
  });
  it('every catalog token can be created', () => {
    let s = board({});
    TOKENS.forEach((t, i) => {
      s = ok(s, { type: 'createToken', seat: 0, tokenId: t.uniqueCardNumber, uid: `t${i}` });
    });
    expect(p0(s).battleArea).toHaveLength(TOKENS.length);
  });
  it('rejects an unknown token id', () => {
    rejects(
      board({}),
      { type: 'createToken', seat: 0, tokenId: 'NOPE', uid: 'tok' },
      'unknown-token',
    );
  });
  it('rejects a uid that already exists on either side', () => {
    rejects(
      withSeat(1, { hand: [card('tok')] }),
      { type: 'createToken', seat: 0, tokenId: TOKEN_ID, uid: 'tok' },
      'duplicate-uid',
    );
  });
});

describe('training', () => {
  it('puts deck[0] face down under the stack', () => {
    const s = ok(
      board({
        deck: [up('d1'), card('d2')],
        battleArea: [stack('s', [up('1')], { suspended: true })],
      }),
      { type: 'training', seat: 0, stackId: 's' },
    );
    expect(p0(s).battleArea[0]).toEqual(stack('s', [card('d1'), up('1')], { suspended: true }));
    expect(uids(p0(s).deck)).toEqual(['d2']);
  });
  it('works on the breeding stack', () => {
    const s = ok(board({ deck: [card('d1')], breedingArea: stack('b', [up('e')]) }), {
      type: 'training',
      seat: 0,
      stackId: 'b',
    });
    expect(uids(p0(s).breedingArea!.cards)).toEqual(['d1', 'e']);
  });
  it('rejects an empty deck', () => {
    rejects(
      board({ battleArea: [stack('s', [up('1')])] }),
      { type: 'training', seat: 0, stackId: 's' },
      'empty-deck',
    );
  });
  it('rejects an unknown stack', () => {
    rejects(
      board({ deck: [card('d')] }),
      { type: 'training', seat: 0, stackId: 'x' },
      'unknown-stack',
    );
  });
});
