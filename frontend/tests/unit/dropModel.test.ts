import { describe, expect, it } from 'vitest';
import {
  cardsMove,
  dropToAction,
  insertIndex,
  type DragSource,
} from '../../src/components/features/game/dnd/dropModel';

const card: DragSource = { kind: 'card', uid: 'c1', zone: 'hand' };
const linked: DragSource = {
  kind: 'card',
  uid: 'l1',
  zone: 'battleArea',
  stackId: 's1',
  linked: true,
};
const slice: DragSource = { kind: 'stack', stackId: 's1', sliceIndex: 1, topUid: 'x' };
const ctx = { seat: 0 as const, linkable: false };

describe('dropToAction', () => {
  it('pile type guard (divergence #95): a card that does not fit the pile is not accepted', () => {
    const fits = (zone: string) => zone !== 'eggDeck';
    for (const position of ['top', 'bottom'] as const)
      expect(
        dropToAction(card, { kind: 'pile', zone: 'eggDeck', position }, { ...ctx, fits }),
      ).toEqual({ kind: 'invalid', reason: 'wrong-pile' });
    expect(
      dropToAction(card, { kind: 'pile', zone: 'deck', position: 'top' }, { ...ctx, fits }),
    ).toMatchObject({ kind: 'action', action: { to: { zone: 'deck' } } });
    // Stacks never go into a deck pile (legacy accept lists), whatever fits says.
    expect(
      dropToAction(slice, { kind: 'pile', zone: 'deck', position: 'top' }, { ...ctx, fits }),
    ).toEqual({ kind: 'invalid', reason: 'stack-not-accepted' });
  });

  it('card → battle area: new stack at the pointer index', () => {
    expect(dropToAction(card, { kind: 'battle' }, { ...ctx, index: 2 })).toEqual({
      kind: 'action',
      action: { type: 'moveCard', seat: 0, uid: 'c1', to: { kind: 'newStack', index: 2 } },
    });
  });

  it('card → stack top / under / breeding / piles', () => {
    expect(
      dropToAction(card, { kind: 'stack', stackId: 's2', position: 'bottom' }, ctx),
    ).toMatchObject({
      action: { type: 'moveCard', to: { kind: 'stack', stackId: 's2', position: 'bottom' } },
    });
    expect(dropToAction(card, { kind: 'breeding' }, ctx)).toMatchObject({
      action: { to: { kind: 'breeding' } },
    });
    expect(
      dropToAction(card, { kind: 'pile', zone: 'deck', position: 'bottom' }, ctx),
    ).toMatchObject({
      action: { to: { kind: 'pile', zone: 'deck', position: 'bottom' } },
    });
    expect(
      dropToAction(card, { kind: 'pile', zone: 'hand', position: 'top' }, { ...ctx, index: 1 }),
    ).toMatchObject({
      action: { to: { kind: 'pile', zone: 'hand', position: 'top', index: 1 } },
    });
  });

  it('link edge: attach only linkable cards, otherwise a hint', () => {
    expect(dropToAction(card, { kind: 'link', stackId: 's2' }, ctx)).toEqual({
      kind: 'invalid',
      reason: 'not-linkable',
    });
    expect(dropToAction(card, { kind: 'link', stackId: 's2' }, { ...ctx, linkable: true })).toEqual(
      {
        kind: 'action',
        action: { type: 'attachLinked', seat: 0, uid: 'c1', stackId: 's2' },
      },
    );
    expect(
      dropToAction(linked, { kind: 'link', stackId: 's1' }, { ...ctx, linkable: true }),
    ).toBeNull();
  });

  it('linked cards leave via detachLinked', () => {
    expect(
      dropToAction(linked, { kind: 'pile', zone: 'trash', position: 'top' }, ctx),
    ).toMatchObject({
      action: { type: 'detachLinked', uid: 'l1' },
    });
  });

  it('security: the pile = top, its under zone (right of the pile) = bottom, always face down', () => {
    expect(dropToAction(card, { kind: 'security', position: 'top' }, ctx)).toEqual({
      kind: 'action',
      action: {
        type: 'moveCard',
        seat: 0,
        uid: 'c1',
        to: { kind: 'pile', zone: 'security', position: 'top' },
        faceUp: false,
      },
    });
    expect(dropToAction(linked, { kind: 'security', position: 'bottom' }, ctx)).toMatchObject({
      action: { type: 'detachLinked', to: { zone: 'security', position: 'bottom' }, faceUp: false },
    });
  });

  it('stack slices: field, breeding and trash only (legacy accept lists)', () => {
    expect(dropToAction(slice, { kind: 'battle' }, ctx)).toMatchObject({
      action: { type: 'moveStack', stackId: 's1', sliceIndex: 1, to: { kind: 'newStack' } },
    });
    expect(
      dropToAction(slice, { kind: 'pile', zone: 'trash', position: 'top' }, ctx),
    ).toMatchObject({
      action: { type: 'moveStack' },
    });
    expect(dropToAction(slice, { kind: 'pile', zone: 'hand', position: 'top' }, ctx)).toEqual({
      kind: 'invalid',
      reason: 'stack-not-accepted',
    });
    expect(dropToAction(slice, { kind: 'security', position: 'top' }, ctx)).toMatchObject({
      kind: 'invalid',
    });
    expect(dropToAction(slice, { kind: 'stack', stackId: 's1', position: 'top' }, ctx)).toBeNull();
  });
});

describe('insertIndex', () => {
  it('counts centres left of the pointer, skipping the dragged item', () => {
    expect(insertIndex([10, 50, 90], 60)).toBe(2);
    expect(insertIndex([10, 50, 90], 0)).toBe(0);
    expect(insertIndex([10, 50, 90], 100, 0)).toBe(2);
  });
});

describe('cardsMove (choose mode, ADR-052): the first selected card ends highest', () => {
  const sel = ['a', 'b', 'c'];
  const pile = (zone: 'deck' | 'trash' | 'hand' | 'security', position: 'top' | 'bottom') =>
    ({ kind: 'pile', zone, position }) as const;
  it.each([
    ['deck', 'top', ['c', 'b', 'a']],
    ['security', 'top', ['c', 'b', 'a']],
    ['trash', 'top', ['c', 'b', 'a']],
    ['deck', 'bottom', ['a', 'b', 'c']],
    ['trash', 'bottom', ['a', 'b', 'c']],
    ['hand', 'top', ['a', 'b', 'c']],
  ] as const)('%s %s → placed as %j', (zone, position, uids) => {
    expect(cardsMove(sel, 0, pile(zone, position))).toEqual({
      type: 'moveCards',
      seat: 0,
      uids,
      to: pile(zone, position),
    });
  });
  it('security bottom face down: selection order', () => {
    expect(cardsMove(sel, 0, pile('security', 'bottom'), false)).toEqual({
      type: 'moveCards',
      seat: 0,
      uids: ['a', 'b', 'c'],
      to: pile('security', 'bottom'),
      faceUp: false,
    });
  });
  it('battle area: one new stack per card in selection order; faceUp passed', () => {
    expect(cardsMove(sel, 0, { kind: 'newStack' }, true)).toEqual({
      type: 'moveCards',
      seat: 0,
      uids: ['a', 'b', 'c'],
      to: { kind: 'newStack' },
      faceUp: true,
    });
  });
  it('does not mutate the selection', () => {
    const s = ['x', 'y'];
    cardsMove(s, 0, pile('deck', 'top'));
    expect(s).toEqual(['x', 'y']);
  });
});
