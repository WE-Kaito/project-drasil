import {
  FALLBACK_CARD,
  applyAction,
  createInitialState,
  type Action,
  type Card,
  type GameState,
  type ReducerContext,
  type ServerAction,
} from '@drasil/shared';

const card = (id: string, over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: `Card ${id}`,
  cardType: 'Digimon',
  color: ['Red'],
  dp: 3000,
  level: 3,
  stage: 'Rookie',
  ...over,
});

export const CATALOG = new Map<string, Card>([
  ['D1', card('D1', { name: 'Guilmon' })],
  ['D2', card('D2', { name: 'Growlmon', dp: 6000, level: 4 })],
  ['E1', card('E1', { name: 'Gigimon', cardType: 'Digi-Egg', dp: null, level: 2 })],
  [
    'APP',
    card('APP', {
      name: 'Dokamon',
      stage: 'Stnd./Appmon',
      linkDP: 1000,
      linkEffect: '[Link] DP +1000',
    }),
  ],
  ['T1', card('T1', { name: 'Takato', cardType: 'Tamer', dp: null, level: null })],
]);

export const ctx: ReducerContext = { catalog: (id) => CATALOG.get(id) };

/** Deck of 20 cards (D1 × 10, D2 × 8, APP, T1) + 2 eggs in list order; uids "u0".. */
export function setupAction(): Extract<Action, { type: 'setup' }> {
  const deck = [...Array<string>(10).fill('D1'), ...Array<string>(8).fill('D2'), 'APP', 'T1'];
  const egg = ['E1', 'E1'];
  return {
    type: 'setup',
    seat: 0,
    deck,
    egg,
    uids: [...deck, ...egg].map((_, i) => `u${i}`),
    deckOrder: deck.map((_, i) => i),
    eggOrder: egg.map((_, i) => i),
  };
}

/** Applies actions in order and returns every intermediate state. */
export function play(actions: Action[], from: GameState = createInitialState()): GameState {
  let s = from;
  for (const a of actions) {
    const r = applyAction(s, a, ctx);
    if (r.rejected) throw new Error(`${a.type} rejected: ${r.rejected}`);
    s = r.state;
  }
  return s;
}

export const seq = (action: Action, n: number): ServerAction => ({ ...action, seq: n });
