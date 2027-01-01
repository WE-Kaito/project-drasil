import { applyAction, type Action, type GameState } from '@drasil/shared';
import { describe, expect, it } from 'vitest';
import { placedOnTop } from '../../src/components/features/game/stackSheenModel';
import { ctx, play, setupAction } from './helpers';

/** Both seats set up (seat 1 with its own uids); nothing dealt, every card in its deck. */
function started(): GameState {
  const s0 = setupAction();
  const s1 = { ...setupAction(), seat: 1 as const, uids: s0.uids.map((_, i) => `v${i}`) };
  return play([s0, s1]);
}

/** Applies `action` and returns the cards it placed on top of a stack, plus the next state. */
function place(state: GameState, action: Action) {
  const r = applyAction(state, action, ctx);
  if (r.rejected) throw new Error(`${action.type} rejected: ${r.rejected}`);
  return { placed: placedOnTop(state, r.state), next: r.state };
}

const deckUid = (state: GameState, seat: 0 | 1, i: number) => state.players[seat].deck[i]!.uid;

describe('placedOnTop', () => {
  it('a card played to a new stack has nothing under it: no shimmer', () => {
    const s = started();
    const r = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: deckUid(s, 0, 0),
      to: { kind: 'newStack' },
    });
    expect(r.next.players[0].battleArea).toHaveLength(1);
    expect(r.placed).toEqual([]);
  });

  it('a card placed on top of a battle-area stack shimmers; one pushed under it does not', () => {
    let s = started();
    s = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: deckUid(s, 0, 0),
      to: { kind: 'newStack' },
    }).next;
    const stackId = s.players[0].battleArea[0]!.id;
    const top = deckUid(s, 0, 0);
    const onTop = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: top,
      to: { kind: 'stack', stackId, position: 'top' },
    });
    expect(onTop.placed).toEqual([top]);
    const under = place(onTop.next, {
      type: 'moveCard',
      seat: 0,
      uid: deckUid(onTop.next, 0, 0),
      to: { kind: 'stack', stackId, position: 'bottom' },
    });
    expect(under.next.players[0].battleArea[0]!.cards).toHaveLength(3);
    expect(under.placed).toEqual([]);
  });

  it('the breeding area counts like the battle area; a hatched egg alone does not shimmer', () => {
    let s = started();
    const egg = s.players[0].eggDeck[0]!.uid;
    const hatched = place(s, { type: 'moveCard', seat: 0, uid: egg, to: { kind: 'breeding' } });
    expect(hatched.placed).toEqual([]);
    s = hatched.next;
    const top = deckUid(s, 0, 0);
    const r = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: top,
      to: { kind: 'stack', stackId: s.players[0].breedingArea!.id, position: 'top' },
    });
    expect(r.placed).toEqual([top]);
  });

  it("the opponent's stacks count too", () => {
    let s = started();
    s = place(s, {
      type: 'moveCard',
      seat: 1,
      uid: deckUid(s, 1, 0),
      to: { kind: 'newStack' },
    }).next;
    const top = deckUid(s, 1, 0);
    const r = place(s, {
      type: 'moveCard',
      seat: 1,
      uid: top,
      to: { kind: 'stack', stackId: s.players[1].battleArea[0]!.id, position: 'top' },
    });
    expect(r.placed).toEqual([top]);
  });

  it('the card that becomes the top because the one above it left does not shimmer', () => {
    let s = started();
    s = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: deckUid(s, 0, 0),
      to: { kind: 'newStack' },
    }).next;
    const stackId = s.players[0].battleArea[0]!.id;
    const top = deckUid(s, 0, 0);
    s = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: top,
      to: { kind: 'stack', stackId, position: 'top' },
    }).next;
    const r = place(s, {
      type: 'moveCard',
      seat: 0,
      uid: top,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
    expect(r.next.players[0].battleArea[0]!.cards).toHaveLength(1);
    expect(r.placed).toEqual([]);
  });

  it('an action that touches no stack places nothing', () => {
    const s = started();
    expect(place(s, { type: 'draw', seat: 0, count: 1 } as Action).placed).toEqual([]);
  });
});
