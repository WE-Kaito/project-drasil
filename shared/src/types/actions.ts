/**
 * Game actions (handbook G1). Every action names the acting `seat`; the reducer only touches that seat's
 * zones (opponent-zone interactions are indicators / highlights). Randomness (shuffle orders) and ids
 * (card uids) are resolved server-side and arrive as action fields.
 */
import type { AttackPhase, BootStage, Indicator, Modifiers, PileZone, Seat } from './state';

/** Where a moved card (or stack slice) goes. */
export type MoveTarget =
  | {
      kind: 'pile';
      zone: PileZone;
      /**
       * deck / eggDeck / security: top = `[0]`, bottom = last. trash: top = last (append), bottom = `[0]`.
       * hand / reveal: top = end (append, legacy default), bottom = start.
       */
      position: 'top' | 'bottom';
      /** hand / reveal only: insert at this index instead (clamped). Used for hand reordering. */
      index?: number;
    }
  | {
      kind: 'stack';
      stackId: string;
      /** top = onto the stack (modifier inheritance, suspension stays); bottom = under it (no inheritance). */
      position: 'top' | 'bottom';
    }
  /** A new battle-area stack at `index` (clamped), or at the end. */
  | { kind: 'newStack'; index?: number }
  /** The breeding area: onto the breeding stack if there is one (legacy: no occupancy check), else a new one. */
  | { kind: 'breeding' };

interface Base<T extends string> {
  type: T;
  seat: Seat;
}

export type Action =
  // ---- setup (test mode now, multiplayer later) ----
  | (Base<'setup'> & {
      /** Main deck card ids (catalog `uniqueCardNumber`), deck list order. */
      deck: string[];
      egg: string[];
      /** One server-created uid per card: deck cards first, then egg cards. */
      uids: string[];
      /** Permutation of deck indices: new deck[k] = built deck[deckOrder[k]]. */
      deckOrder: number[];
      eggOrder: number[];
    })
  | Base<'dealStartingHand'>
  /** Hand + deck (in that order) are permuted by `order`, then 5 are dealt again. */
  | (Base<'mulligan'> & { order: number[] })
  | Base<'dealSecurity'>
  | (Base<'setBootStage'> & { stage: BootStage })
  | (Base<'setStartingPlayer'> & { startingPlayer: Seat })
  // ---- piles ----
  | (Base<'draw'> & { count?: number })
  | Base<'hatch'>
  | (Base<'shuffle'> & { zone: 'deck' | 'security' | 'eggDeck'; order: number[] })
  | (Base<'revealFromDeck'> & { position: 'top' | 'bottom' })
  | Base<'deckTopToTrash'>
  | Base<'deckTopToSecurity'>
  | Base<'securityTopToReveal'>
  // ---- cards and stacks ----
  | (Base<'moveCard'> & { uid: string; to: MoveTarget; faceUp?: boolean })
  /**
   * Choose mode of the card-list dialogs (human 2026-10-29, ADR-052): one `moveCard` per uid, in
   * this order, all or nothing (non-empty, no duplicates). `newStack` = one new stack per card.
   */
  | (Base<'moveCards'> & { uids: string[]; to: MoveTarget; faceUp?: boolean })
  /** Moves `cards[0..sliceIndex]` of the stack (the card at `sliceIndex` and everything under it, legacy `stackSliceIndex`). */
  | (Base<'moveStack'> & { stackId: string; sliceIndex: number; to: MoveTarget; faceUp?: boolean })
  | (Base<'attachLinked'> & { uid: string; stackId: string })
  | (Base<'detachLinked'> & { uid: string; to: MoveTarget; faceUp?: boolean })
  | (Base<'toggleSuspend'> & { stackId: string })
  | Base<'unsuspendAll'>
  | (Base<'flip'> & { uid: string })
  /** Choose mode: one `flip` per uid, all or nothing (non-empty, no duplicates). */
  | (Base<'flipCards'> & { uids: string[] })
  | (Base<'setModifiers'> & { uid: string; modifiers: Modifiers })
  | (Base<'clearModifiers'> & { uid: string })
  /**
   * Battle-area "Set Modifiers" (human 2026-10-30, divergence #78, ADR-058): on every eligible top
   * card (`battleAreaModifierTargets`) at once, all or nothing. `plusDp` / `plusSecurityAttacks`
   * are added to each card's own values; `markers`: true = mark, false = unmark, absent = leave.
   */
  | (Base<'modifyBattleArea'> & {
      plusDp: number;
      plusSecurityAttacks: number;
      markers: Partial<Record<'SICK' | 'TAUNT' | 'IMMUNE', boolean>>;
    })
  /**
   * Battle-area "Clear Modifiers" (human 2026-10-30, divergence #78, ADR-058): `clearModifiers` on
   * every `battleAreaClearTargets` card at once (eligible tops with non-default modifiers).
   */
  | Base<'clearBattleAreaModifiers'>
  | (Base<'createToken'> & { tokenId: string; uid: string })
  | (Base<'training'> & { stackId: string })
  // ---- shared gauges ----
  /** Memory from the acting seat's perspective (legacy: each client sent its own value), −10..10. */
  | (Base<'setMemory'> & { value: number })
  | Base<'nextPhase'>
  /**
   * PASS TURN (human 2026-11-12, divergence #126): from DRAW / BREEDING / MAIN straight to the
   * other seat's UNSUSPEND; memory not yet on the opponent's side → the opponent gets 3.
   */
  | Base<'passTurn'>
  | (Base<'setAttackPhase'> & { step: AttackPhase['step'] | null })
  // ---- indicators and highlights ----
  | (Base<'addIndicator'> & Indicator)
  | (Base<'clearIndicator'> & { id: string })
  | Base<'clearIndicators'>
  /**
   * `effect` (Activate Effect) or `target` ("Target Card": removed from the board menus 2026-10-27,
   * back in the card-list dialogs only, human 2026-10-29, divergence #77).
   */
  | (Base<'addHighlight'> & { cardId: string; kind: 'effect' | 'target' })
  /** `kind` set: only that highlight of the card (the relay's timed clear); omitted: all of the card's. */
  | (Base<'clearHighlight'> & { cardId: string; kind?: 'effect' | 'target' })
  // ---- game end and rematch (human 2026-11-07, ADR-063) ----
  /**
   * The acting seat attacks the other seat's empty security: the defender is asked whether it
   * admits defeat. Changes no state; the log line and the defender's dialog come from it.
   */
  | Base<'finishingBlow'>
  /** The defender (acting seat) objects to the finishing blow: changes no state, logged. */
  | Base<'objectFinishingBlow'>
  /** The defender (acting seat) admits defeat: `result` = the other seat wins, `admitted`. */
  | Base<'admitDefeat'>
  /** The acting seat gives up: `result` = the other seat wins, `surrendered`. */
  | Base<'surrender'>
  /**
   * Relay-only (human 2026-11-07, #105): the acting `seat` loses the running online game because
   * it left (`left`: consented leave or no reconnect within the window) or its inactivity
   * countdown expired (`timeout`, ADR-067). `result` = the other seat wins with that reason; a
   * no-op while a result already exists.
   */
  | (Base<'forfeit'> & { reason: 'left' | 'timeout' })
  /**
   * Relay-only (human 2026-12-31, ADR-067 revision): the inactivity countdown of the turn `seat`
   * expired and its opponent takes over the turn. Like PASS TURN, but from every phase: the other
   * seat's UNSUSPEND; memory not yet on the opponent's side → the opponent gets 3.
   */
  | Base<'claimTurn'>
  /**
   * Relay-only: a rematch starts from a fresh initial state (both seats empty, no result). The
   * relay follows it with the start burst (`rematchActions`) or the rock-paper-scissors stage.
   * `seat`: the seat whose vote completed the rematch.
   */
  | Base<'resetGame'>;

export type ActionType = Action['type'];

/**
 * An action as broadcast by the room after authority checks and sequencing. `at`: when the room
 * committed it (room clock, epoch ms; human 2026-11-11, ADR-084) — envelope metadata for the log
 * line's time, never read by the reducer; absent from the local test relay and older rooms.
 */
export type ServerAction = Action & { seq: number; at?: number };

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/** Actions only the relay itself issues (game start, mulligan); a client sending one is rejected. */
export type RelayOnlyActionType =
  | 'setup'
  | 'mulligan'
  | 'dealStartingHand'
  | 'dealSecurity'
  | 'setBootStage'
  | 'setStartingPlayer'
  | 'resetGame'
  | 'forfeit'
  | 'claimTurn';

/**
 * What a client sends: an `Action` without the fields the relay resolves (shuffle orders, uids,
 * indicator ids) and without the relay-only actions. Moved from the frontend's `relayTypes` so the
 * game room checks the same contract (ADR-060).
 */
export type ClientAction =
  | Exclude<Action, { type: RelayOnlyActionType | 'shuffle' | 'createToken' | 'addIndicator' }>
  | Omit<Of<'shuffle'>, 'order'>
  | Omit<Of<'createToken'>, 'uid'>
  | Omit<Of<'addIndicator'>, 'id'>;
