/**
 * Single-player relay for the `/playground` board: plays the room's part in the browser. It imports no
 * Colyseus. Like `GameRoom` it checks authority (only the local seat acts), resolves randomness into
 * the action (uids via `randomId` — `crypto.randomUUID` with a fallback for insecure contexts —, Fisher–Yates orders via `crypto.getRandomValues`),
 * applies the shared reducer, drops rejected actions, assigns `seq` and broadcasts. It also owns
 * every game timer: phase automations (`suggestedAutomation` + `automationDelayMs`), the timed
 * clears from shared `timedClearFor` (indicator 3.5 s, effect highlight 2.6 s; keyed,
 * so a re-trigger cancels the pending clear and restarts the full duration), and the solo
 * opponent on seat 1 (it passes straight back, see ADR-037). Nobody is asked for a mulligan here
 * (human 2027-01-01, divergence #170): the start burst deals the hands and the game is in progress at
 * once (boot stage GAME_IN_PROGRESS, MULLIGAN is skipped). At every start the solo opponent gets
 * the player's deck, set up like a normal start (own shuffle, 5 hand cards, egg deck)
 * but without security (human 2026-11-07: its empty security makes the finishing blow reachable),
 * plus one blank token in its battle area (human 2026-10-25, divergence #60). Chat
 * (ADR-045) is echoed back like the room's broadcast. A finishing blow (ADR-063) is admitted by the
 * solo opponent at once.
 */
import {
  BLANK_TOKEN_ID,
  applyAction,
  automationDelayMs,
  createInitialState,
  memoryOf,
  normalizeChatText,
  suggestedAutomation,
  timedClearApplies,
  timedClearFor,
  type ChatMessage,
  type Action,
  type GameState,
  type ReducerContext,
  type Seat,
  type ServerAction,
  type Snapshot,
} from '@drasil/shared';
import type { ClientAction, GameRelay, RelayStartOptions } from './relayTypes';
import { randomId } from '../lib/uuid';

export {
  EFFECT_HIGHLIGHT_CLEAR_MS,
  INDICATOR_CLEAR_MS,
  TARGET_HIGHLIGHT_CLEAR_MS,
} from '@drasil/shared';
/** Pause between the solo opponent's phase steps, so the phase indicator visibly cycles. */
export const SOLO_STEP_MS = 250;
/** Memory the solo opponent leaves when it passes (rule: a voluntary pass sets 3 on the other side). */
export const SOLO_PASS_MEMORY = 3;

/** Unbiased random integer in [0, n) from the platform CSPRNG. */
function randomInt(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % n;
  }
}

/** Fisher–Yates permutation of 0..n-1. */
export function shuffledOrder(n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

export class LocalRelay implements GameRelay {
  private state: GameState = createInitialState();
  private seq = 0;
  private seat: Seat = 0;
  private ctx: ReducerContext | null = null;
  private readonly listeners = new Set<(action: ServerAction) => void>();
  private readonly chatListeners = new Set<(message: ChatMessage) => void>();
  /** Keyed timers: a new timer under the same key replaces the old one. */
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private timerKey = 0;

  start({ seat, deck, egg, catalog }: RelayStartOptions) {
    this.stop();
    this.seat = seat;
    this.ctx = { catalog };
    this.state = createInitialState();
    this.seq = 0;
    const opponent: Seat = seat === 0 ? 1 : 0;
    const setup = (s: Seat): Action => ({
      type: 'setup',
      seat: s,
      deck: [...deck],
      egg: [...egg],
      uids: Array.from({ length: deck.length + egg.length }, () => randomId()),
      deckOrder: shuffledOrder(deck.length),
      eggOrder: shuffledOrder(egg.length),
    });
    this.commit(setup(seat));
    // Security first (human 2026-11-11, divergence #124): set before the starting hand.
    this.commit({ type: 'dealSecurity', seat });
    // The solo opponent: the same deck, its own shuffle and uids, the hand dealt at once,
    // no security (human 2026-11-07, #60: the finishing blow is reachable), a blank
    // token on its battle area. Its cards stay seat-1 owned.
    this.commit(setup(opponent));
    this.commit({ type: 'dealStartingHand', seat: opponent });
    this.commit({ type: 'createToken', seat: opponent, tokenId: BLANK_TOKEN_ID, uid: randomId() });
    // Single player: the local seat always starts (no coin flip to show).
    this.commit({ type: 'setStartingPlayer', seat, startingPlayer: seat });
    this.commit({ type: 'dealStartingHand', seat });
    // No mulligan in the playground (human 2027-01-01, divergence #170): straight into the game.
    this.commit({ type: 'setBootStage', seat, stage: 3 });
  }

  /** Online only (`GameRelay`): the playground never asks for a mulligan, so nothing to decide. */
  decideMulligan() {}

  sendAction(action: ClientAction) {
    // Authority: the only human seat is the local one.
    if (action.seat !== this.seat) {
      console.debug('[relay] dropped action for a foreign seat', action.type);
      return;
    }
    // A finished game takes no further finishing blow (human 2026-11-07): no line, no admission.
    if (action.type === 'finishingBlow' && this.state.result !== null) return;
    this.commit(this.resolve(action));
  }

  onAction(listener: (action: ServerAction) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /**
   * The room's chat relay in single player: validated like `GameRoom`, stamped with the local
   * seat, the local clock as "server time" and a fresh id, and echoed back (you see your own
   * messages). Independent of a running game.
   */
  sendChat(raw: string): boolean {
    const text = normalizeChatText(raw);
    if (text === null) return false;
    const message: ChatMessage = { id: randomId(), seat: this.seat, text, at: Date.now() };
    for (const listener of this.chatListeners) listener(message);
    return true;
  }

  onChat(listener: (message: ChatMessage) => void) {
    this.chatListeners.add(listener);
    return () => void this.chatListeners.delete(listener);
  }

  getSnapshot(): Snapshot {
    return { seq: this.seq, state: this.state };
  }

  stop() {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  /** Server-side randomness and ids. */
  private resolve(action: ClientAction): Action {
    switch (action.type) {
      case 'shuffle': {
        const n = this.state.players[action.seat][action.zone].length;
        return { ...action, order: shuffledOrder(n) };
      }
      case 'createToken':
        return { ...action, uid: randomId() };
      case 'addIndicator':
        return { ...action, id: randomId() };
      default:
        return action;
    }
  }

  /** Apply, sequence, broadcast, schedule follow-ups. Returns false when the reducer rejected it. */
  private commit(action: Action): boolean {
    if (!this.ctx) return false;
    const prev = this.state;
    const { state: next, rejected } = applyAction(prev, action, this.ctx);
    if (rejected) {
      console.debug('[relay] rejected', action.type, rejected);
      return false;
    }
    // Timer-driven clears of something already gone are not worth a broadcast.
    if (next === prev && (action.type === 'clearHighlight' || action.type === 'clearIndicators'))
      return true;
    this.state = next;
    this.seq += 1;
    const sequenced: ServerAction = { ...action, seq: this.seq };
    for (const listener of this.listeners) listener(sequenced);
    this.afterCommit(action, prev, next);
    return true;
  }

  private schedule(key: string | null, ms: number, run: () => void) {
    const k = key ?? `t${++this.timerKey}`;
    const old = this.timers.get(k);
    if (old) clearTimeout(old);
    this.timers.set(
      k,
      setTimeout(() => {
        this.timers.delete(k);
        run();
      }, ms),
    );
  }

  private afterCommit(action: Action, prev: GameState, next: GameState) {
    const clear = timedClearFor(action);
    if (clear) {
      this.schedule(clear.key, clear.delayMs, () => {
        if (timedClearApplies(this.state, clear.action)) this.commit(clear.action);
      });
    }

    // Finishing blow in single player (human 2026-11-07, ADR-063): the solo opponent's security
    // is the only one you can hit; it admits at once — you win, no dialog.
    if (action.type === 'finishingBlow' && action.seat === this.seat) {
      this.commit({ type: 'admitDefeat', seat: this.seat === 0 ? 1 : 0 });
    }

    const suggestion = suggestedAutomation(next, action, prev);
    if (suggestion && suggestion.seat === this.seat) {
      this.schedule(null, automationDelayMs(action), () => this.commit(suggestion));
    }

    // Solo opponent: when the turn reaches the empty seat, it runs its phases and passes back.
    if (
      (action.type === 'nextPhase' || action.type === 'passTurn') &&
      next.bootStage === 3 &&
      next.turn !== this.seat &&
      prev.turn === this.seat
    ) {
      this.soloTurn(next.turn);
    }
  }

  private soloTurn(seat: Seat) {
    const step = () => {
      const s = this.state;
      if (s.turn !== seat || s.bootStage !== 3) return;
      if (s.phase !== 'MAIN') {
        this.commit({ type: 'nextPhase', seat });
        this.schedule('solo', SOLO_STEP_MS, step);
        return;
      }
      if (memoryOf(s, seat) >= 0)
        this.commit({ type: 'setMemory', seat, value: -SOLO_PASS_MEMORY });
      this.commit({ type: 'nextPhase', seat });
    };
    this.schedule('solo', SOLO_STEP_MS, step);
  }
}
