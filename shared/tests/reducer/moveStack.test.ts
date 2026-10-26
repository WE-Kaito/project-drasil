import { describe, expect, it } from 'vitest';
import type { MoveTarget } from '../../src';
import { TOKEN_ID, board, card, ok, p0, rejects, stack, uids, up } from './helpers';

const mods = (plusDp: number) => ({
  plusDp,
  plusSecurityAttacks: 0,
  keywords: [],
  colors: ['Red'],
});
const three = (patch = {}) =>
  stack('s', [up('1'), up('2'), up('3', 'D1', { modifiers: mods(2000) })], patch);
const mv = (sliceIndex: number, to: MoveTarget, stackId = 's') =>
  ({ type: 'moveStack', seat: 0, stackId, sliceIndex, to }) as const;

describe('moveStack: slice semantics (legacy stackSliceIndex = card and everything under it)', () => {
  it('sliceIndex = last moves the whole stack; the source stack disappears', () => {
    const s = ok(board({ battleArea: [three()] }), mv(2, { kind: 'newStack' }));
    expect(p0(s).battleArea).toHaveLength(1);
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['1', '2', '3']);
  });
  it('sliceIndex 1 moves cards[0..1]; the top stays behind', () => {
    const s = ok(board({ battleArea: [three()] }), mv(1, { kind: 'newStack' }));
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['3']);
    expect(uids(p0(s).battleArea[1]!.cards)).toEqual(['1', '2']);
  });
  it('sliceIndex 0 moves only the bottom card', () => {
    const s = ok(
      board({ battleArea: [three()] }),
      mv(0, { kind: 'pile', zone: 'trash', position: 'top' }),
    );
    expect(uids(p0(s).trash)).toEqual(['1']);
  });
  it('rejects an out-of-range or fractional slice index', () => {
    rejects(board({ battleArea: [three()] }), mv(3, { kind: 'newStack' }), 'bad-slice-index');
    rejects(board({ battleArea: [three()] }), mv(-1, { kind: 'newStack' }), 'bad-slice-index');
    rejects(board({ battleArea: [three()] }), mv(0.5, { kind: 'newStack' }), 'bad-slice-index');
  });
  it('rejects an unknown stack', () => {
    rejects(board({}), mv(0, { kind: 'newStack' }, 'nope'), 'unknown-stack');
  });
  it('rejects moving onto itself', () => {
    rejects(
      board({ battleArea: [three()] }),
      mv(0, { kind: 'stack', stackId: 's', position: 'top' }),
      'same-stack',
    );
    rejects(board({ breedingArea: three() }), mv(0, { kind: 'breeding' }), 'same-stack');
  });
});

describe('moveStack: destinations', () => {
  it('to trash: one card at a time in order, face up, modifiers reset', () => {
    const s = ok(
      board({ battleArea: [three()] }),
      mv(2, { kind: 'pile', zone: 'trash', position: 'top' }),
    );
    expect(uids(p0(s).trash)).toEqual(['1', '2', '3']);
    expect(p0(s).trash[2]!.modifiers.plusDp).toBe(0);
  });
  it('to hand: appended in order, face down', () => {
    const s = ok(
      board({ battleArea: [three()] }),
      mv(2, { kind: 'pile', zone: 'hand', position: 'top' }),
    );
    expect(uids(p0(s).hand)).toEqual(['1', '2', '3']);
    expect(p0(s).hand.every((c) => !c.faceUp)).toBe(true);
  });
  it('to deck bottom: appended in order', () => {
    const s = ok(
      board({ deck: [card('d')], battleArea: [three()] }),
      mv(2, { kind: 'pile', zone: 'deck', position: 'bottom' }),
    );
    expect(uids(p0(s).deck)).toEqual(['d', '1', '2', '3']);
  });
  it('to deck top: one at a time, so the last moved card ends on top', () => {
    const s = ok(
      board({ deck: [card('d')], battleArea: [three()] }),
      mv(2, { kind: 'pile', zone: 'deck', position: 'top' }),
    );
    expect(uids(p0(s).deck)).toEqual(['3', '2', '1', 'd']);
  });
  it('onto another stack: appended on top, the resulting top inherits', () => {
    const target = stack('t', [up('t1', 'D1', { modifiers: mods(1000) })]);
    const s = ok(
      board({ battleArea: [three(), target] }),
      mv(1, { kind: 'stack', stackId: 't', position: 'top' }),
    );
    const t = p0(s).battleArea.find((x) => x.id === 't')!;
    expect(uids(t.cards)).toEqual(['t1', '1', '2']);
    expect(t.cards.map((c) => c.modifiers.plusDp)).toEqual([0, 0, 1000]);
  });
  it('under another stack: the block keeps its order', () => {
    const s = ok(
      board({ battleArea: [three(), stack('t', [up('t1')])] }),
      mv(1, { kind: 'stack', stackId: 't', position: 'bottom' }),
    );
    expect(uids(p0(s).battleArea.find((x) => x.id === 't')!.cards)).toEqual(['1', '2', 't1']);
  });
  it('to a new battle-area position (index)', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('a')]), three()] }),
      mv(2, { kind: 'newStack', index: 0 }),
    );
    expect(p0(s).battleArea.map((x) => uids(x.cards))).toEqual([['1', '2', '3'], ['a']]);
  });
  it('to the breeding area', () => {
    const s = ok(board({ battleArea: [three()] }), mv(2, { kind: 'breeding' }));
    expect(uids(p0(s).breedingArea!.cards)).toEqual(['1', '2', '3']);
    expect(p0(s).battleArea).toEqual([]);
  });
  it('from breeding to the battle area', () => {
    const s = ok(
      board({ breedingArea: stack('b', [up('e', 'EGG'), up('r')]) }),
      mv(1, { kind: 'newStack' }, 'b'),
    );
    expect(p0(s).breedingArea).toBeNull();
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['e', 'r']);
  });
  it('tokens in the slice are destroyed on a destroy zone, the rest arrives', () => {
    const st = stack('s', [up('1'), up('tok', TOKEN_ID)]);
    const s = ok(
      board({ battleArea: [st] }),
      mv(1, { kind: 'pile', zone: 'trash', position: 'top' }),
    );
    expect(uids(p0(s).trash)).toEqual(['1']);
  });
});

describe('moveStack: a whole stack moves as a unit (#37, legacy bug fixed with approval)', () => {
  it('a whole suspended stack moved to a new spot stays suspended', () => {
    const s = ok(board({ battleArea: [three({ suspended: true })] }), mv(2, { kind: 'newStack' }));
    expect(p0(s).battleArea).toHaveLength(1);
    expect(p0(s).battleArea[0]!.suspended).toBe(true);
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['1', '2', '3']);
  });
  it('a partial slice leaves the suspended top behind, still suspended', () => {
    const s = ok(board({ battleArea: [three({ suspended: true })] }), mv(1, { kind: 'newStack' }));
    expect(p0(s).battleArea[0]).toMatchObject({ suspended: true });
    expect(p0(s).battleArea[1]).toMatchObject({ suspended: false });
  });
  it('a suspended one-card stack keeps its suspension', () => {
    const s = ok(
      board({ battleArea: [stack('x', [up('1')], { suspended: true }), stack('y', [up('2')])] }),
      mv(0, { kind: 'newStack' }, 'x'),
    );
    expect(p0(s).battleArea.map((x) => [x.id, x.suspended])).toEqual([
      ['y', false],
      ['x', true],
    ]);
  });
  it('linked cards move with the whole stack to a new spot; the source disappears', () => {
    const st = stack('s', [up('1'), up('2')], { linked: [up('L', 'APP')] });
    const s = ok(board({ battleArea: [st, stack('y', [up('9')])] }), mv(1, { kind: 'newStack' }));
    expect(p0(s).battleArea.map((x) => uids(x.cards))).toEqual([['9'], ['1', '2']]);
    expect(uids(p0(s).battleArea[1]!.linked)).toEqual(['L']);
  });
  it('linked cards join the destination stack when the whole stack goes onto it', () => {
    const a = stack('a', [up('1')], { linked: [up('L', 'APP')] });
    const b = stack('b', [up('2')], { linked: [up('M', 'APP')], suspended: true });
    const s = ok(
      board({ battleArea: [a, b] }),
      mv(0, { kind: 'stack', stackId: 'b', position: 'top' }, 'a'),
    );
    expect(p0(s).battleArea).toHaveLength(1);
    expect(p0(s).battleArea[0]).toMatchObject({ id: 'b', suspended: true });
    expect(uids(p0(s).battleArea[0]!.linked)).toEqual(['M', 'L']);
  });
  it('linked cards follow the stack into a pile', () => {
    const st = stack('s', [up('1')], { linked: [up('L', 'APP')] });
    const s = ok(
      board({ battleArea: [st] }),
      mv(0, { kind: 'pile', zone: 'trash', position: 'top' }),
    );
    expect(p0(s).battleArea).toHaveLength(0);
    expect(uids(p0(s).trash)).toEqual(['1', 'L']);
  });
  it('a partial slice leaves the linked cards with the remaining stack', () => {
    const st = stack('s', [up('1'), up('2')], { linked: [up('L', 'APP')] });
    const s = ok(board({ battleArea: [st] }), mv(0, { kind: 'newStack' }));
    expect(uids(p0(s).battleArea[0]!.linked)).toEqual(['L']);
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['2']);
  });
});

describe('moveStack: linked cards travel only with the whole stack (human 2026-10-26)', () => {
  const linked = () =>
    stack('s', [up('1'), up('2'), up('3')], { linked: [up('L', 'APP'), up('M', 'APP2')] });
  it('whole stack from the top card: both linked cards move along, in order', () => {
    const s = ok(board({ battleArea: [linked()] }), mv(2, { kind: 'newStack' }));
    expect(p0(s).battleArea).toHaveLength(1);
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['1', '2', '3']);
    expect(uids(p0(s).battleArea[0]!.linked)).toEqual(['L', 'M']);
  });
  it('a lone card with linked cards moved as a stack takes them along', () => {
    const st = stack('s', [up('1')], { linked: [up('L', 'APP')] });
    const s = ok(
      board({ battleArea: [stack('y', [up('9')]), st] }),
      mv(0, { kind: 'newStack', index: 0 }),
    );
    expect(p0(s).battleArea.map((x) => [uids(x.cards), uids(x.linked)])).toEqual([
      [['1'], ['L']],
      [['9'], []],
    ]);
  });
  it.each([0, 1])('slice %i (not the top) leaves every linked card on the remaining stack', (i) => {
    const s = ok(board({ battleArea: [linked()] }), mv(i, { kind: 'newStack' }));
    expect(p0(s).battleArea[0]!.id).toBe('s');
    expect(uids(p0(s).battleArea[0]!.linked)).toEqual(['L', 'M']);
    expect(uids(p0(s).battleArea[1]!.linked)).toEqual([]);
  });
  it('a slice onto another stack leaves the linked cards behind too', () => {
    const s = ok(
      board({ battleArea: [linked(), stack('y', [up('9')])] }),
      mv(1, { kind: 'stack', stackId: 'y', position: 'top' }),
    );
    expect(uids(p0(s).battleArea[0]!.linked)).toEqual(['L', 'M']);
    expect(uids(p0(s).battleArea[1]!.cards)).toEqual(['9', '1', '2']);
    expect(uids(p0(s).battleArea[1]!.linked)).toEqual([]);
  });
});

describe('a dragged linked card moves only itself (human 2026-10-26)', () => {
  const linked = () =>
    stack('s', [up('1'), up('2')], { linked: [up('L', 'APP'), up('M', 'APP2')] });
  it.each([
    ['a new stack', { kind: 'newStack' }],
    ['another stack', { kind: 'stack', stackId: 'y', position: 'top' }],
    ['the trash', { kind: 'pile', zone: 'trash', position: 'top' }],
  ] as const)('detachLinked to %s leaves the stack cards and the other linked card', (_, to) => {
    const s = ok(board({ battleArea: [linked(), stack('y', [up('9')])] }), {
      type: 'detachLinked',
      seat: 0,
      uid: 'L',
      to,
    });
    const src = p0(s).battleArea.find((x) => x.id === 's')!;
    expect(uids(src.cards)).toEqual(['1', '2']);
    expect(uids(src.linked)).toEqual(['M']);
    const all = [...p0(s).battleArea.flatMap((x) => x.cards), ...p0(s).trash];
    expect(uids(all).filter((u) => u === 'L')).toEqual(['L']);
  });
  it('moveCard on a linked card behaves the same (only that card leaves)', () => {
    const s = ok(board({ battleArea: [linked()] }), {
      type: 'moveCard',
      seat: 0,
      uid: 'M',
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
    expect(uids(p0(s).battleArea[0]!.cards)).toEqual(['1', '2']);
    expect(uids(p0(s).battleArea[0]!.linked)).toEqual(['L']);
    expect(uids(p0(s).hand)).toEqual(['M']);
  });
});
