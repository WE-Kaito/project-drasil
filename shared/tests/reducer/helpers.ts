import { expect } from 'vitest';
import {
  FALLBACK_CARD,
  applyAction,
  createInitialState,
  type Action,
  type BoardStack,
  type Card,
  type CardInstance,
  type GameState,
  type PlayerState,
  type ReducerContext,
  type Seat,
} from '../../src';

const def = (id: string, patch: Partial<Card>): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: id,
  ...patch,
});

/** Test catalog: printed colours differ per card so colour resets are visible. */
export const CARDS: Record<string, Card> = {
  D1: def('D1', { color: ['Red'], stage: 'Rookie' }),
  D2: def('D2', { color: ['Blue'], stage: 'Champion' }),
  D3: def('D3', { color: ['Green', 'Black'], stage: 'Ultimate' }),
  EGG: def('EGG', { cardType: 'Digi-Egg', color: ['Yellow'], stage: 'In-Training' }),
  APP: def('APP', { color: ['White'], linkEffect: '[Link] DP +1000', stage: 'Stnd./Appmon' }),
  APP2: def('APP2', { color: ['White'], linkEffect: '[Link] DP +1000', stage: 'Sup./Appmon' }),
  APP3: def('APP3', { color: ['White'], linkEffect: '[Link] DP +1000', stage: 'Ult./Appmon' }),
  GOD: def('GOD', { color: ['White'], stage: 'God/Appmon' }),
  APPX: def('APPX', { color: ['White'], stage: 'Appmon' }),
  LINKD: def('LINKD', { color: ['Red'], stage: 'Rookie', linkEffect: '<Link> effect' }),
  TAMER: def('TAMER', { cardType: 'Tamer', color: ['Purple'], stage: null }),
};

export const ctx: ReducerContext = { catalog: (id) => CARDS[id] };

export const TOKEN_ID = 'BT14-018-Amon-TOKEN';

export function card(uid: string, cardId = 'D1', patch: Partial<CardInstance> = {}): CardInstance {
  return {
    uid,
    cardId,
    faceUp: false,
    owner: 0,
    modifiers: {
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: [],
      colors: [...(CARDS[cardId]?.color ?? ['Red'])],
    },
    ...patch,
  };
}

export const up = (uid: string, cardId = 'D1', patch: Partial<CardInstance> = {}) =>
  card(uid, cardId, { faceUp: true, ...patch });

export function stack(
  id: string,
  cards: CardInstance[],
  patch: Partial<BoardStack> = {},
): BoardStack {
  return { id, cards, linked: [], suspended: false, ...patch };
}

export function withSeat(
  seat: Seat,
  player: Partial<PlayerState>,
  base: GameState = createInitialState(),
): GameState {
  const p = { ...base.players[seat], ...player };
  const players: [PlayerState, PlayerState] =
    seat === 0 ? [p, base.players[1]] : [base.players[0], p];
  return { ...base, players };
}

/** Seat-0 board, optionally with game-level fields. */
export const board = (player: Partial<PlayerState>, game: Partial<GameState> = {}): GameState =>
  withSeat(0, player, { ...createInitialState(), ...game });

export const run = (state: GameState, action: Action) => applyAction(state, action, ctx);

/** Apply and assert acceptance. */
export function ok(state: GameState, action: Action): GameState {
  const r = run(state, action);
  expect(r.rejected).toBeUndefined();
  return r.state;
}

/** Apply and assert rejection with the given reason and an unchanged state. */
export function rejects(state: GameState, action: Action, reason: string): void {
  const r = run(state, action);
  expect(r.rejected).toBe(reason);
  expect(r.state).toBe(state);
}

export const uids = (cards: CardInstance[]) => cards.map((c) => c.uid);
export const p0 = (s: GameState) => s.players[0];
