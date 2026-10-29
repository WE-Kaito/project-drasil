import { describe, expect, it } from 'vitest';
import type { Action, GameState, MoveTarget, PileZone } from '../../src';
import { board, card, ok, p0, rejects, stack, uids, up } from './helpers';

/** Choose mode of the card-list dialogs (human 2026-10-29, ADR-052, divergence #77). */
const pile = (zone: PileZone, position: 'top' | 'bottom' = 'top'): MoveTarget => ({
  kind: 'pile',
  zone,
  position,
});
const moveCards = (ids: string[], to: MoveTarget, faceUp?: boolean): Action => ({
  type: 'moveCards',
  seat: 0,
  uids: ids,
  to,
  ...(faceUp === undefined ? {} : { faceUp }),
});
/** The same cards as N single `moveCard`s (the reference semantics). */
const fold = (state: GameState, ids: string[], to: MoveTarget, faceUp?: boolean) =>
  ids.reduce(
    (s, uid) =>
      ok(s, { type: 'moveCard', seat: 0, uid, to, ...(faceUp === undefined ? {} : { faceUp }) }),
    state,
  );

const trashBoard = () =>
  board({
    trash: [up('t1'), up('t2', 'D2'), up('t3', 'D3'), up('t4')],
    deck: [card('d1'), card('d2')],
    hand: [card('h1')],
  });

describe('moveCards: equals the single moves in sequence', () => {
  it.each([
    ['hand', pile('hand')],
    ['deck top', pile('deck', 'top')],
    ['deck bottom', pile('deck', 'bottom')],
    ['new stacks', { kind: 'newStack' } as MoveTarget],
    ['security top face down', pile('security', 'top')],
  ])('trash → %s', (_, to) => {
    const ids = ['t3', 't1', 't4'];
    expect(ok(trashBoard(), moveCards(ids, to))).toEqual(fold(trashBoard(), ids, to));
  });
  it('faceUp is passed to every move', () => {
    const ids = ['t2', 't1'];
    const to = pile('security', 'top');
    expect(ok(trashBoard(), moveCards(ids, to, false))).toEqual(fold(trashBoard(), ids, to, false));
  });
});

describe('moveCards: placement order is the uid order', () => {
  it('deck top: each card goes onto the previous one', () => {
    const s = ok(trashBoard(), moveCards(['t3', 't1'], pile('deck', 'top')));
    expect(uids(p0(s).deck)).toEqual(['t1', 't3', 'd1', 'd2']);
    expect(uids(p0(s).trash)).toEqual(['t2', 't4']);
  });
  it('deck bottom: appended in order', () => {
    const s = ok(trashBoard(), moveCards(['t3', 't1'], pile('deck', 'bottom')));
    expect(uids(p0(s).deck)).toEqual(['d1', 'd2', 't3', 't1']);
  });
  it('security top / bottom face down (choose mode "SS")', () => {
    const top = ok(trashBoard(), moveCards(['t3', 't1'], pile('security', 'top'), false));
    expect(uids(p0(top).security)).toEqual(['t1', 't3']);
    expect(p0(top).security.every((c) => !c.faceUp)).toBe(true);
    const bottom = ok(
      board({ trash: [up('t1'), up('t2')], security: [card('s1')] }),
      moveCards(['t2', 't1'], pile('security', 'bottom'), false),
    );
    expect(uids(p0(bottom).security)).toEqual(['s1', 't2', 't1']);
  });
  it('hand: appended in order', () => {
    const s = ok(trashBoard(), moveCards(['t4', 't2'], pile('hand')));
    expect(uids(p0(s).hand)).toEqual(['h1', 't4', 't2']);
  });
  it('battle area: one new stack per card, in order', () => {
    const s = ok(trashBoard(), moveCards(['t2', 't1'], { kind: 'newStack' }));
    expect(p0(s).battleArea.map((x) => uids(x.cards))).toEqual([['t2'], ['t1']]);
  });
});

describe('moveCards: all or nothing', () => {
  it('rejects an empty list', () => {
    rejects(trashBoard(), moveCards([], pile('hand')), 'no-cards');
  });
  it('rejects duplicate uids', () => {
    rejects(trashBoard(), moveCards(['t1', 't1'], pile('hand')), 'duplicate-uid');
  });
  it('an unknown uid anywhere rejects the whole batch', () => {
    rejects(trashBoard(), moveCards(['t1', 'nope', 't2'], pile('hand')), 'unknown-card');
  });
  it("never touches the other seat's cards", () => {
    const s = board({ trash: [up('t1')] });
    rejects(s, { type: 'moveCards', seat: 1, uids: ['t1'], to: pile('hand') }, 'unknown-card');
  });
});

describe('moveCards: stack dialog', () => {
  const field = () =>
    board({
      battleArea: [
        stack('a', [up('a1'), up('a2'), up('a3')], { linked: [up('L', 'APP')] }),
        stack('b', [up('b1')]),
      ],
      deck: [card('d1')],
    });
  it('stack and linked cards mixed: like the single moves (linked cards detach)', () => {
    const ids = ['a3', 'L', 'a1'];
    const to = pile('hand');
    const s = ok(field(), moveCards(ids, to));
    expect(s).toEqual(fold(field(), ids, to));
    expect(uids(p0(s).hand)).toEqual(['a3', 'L', 'a1']);
    expect(p0(s).battleArea.map((x) => [uids(x.cards), uids(x.linked)])).toEqual([
      [['a2'], []],
      [['b1'], []],
    ]);
  });
  it('every card of the stack: the stack is gone', () => {
    const s = ok(field(), moveCards(['a1', 'a2', 'a3', 'L'], pile('trash')));
    expect(p0(s).battleArea.map((x) => x.id)).toEqual(['b']);
    expect(uids(p0(s).trash)).toEqual(['a1', 'a2', 'a3', 'L']);
  });
  it('a lone card with linked cards takes them along (divergence #65), a later linked uid still moves', () => {
    const lone = () =>
      board({ battleArea: [stack('a', [up('1')], { linked: [up('L', 'APP'), up('M', 'APP')] })] });
    const ids = ['1', 'M'];
    const to = pile('deck', 'bottom');
    const s = ok(lone(), moveCards(ids, to));
    expect(s).toEqual(fold(lone(), ids, to));
    expect(uids(p0(s).deck)).toEqual(['1', 'M']);
    expect(uids(p0(s).trash)).toEqual(['L']);
  });
  it('breeding area cards', () => {
    const b = () => board({ breedingArea: stack('br', [up('e', 'EGG'), up('r')]) });
    const s = ok(b(), moveCards(['r', 'e'], pile('trash')));
    expect(p0(s).breedingArea).toBeNull();
    expect(uids(p0(s).trash)).toEqual(['r', 'e']);
  });
});

describe('flipCards', () => {
  const flipCards = (ids: string[]): Action => ({ type: 'flipCards', seat: 0, uids: ids });
  const field = () =>
    board({ battleArea: [stack('a', [card('a1'), up('a2')], { linked: [up('L', 'APP')] })] });
  it('flips every card like single flips', () => {
    const ids = ['a1', 'a2', 'L'];
    const single = ids.reduce((s, uid) => ok(s, { type: 'flip', seat: 0, uid }), field());
    const s = ok(field(), flipCards(ids));
    expect(s).toEqual(single);
    const a = p0(s).battleArea[0]!;
    expect(a.cards.map((c) => c.faceUp)).toEqual([true, false]);
    expect(a.linked[0]!.faceUp).toBe(false);
  });
  it('rejects empty, duplicate and unknown uids', () => {
    rejects(field(), flipCards([]), 'no-cards');
    rejects(field(), flipCards(['a1', 'a1']), 'duplicate-uid');
    rejects(field(), flipCards(['a1', 'x']), 'unknown-card');
  });
});
