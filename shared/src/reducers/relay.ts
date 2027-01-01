/**
 * Relay helpers shared by the online game room (ADR-060). Pure: randomness and ids come in through
 * `RelayRandom`, which the room backs with the platform CSPRNG.
 */
import type { Action, ClientAction, RelayOnlyActionType } from '../types/actions';
import type { GameResult, GameState, Seat } from '../types/state';

/** Server-side randomness, injected. */
export interface RelayRandom {
  /** A fresh unique id (card uids, indicator ids). */
  id(): string;
  /** A uniformly random permutation of 0..n-1. */
  order(n: number): number[];
}

const RELAY_ONLY: ReadonlySet<string> = new Set<RelayOnlyActionType>([
  'setup',
  'mulligan',
  'dealStartingHand',
  'dealSecurity',
  'setBootStage',
  'setStartingPlayer',
  'resetGame',
  'forfeit',
  'claimTurn',
]);

/**
 * Shape check of an untrusted client payload: an object with a string `type` that is not
 * relay-only and a `seat` of 0 or 1. Field validation is the reducer's job (it rejects bad
 * input); the room additionally guards the reducer call against malformed fields.
 */
export function isClientAction(value: unknown): value is ClientAction {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const { type, seat } = value as { type?: unknown; seat?: unknown };
  return typeof type === 'string' && !RELAY_ONLY.has(type) && (seat === 0 || seat === 1);
}

/** Fills the relay-resolved fields (shuffle order, token uid, indicator id). */
export function resolveClientAction(
  state: GameState,
  action: ClientAction,
  random: RelayRandom,
): Action {
  switch (action.type) {
    case 'shuffle': {
      const pile = state.players[action.seat][action.zone];
      return { ...action, order: random.order(Array.isArray(pile) ? pile.length : 0) };
    }
    case 'createToken':
      return { ...action, uid: random.id() };
    case 'addIndicator':
      return { ...action, id: random.id() };
    default:
      return action;
  }
}

/** One seat's deck for the game start. */
export interface StartDeck {
  main: readonly string[];
  egg: readonly string[];
}

const setupFor = (seat: Seat, deck: StartDeck, random: RelayRandom): Action => ({
  type: 'setup',
  seat,
  deck: [...deck.main],
  egg: [...deck.egg],
  uids: Array.from({ length: deck.main.length + deck.egg.length }, () => random.id()),
  deckOrder: random.order(deck.main.length),
  eggOrder: random.order(deck.egg.length),
});

/**
 * The two-player start burst, in order: both seats set up (own shuffle and uids), both security
 * stacks dealt (5 from the top of each deck), the starting player announced (`setStartingPlayer`:
 * turn + boot stage SHOW_STARTING_PLAYER), both starting hands dealt, boot stage MULLIGAN. Each
 * seat then decides its mulligan (`mulliganActions`). Security first (human 2026-11-11,
 * divergence #124): legacy dealt it only after the mulligan decision; now it is set before the
 * starting hand and a mulligan never touches it.
 */
export function gameStartActions(
  decks: readonly [StartDeck, StartDeck],
  startingPlayer: Seat,
  random: RelayRandom,
): Action[] {
  return [
    setupFor(0, decks[0], random),
    setupFor(1, decks[1], random),
    { type: 'dealSecurity', seat: 0 },
    { type: 'dealSecurity', seat: 1 },
    { type: 'setStartingPlayer', seat: startingPlayer, startingPlayer },
    { type: 'dealStartingHand', seat: 0 },
    { type: 'dealStartingHand', seat: 1 },
    { type: 'setBootStage', seat: startingPlayer, stage: 2 },
  ];
}

/**
 * One seat's mulligan decision (legacy `/mulligan:<bool>`): YES reshuffles hand + deck and deals 5
 * again; the security stack (dealt in the start burst, divergence #124) stays as it is. When
 * `last` (the other seat already decided) the game starts: boot stage GAME_IN_PROGRESS.
 */
export function mulliganActions(
  state: GameState,
  seat: Seat,
  wanted: boolean,
  last: boolean,
  random: RelayRandom,
): Action[] {
  const p = state.players[seat];
  const out: Action[] = [];
  if (wanted)
    out.push({ type: 'mulligan', seat, order: random.order(p.hand.length + p.deck.length) });
  if (last) out.push({ type: 'setBootStage', seat, stage: 3 });
  return out;
}

/**
 * Who starts a rematch (human 2026-11-07, ADR-063): after a finished game (`result` set) the
 * loser, without rock-paper-scissors; while the game was still running (`result` null) nobody
 * yet — rock-paper-scissors decides again.
 */
export function rematchStarter(result: GameResult | null): Seat | null {
  if (!result) return null;
  return result.winner === 0 ? 1 : 0;
}

/**
 * The rematch burst once both seats voted: a fresh state (`resetGame`, by `seat`, the vote that
 * completed it), then — when `startingPlayer` is known — the normal start burst with freshly
 * shuffled decks and new uids (`gameStartActions`). Without a starting player only the reset:
 * the room runs rock-paper-scissors again.
 */
export function rematchActions(
  decks: readonly [StartDeck, StartDeck],
  seat: Seat,
  startingPlayer: Seat | null,
  random: RelayRandom,
): Action[] {
  const reset: Action = { type: 'resetGame', seat };
  return startingPlayer === null
    ? [reset]
    : [reset, ...gameStartActions(decks, startingPlayer, random)];
}

/**
 * Early exits are not counted (human 2026-11-07, #105, ADR-064 revision): a surrender, a leave or
 * a timeout within this long after the game really started (both mulligans decided, boot stage
 * GAME_IN_PROGRESS) counts no win and no game played for either seat. An admitted finishing blow
 * always counts. The result itself still happens.
 */
export const EARLY_EXIT_GRACE_MS = 120_000;

/**
 * Whether a result is counted (ADR-064 revision). `startedAt`: when the game reached boot stage
 * GAME_IN_PROGRESS (null: it never did — inside the grace window by definition); `at`: when the
 * result was set. Both are the room's clock; this stays pure.
 */
export function resultCounts(
  reason: GameResult['reason'],
  startedAt: number | null,
  at: number,
): boolean {
  if (reason === 'admitted') return true;
  return startedAt !== null && at - startedAt >= EARLY_EXIT_GRACE_MS;
}
