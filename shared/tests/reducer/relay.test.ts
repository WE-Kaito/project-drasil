import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialState,
  gameStartActions,
  isClientAction,
  mulliganActions,
  quickPlayBlocker,
  resolveClientAction,
  seatOfUser,
  type Action,
  type GameState,
  type RelayRandom,
} from '../../src';
import { ctx } from './helpers';

/** Deterministic stand-in for the room's CSPRNG: counting ids, reversed orders. */
function fakeRandom(): RelayRandom {
  let n = 0;
  return {
    id: () => `id-${++n}`,
    order: (len) => Array.from({ length: len }, (_, i) => len - 1 - i),
  };
}

const run = (state: GameState, actions: Action[]) =>
  actions.reduce((s, a) => {
    const r = applyAction(s, a, ctx);
    expect(r.rejected).toBeUndefined();
    return r.state;
  }, state);

const deckA = { main: Array.from({ length: 12 }, (_, i) => (i % 2 ? 'D1' : 'D2')), egg: ['EGG'] };
const deckB = { main: Array.from({ length: 12 }, () => 'D3'), egg: ['EGG', 'EGG'] };

describe('gameStartActions', () => {
  it('sets up both seats, announces the starting player, deals both hands, enters MULLIGAN', () => {
    const actions = gameStartActions([deckA, deckB], 1, fakeRandom());
    expect(actions.map((a) => a.type)).toEqual([
      'setup',
      'setup',
      'setStartingPlayer',
      'dealStartingHand',
      'dealStartingHand',
      'setBootStage',
    ]);
    const s = run(createInitialState(), actions);
    expect(s.startingPlayer).toBe(1);
    expect(s.turn).toBe(1);
    expect(s.bootStage).toBe(2);
    expect(s.players[0].hand).toHaveLength(5);
    expect(s.players[1].hand).toHaveLength(5);
    expect(s.players[0].deck).toHaveLength(7);
    expect(s.players[1].eggDeck).toHaveLength(2);
    expect(s.players[1].hand.every((c) => c.cardId === 'D3' && c.owner === 1)).toBe(true);
    const all = [...s.players[0].deck, ...s.players[0].hand, ...s.players[1].deck];
    expect(new Set(all.map((c) => c.uid)).size).toBe(all.length);
  });
});

describe('mulliganActions', () => {
  const started = () =>
    run(createInitialState(), gameStartActions([deckA, deckB], 0, fakeRandom()));

  it('keep: deals security only; the game waits for the other seat', () => {
    const s0 = started();
    const actions = mulliganActions(s0, 0, false, false, fakeRandom());
    expect(actions.map((a) => a.type)).toEqual(['dealSecurity']);
    const s = run(s0, actions);
    expect(s.players[0].security).toHaveLength(5);
    expect(s.players[0].hand).toEqual(s0.players[0].hand);
    expect(s.bootStage).toBe(2);
  });

  it('mulligan as the last decision: reshuffle, security, game in progress', () => {
    const s0 = started();
    const actions = mulliganActions(s0, 1, true, true, fakeRandom());
    expect(actions.map((a) => a.type)).toEqual(['mulligan', 'dealSecurity', 'setBootStage']);
    const s = run(s0, actions);
    expect(s.players[1].hand).toHaveLength(5);
    expect(s.players[1].security).toHaveLength(5);
    expect(s.bootStage).toBe(3);
  });
});

describe('client actions', () => {
  it('accepts client action shapes, rejects relay-only and malformed payloads', () => {
    expect(isClientAction({ type: 'draw', seat: 0 })).toBe(true);
    expect(isClientAction({ type: 'shuffle', seat: 1, zone: 'deck' })).toBe(true);
    for (const bad of [
      null,
      'draw',
      [],
      { type: 'draw' },
      { type: 'draw', seat: 2 },
      { type: 7, seat: 0 },
      { type: 'setup', seat: 0 },
      { type: 'mulligan', seat: 0 },
      { type: 'dealSecurity', seat: 0 },
      { type: 'setBootStage', seat: 0 },
      { type: 'setStartingPlayer', seat: 0 },
      { type: 'dealStartingHand', seat: 0 },
    ]) {
      expect(isClientAction(bad)).toBe(false);
    }
  });

  it('resolves shuffle orders, token uids and indicator ids server-side', () => {
    const s = run(createInitialState(), gameStartActions([deckA, deckB], 0, fakeRandom()));
    const random = fakeRandom();
    expect(resolveClientAction(s, { type: 'shuffle', seat: 0, zone: 'deck' }, random)).toEqual({
      type: 'shuffle',
      seat: 0,
      zone: 'deck',
      order: [6, 5, 4, 3, 2, 1, 0],
    });
    expect(resolveClientAction(s, { type: 'createToken', seat: 1, tokenId: 'T' }, random)).toEqual({
      type: 'createToken',
      seat: 1,
      tokenId: 'T',
      uid: 'id-1',
    });
    expect(
      resolveClientAction(
        s,
        { type: 'addIndicator', seat: 0, fromCardId: 'a', toCardId: 'b', kind: 'attack' },
        random,
      ),
    ).toMatchObject({ id: 'id-2' });
    const draw = { type: 'draw' as const, seat: 0 as const };
    expect(resolveClientAction(s, draw, random)).toBe(draw);
  });
});

describe('quick play rules', () => {
  const ready = { kind: 'mine' as const, main: Array<string>(50).fill('ST7-02'), egg: [] };
  it('Standard needs a ready deck, Starter Deck only a starter deck', () => {
    expect(quickPlayBlocker('standard', ready)).toBeNull();
    expect(quickPlayBlocker('standard', { ...ready, main: ready.main.slice(1) })).not.toBeNull();
    expect(
      quickPlayBlocker('standard', { ...ready, main: [...ready.main.slice(1), 'BT5-109'] }),
    ).not.toBeNull();
    expect(quickPlayBlocker('standard', undefined)).not.toBeNull();
    expect(quickPlayBlocker('starter', ready)).toBe('Pick a starter deck');
    expect(quickPlayBlocker('starter', { ...ready, kind: 'starter' })).toBeNull();
  });

  it('seatOfUser maps seat user ids, everyone else is a spectator', () => {
    const seats = [{ userId: 'a' }, { userId: 'b' }] as never;
    expect(seatOfUser({ seats }, 'a')).toBe(0);
    expect(seatOfUser({ seats }, 'b')).toBe(1);
    expect(seatOfUser({ seats }, 'c')).toBeNull();
  });
});
