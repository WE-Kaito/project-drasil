import type { GameState, PlayerState } from '../types/state';

export const createEmptyPlayer = (): PlayerState => ({
  hand: [],
  deck: [],
  eggDeck: [],
  security: [],
  trash: [],
  reveal: [],
  breedingArea: null,
  battleArea: [],
});

/** Legacy `fieldDefaultValues` + GameRoom defaults: memory 0, phase BREEDING, boot stage CLEAR, no result. */
export const createInitialState = (): GameState => ({
  players: [createEmptyPlayer(), createEmptyPlayer()],
  memory: 0,
  phase: 'BREEDING',
  turn: 0,
  bootStage: 0,
  startingPlayer: null,
  attackPhase: null,
  indicators: [],
  highlights: [],
  result: null,
});
