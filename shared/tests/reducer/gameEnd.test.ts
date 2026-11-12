import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialState,
  isClientAction,
  rematchActions,
  rematchStarter,
  type Action,
  type GameState,
  type RelayRandom,
} from '../../src';
import { card, ctx } from './helpers';

/**
 * Game end and rematch (human 2026-11-07, ADR-063): `finishingBlow` / `objectFinishingBlow` only
 * log, `admitDefeat` / `surrender` set `result` (the other seat wins), `resetGame` starts over.
 * `result` blocks nothing.
 */

const apply = (state: GameState, action: Action) => applyAction(state, action, ctx);

function fakeRandom(): RelayRandom {
  let n = 0;
  return {
    id: () => `id-${++n}`,
    order: (len) => Array.from({ length: len }, (_, i) => len - 1 - i),
  };
}

const deck = { main: Array.from({ length: 12 }, () => 'D1'), egg: ['EGG'] };

describe('game result', () => {
  it('starts as null', () => {
    expect(createInitialState().result).toBeNull();
  });

  it('finishingBlow and objectFinishingBlow change nothing (same state reference)', () => {
    const s = createInitialState();
    for (const type of ['finishingBlow', 'objectFinishingBlow'] as const) {
      const r = apply(s, { type, seat: 0 });
      expect(r.rejected).toBeUndefined();
      expect(r.state).toBe(s);
    }
  });

  it('admitDefeat: the other seat wins, reason admitted', () => {
    expect(apply(createInitialState(), { type: 'admitDefeat', seat: 1 }).state.result).toEqual({
      winner: 0,
      reason: 'admitted',
    });
    expect(apply(createInitialState(), { type: 'admitDefeat', seat: 0 }).state.result).toEqual({
      winner: 1,
      reason: 'admitted',
    });
  });

  it('surrender: the other seat wins, reason surrendered', () => {
    expect(apply(createInitialState(), { type: 'surrender', seat: 0 }).state.result).toEqual({
      winner: 1,
      reason: 'surrendered',
    });
    expect(apply(createInitialState(), { type: 'surrender', seat: 1 }).state.result).toEqual({
      winner: 0,
      reason: 'surrendered',
    });
  });

  it('a result blocks nothing: the board stays playable', () => {
    const base = createInitialState();
    const s: GameState = {
      ...base,
      bootStage: 3,
      players: [{ ...base.players[0], hand: [card('h1')] }, base.players[1]],
      result: { winner: 1, reason: 'surrendered' },
    };
    const r = apply(s, { type: 'moveCard', seat: 0, uid: 'h1', to: { kind: 'newStack' } });
    expect(r.rejected).toBeUndefined();
    expect(r.state.players[0].battleArea).toHaveLength(1);
    expect(r.state.result).toEqual({ winner: 1, reason: 'surrendered' });
  });

  it('resetGame: a fresh initial state', () => {
    const base = createInitialState();
    const s: GameState = {
      ...base,
      bootStage: 3,
      memory: 4,
      players: [{ ...base.players[0], hand: [card('h1')] }, base.players[1]],
      result: { winner: 0, reason: 'admitted' },
    };
    expect(apply(s, { type: 'resetGame', seat: 1 }).state).toEqual(createInitialState());
  });
});

describe('client contract', () => {
  it('the end actions are client-sendable, resetGame is relay-only', () => {
    for (const type of ['finishingBlow', 'objectFinishingBlow', 'admitDefeat', 'surrender'])
      expect(isClientAction({ type, seat: 1 })).toBe(true);
    expect(isClientAction({ type: 'resetGame', seat: 0 })).toBe(false);
  });
});

describe('rematch', () => {
  it('rematchStarter: the loser after a result, nobody (rock-paper-scissors) without one', () => {
    expect(rematchStarter({ winner: 0, reason: 'admitted' })).toBe(1);
    expect(rematchStarter({ winner: 1, reason: 'surrendered' })).toBe(0);
    expect(rematchStarter(null)).toBeNull();
  });

  it('rematchActions with a starting player: reset, then the normal start burst', () => {
    const actions = rematchActions([deck, deck], 0, 1, fakeRandom());
    expect(actions.map((a) => a.type)).toEqual([
      'resetGame',
      'setup',
      'setup',
      'dealSecurity',
      'dealSecurity',
      'setStartingPlayer',
      'dealStartingHand',
      'dealStartingHand',
      'setBootStage',
    ]);
    const finished: GameState = {
      ...createInitialState(),
      bootStage: 3,
      result: { winner: 0, reason: 'admitted' },
    };
    const s = actions.reduce((st, a) => {
      const r = apply(st, a);
      expect(r.rejected).toBeUndefined();
      return r.state;
    }, finished);
    expect(s.result).toBeNull();
    expect(s.startingPlayer).toBe(1);
    expect(s.turn).toBe(1);
    expect(s.bootStage).toBe(2);
    expect(s.players[0].hand).toHaveLength(5);
    expect(s.players[1].hand).toHaveLength(5);
  });

  it('rematchActions without a starting player: only the reset', () => {
    expect(rematchActions([deck, deck], 1, null, fakeRandom())).toEqual([
      { type: 'resetGame', seat: 1 },
    ]);
  });
});
