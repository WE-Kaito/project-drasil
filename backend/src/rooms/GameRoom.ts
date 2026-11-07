import { randomUUID } from 'node:crypto';
import { Room, ServerError, type AuthContext, type Client } from '@colyseus/core';
import {
  CHAT_MESSAGE,
  GAME_ACTION,
  GAME_CHAT_HISTORY,
  GAME_INFO,
  GAME_LOG,
  GAME_LOG_HISTORY,
  GAME_MAX_CLIENTS,
  GAME_MULLIGAN,
  GAME_RECONNECT_SECONDS,
  GAME_REMATCH,
  GAME_RPS,
  GAME_SNAPSHOT,
  applyAction,
  automationDelayMs,
  createInitialState,
  describeAction,
  gameStartActions,
  isClientAction,
  isRpsChoice,
  mulliganActions,
  normalizeChatText,
  rematchActions,
  rematchStarter,
  resolveCard,
  resolveClientAction,
  rpsWinner,
  seatOfUser,
  suggestedAutomation,
  timedClearApplies,
  timedClearFor,
  type Action,
  type ApplyResult,
  type ChatMessage,
  type GameRoomInfo,
  type GameSeatInfo,
  type GameSnapshot,
  type GameState,
  type QuickPlayFormat,
  type ReducerContext,
  type RematchStatus,
  type RpsChoice,
  type RpsReveal,
  type RoomLogItem,
  type RpsStatus,
  type Seat,
  type StartDeck,
  type ServerAction,
} from '@drasil/shared';
import { getCardIndex } from '../cards/cardIndex';
import { takeGameSetup } from './gameSetups';
import { randomSeat, relayRandom } from './random';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

type SeatMeta = Omit<GameSeatInfo, 'connected' | 'mulliganDecided'>;

/** Appends `value`, dropping the oldest entries beyond `cap` (in place). */
function pushCapped<T>(list: T[], value: T, cap: number) {
  list.push(value);
  if (list.length > cap) list.splice(0, list.length - cap);
}

/**
 * Two-seat game room: the deterministic action relay (ADR-060). It holds a plain `GameState` and
 * `seq`; it never enforces game rules.
 *
 * - Created only by the Quick Play queue (`matchMaker.createRoom` with a registered setup id):
 *   both users' ids, names, avatars and server-loaded decks. Who sits on seat 0 is decided here
 *   with the CSPRNG; who starts is decided by rock-paper-scissors (ADR-061).
 * - `GAME_RPS`: each seat picks once per round (no take-back); until both picked the room only
 *   tells who locked in, never the move (`RpsStatus`, personalised: a seat's own connections see
 *   its move). Both picked: the reveal goes out; a tie opens the next round at once, otherwise the
 *   winner is the starting player and the start burst (`gameStartActions`) runs. Before that the
 *   state is the empty initial state and game actions / mulligans are ignored.
 * - Joining (`joinById(gameId, { token })`): the two matched users get their seats (also on a
 *   later visit and from several tabs); any other signed-in, unbanned user is a spectator.
 *   Everyone receives `GAME_INFO` and a `GAME_SNAPSHOT` on join and reconnect, and a snapshot on
 *   request.
 * - `GAME_ACTION`: only from a seat, only for that seat (`action.seat`; the reducer touches only
 *   the acting seat's zones), never relay-only actions; randomness is resolved here, then
 *   reduce → `seq` + 1 → broadcast. Rejected or malformed actions are dropped (logged at debug).
 * - `GAME_MULLIGAN`: each seat decides once in boot stage MULLIGAN; the decision is announced
 *   in `GAME_INFO` (`mulliganDecided`, so clients wait for the other seat, also after a reload);
 *   the second decision starts the game. Phase automations and timed clears run here (formerly in the local relay).
 * - Chat (ADR-045): a room message from a seat, stamped and broadcast to everyone.
 * - History (ADR-060 revision 2026-11-04): the room keeps the game log (the shared
 *   `describeAction` entry of every committed action, the same entry each client derives live)
 *   and the chat for its lifetime, in memory, capped at the newest `GAME_LOG_HISTORY` /
 *   `GAME_CHAT_HISTORY`. Every snapshot carries them (`GameSnapshot`), so a reload, reconnect or
 *   late join shows the full history. A seat's "mulligan: no" (no action) is a room-made line,
 *   recorded and broadcast to everyone as `GAME_LOG` (human 2026-11-05).
 * - `GAME_REMATCH` (human 2026-11-07, ADR-063): each seat toggles its rematch vote once the
 *   rock-paper-scissors result is known; the votes go to everyone (join / reconnect / change).
 *   Both voted: the game restarts from a fresh state (`resetGame`), votes and mulligan flags
 *   cleared, log and chat kept. After a result the loser starts at once (new shuffles and uids,
 *   the normal start burst, mulligan); without one rock-paper-scissors runs again.
 * - A dropped seat may reconnect for `GAME_RECONNECT_SECONDS` (120 s); once no seated user is
 *   connected for that long, the room disconnects everyone and disposes.
 *
 * The full state goes to every client, spectators included (manual simulator; legacy did the
 * same). Handlers never throw: errors are logged and the action is dropped.
 */
export class GameRoom extends Room {
  /** Reconnection / abandon window in seconds (tests shorten it). */
  static reconnectSeconds = GAME_RECONNECT_SECONDS;

  private state0: GameState = createInitialState();
  private seq = 0;
  private ctx: ReducerContext = { catalog: () => undefined };
  private format: QuickPlayFormat = 'standard';
  private seatMeta: [SeatMeta, SeatMeta] | null = null;
  /** sessionId → seat, or null for a spectator. */
  private readonly sessions = new Map<string, Seat | null>();
  /** Seated sessions that dropped and may still reconnect. */
  private readonly dropped = new Set<string>();
  private decks: [StartDeck, StartDeck] | null = null;
  /** Rock-paper-scissors: open round, its locked moves, the latest reveal, the result. */
  private rpsRound = 1;
  private readonly rpsPicks = new Map<Seat, RpsChoice>();
  private rpsLast: RpsReveal | null = null;
  private startingPlayer: Seat | null = null;
  /** Seats that took their mulligan decision. */
  private readonly decided = new Set<Seat>();
  /** Rematch votes per seat (ADR-063). */
  private rematchVotes: [boolean, boolean] = [false, false];
  /** Keyed relay timers (timed clears, automations); a new timer under a key replaces the old. */
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private timerKey = 0;
  private abandonTimer: ReturnType<typeof setTimeout> | null = null;
  /** Game log and chat history (newest last, capped). */
  private readonly logHistory: RoomLogItem[] = [];
  private readonly chatHistory: ChatMessage[] = [];

  static override async onAuth(
    token: string,
    options: { token?: unknown } | undefined,
    _context: AuthContext,
  ): Promise<RoomAuth> {
    return authenticateRoomJoin(token, options);
  }

  override onCreate(options: { setupId?: unknown } | undefined) {
    const setup = takeGameSetup(options?.setupId);
    if (!setup) throw new ServerError(403, 'game rooms are created by matchmaking');
    const index = getCardIndex();
    if (!index) throw new ServerError(503, 'cards_unavailable');
    // Same lookup as the clients' (`resolveCard` with its fallback card), so every reducer run
    // on the server and on the clients ends in the same state.
    this.ctx = { catalog: (id) => resolveCard(index, id) };
    this.autoDispose = false;
    this.maxClients = GAME_MAX_CLIENTS;
    this.format = setup.format;

    const [a, b] = setup.players;
    const seated = randomSeat() === 0 ? ([a, b] as const) : ([b, a] as const);
    this.seatMeta = [seated[0], seated[1]].map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      deckName: p.deck.name,
      mainSleeveId: p.deck.mainSleeveId,
      eggSleeveId: p.deck.eggSleeveId,
    })) as [SeatMeta, SeatMeta];
    this.decks = [seated[0].deck, seated[1].deck];

    this.onMessage(GAME_ACTION, (client, payload: unknown) =>
      this.guard('action', () => this.clientAction(client, payload)),
    );
    this.onMessage(GAME_MULLIGAN, (client, payload: unknown) =>
      this.guard('mulligan', () => this.mulligan(client, payload)),
    );
    this.onMessage(GAME_RPS, (client, payload: unknown) =>
      this.guard('rps', () => this.rps(client, payload)),
    );
    this.onMessage(GAME_REMATCH, (client, payload: unknown) =>
      this.guard('rematch', () => this.rematch(client, payload)),
    );
    this.onMessage(GAME_SNAPSHOT, (client) =>
      this.guard('snapshot', () => client.send(GAME_SNAPSHOT, this.snapshot())),
    );
    this.onMessage(CHAT_MESSAGE, (client, payload: unknown) =>
      this.guard('chat', () => this.chat(client, payload)),
    );
    // Nobody may ever come: the room still goes away.
    this.armAbandonTimer();
  }

  override onJoin(client: Client) {
    const auth = client.auth as RoomAuth;
    const seat = this.seatMeta ? seatOfUser({ seats: this.seatMeta }, auth.userId) : null;
    this.sessions.set(client.sessionId, seat);
    if (seat !== null) this.clearAbandonTimer();
    client.send(GAME_RPS, this.rpsStatus(seat));
    client.send(GAME_REMATCH, this.rematchStatus());
    client.send(GAME_SNAPSHOT, this.snapshot());
    this.broadcastInfo();
  }

  override onDrop(client: Client) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined) return;
    this.dropped.add(client.sessionId);
    this.allowReconnection(client, GameRoom.reconnectSeconds);
    this.broadcastInfo();
  }

  override onReconnect(client: Client) {
    this.dropped.delete(client.sessionId);
    const seat = this.sessions.get(client.sessionId) ?? null;
    client.send(GAME_RPS, this.rpsStatus(seat));
    client.send(GAME_REMATCH, this.rematchStatus());
    client.send(GAME_SNAPSHOT, this.snapshot());
    this.broadcastInfo();
  }

  override onLeave(client: Client) {
    this.sessions.delete(client.sessionId);
    this.dropped.delete(client.sessionId);
    if (![...this.sessions.values()].some((seat) => seat !== null)) this.armAbandonTimer();
    this.broadcastInfo();
  }

  override onDispose() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.clearAbandonTimer();
  }

  /** The seat of a connection, null for a spectator, undefined when unknown (tests). */
  seatOf(sessionId: string): Seat | null | undefined {
    return this.sessions.get(sessionId);
  }

  /** Current snapshot with the log / chat history (tests, join, reconnect, request). */
  snapshot(): GameSnapshot {
    return {
      seq: this.seq,
      state: this.state0,
      log: [...this.logHistory],
      chat: [...this.chatHistory],
    };
  }

  /** The rock-paper-scissors status as `seat` (null: a spectator) may see it. */
  rpsStatus(seat: Seat | null): RpsStatus {
    return {
      round: this.rpsRound,
      locked: [this.rpsPicks.has(0), this.rpsPicks.has(1)],
      own: seat === null ? null : (this.rpsPicks.get(seat) ?? null),
      last: this.rpsLast,
      startingPlayer: this.startingPlayer,
    };
  }

  /** The rematch votes (ADR-063), the same for everyone. */
  rematchStatus(): RematchStatus {
    return { votes: [this.rematchVotes[0], this.rematchVotes[1]] };
  }

  info(): GameRoomInfo {
    const connected = (seat: Seat) =>
      [...this.sessions].some(([id, s]) => s === seat && !this.dropped.has(id));
    const meta = this.seatMeta!;
    return {
      gameId: this.roomId,
      format: this.format,
      seats: [
        { ...meta[0], connected: connected(0), mulliganDecided: this.decided.has(0) },
        { ...meta[1], connected: connected(1), mulliganDecided: this.decided.has(1) },
      ],
      spectators: [...this.sessions.values()].filter((s) => s === null).length,
    };
  }

  private guard(what: string, run: () => void) {
    try {
      run();
    } catch (error) {
      console.error(`[game ${this.roomId}] ${what} handler failed`, error);
    }
  }

  private broadcastInfo() {
    if (this.seatMeta) this.broadcast(GAME_INFO, this.info());
  }

  private broadcastRps() {
    for (const client of this.clients) {
      client.send(GAME_RPS, this.rpsStatus(this.sessions.get(client.sessionId) ?? null));
    }
  }

  private rps(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined || this.startingPlayer !== null) return;
    const { round, choice } =
      typeof payload === 'object' && payload !== null
        ? (payload as { round?: unknown; choice?: unknown })
        : {};
    // Locked in: a second pick of the round (another tab, a double click) is ignored.
    if (round !== this.rpsRound || !isRpsChoice(choice) || this.rpsPicks.has(seat)) return;
    this.rpsPicks.set(seat, choice);
    const picks = [this.rpsPicks.get(0), this.rpsPicks.get(1)] as const;
    if (!picks[0] || !picks[1]) {
      this.broadcastRps();
      return;
    }
    const winner = rpsWinner(picks[0], picks[1]);
    this.rpsLast = { round: this.rpsRound, picks: [picks[0], picks[1]], winner };
    if (winner === null) {
      // Tie (confirmed by the human 2026-11-04, divergence #84): the next round opens
      // at once; the clients show the reveal, then the choice again.
      this.rpsRound += 1;
      this.rpsPicks.clear();
      this.broadcastRps();
      return;
    }
    this.startingPlayer = winner;
    this.broadcastRps();
    for (const action of gameStartActions(this.decks!, winner, relayRandom)) this.commit(action);
  }

  /**
   * A seat's rematch vote (toggle). Ignored from spectators and before the rock-paper-scissors
   * result. The second vote restarts the game (`rematchActions`): after a result the loser
   * starts, otherwise rock-paper-scissors decides again (its round state is reset here).
   */
  private rematch(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined || this.startingPlayer === null) return;
    const vote =
      typeof payload === 'object' && payload !== null && (payload as { vote?: unknown }).vote;
    if (typeof vote !== 'boolean' || this.rematchVotes[seat] === vote) return;
    this.rematchVotes[seat] = vote;
    if (!this.rematchVotes[0] || !this.rematchVotes[1]) {
      this.broadcast(GAME_REMATCH, this.rematchStatus());
      return;
    }
    const starter = rematchStarter(this.state0.result);
    this.rematchVotes = [false, false];
    this.decided.clear();
    // Follow-ups of the old game (timed clears, automations) must not touch the new one.
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.rpsRound = 1;
    this.rpsPicks.clear();
    this.rpsLast = null;
    this.startingPlayer = starter;
    for (const action of rematchActions(this.decks!, seat, starter, relayRandom))
      this.commit(action);
    this.broadcast(GAME_REMATCH, this.rematchStatus());
    this.broadcastRps();
    this.broadcastInfo();
  }

  private clientAction(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined) return; // spectators are read-only
    if (this.startingPlayer === null) return; // no game before the rock-paper-scissors result
    if (!isClientAction(payload) || payload.seat !== seat) {
      console.debug(`[game ${this.roomId}] dropped unauthorised or malformed action`);
      return;
    }
    let action: Action;
    try {
      action = resolveClientAction(this.state0, payload, relayRandom);
    } catch {
      return;
    }
    this.commit(action);
  }

  private mulligan(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined) return;
    if (this.state0.bootStage !== 2 || this.decided.has(seat)) return;
    const wanted =
      typeof payload === 'object' && payload !== null && (payload as { wanted?: unknown }).wanted;
    this.decided.add(seat);
    const last = this.decided.size === 2;
    // "mulligan: no" sends no action: the room makes the log line and broadcasts it to everyone
    // (human 2026-11-05), before the security deal it triggers.
    if (wanted !== true) {
      const line: RoomLogItem = { seq: this.seq, entry: { kind: 'mulligan', taken: false, seat } };
      this.recordLog(line);
      this.broadcast(GAME_LOG, line);
    }
    // The decided flags first: the deciding client switches its dialog to "waiting" before its
    // security arrives; after the second decision both flags close the dialogs (ADR-060).
    this.broadcastInfo();
    for (const action of mulliganActions(this.state0, seat, wanted === true, last, relayRandom)) {
      this.commit(action);
    }
  }

  private chat(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined) return;
    const raw =
      typeof payload === 'object' && payload !== null
        ? (payload as { text?: unknown }).text
        : undefined;
    const text = normalizeChatText(raw);
    if (text === null) return;
    const message: ChatMessage = { id: randomUUID(), seat, text, at: Date.now() };
    pushCapped(this.chatHistory, message, GAME_CHAT_HISTORY);
    this.broadcast(CHAT_MESSAGE, message);
  }

  /** Reduce, sequence, broadcast, schedule follow-ups. False when the reducer rejected it. */
  private commit(action: Action): boolean {
    const prev = this.state0;
    let result: ApplyResult;
    try {
      result = applyAction(prev, action, this.ctx);
    } catch (error) {
      // Malformed fields the shape check let through (e.g. a non-array `uids`).
      console.debug(`[game ${this.roomId}] reducer threw on`, action.type, error);
      return false;
    }
    if (result.rejected) {
      console.debug(`[game ${this.roomId}] rejected`, action.type, result.rejected);
      return false;
    }
    const next = result.state;
    // Timer-driven clears of something already gone are not worth a broadcast.
    if (next === prev && (action.type === 'clearHighlight' || action.type === 'clearIndicators'))
      return true;
    this.state0 = next;
    this.seq += 1;
    const sequenced: ServerAction = { ...action, seq: this.seq };
    this.recordAction(prev, sequenced, next);
    this.broadcast(GAME_ACTION, sequenced);
    this.afterCommit(action, prev, next);
    return true;
  }

  /** The log line of a committed action, as every client derives it from the same stream. */
  private recordAction(prev: GameState, action: ServerAction, next: GameState) {
    let entry: ReturnType<typeof describeAction>;
    try {
      entry = describeAction(prev, action, next, this.ctx);
    } catch (error) {
      console.debug(`[game ${this.roomId}] describeAction threw on`, action.type, error);
      return;
    }
    if (entry) this.recordLog({ seq: action.seq, entry });
  }

  private recordLog(item: RoomLogItem) {
    pushCapped(this.logHistory, item, GAME_LOG_HISTORY);
  }

  private schedule(key: string | null, ms: number, run: () => void) {
    const k = key ?? `t${++this.timerKey}`;
    const old = this.timers.get(k);
    if (old) clearTimeout(old);
    this.timers.set(
      k,
      setTimeout(() => {
        this.timers.delete(k);
        this.guard('timer', run);
      }, ms),
    );
  }

  /** Same follow-ups as the local relay, for both seats: timed clears and phase automations. */
  private afterCommit(action: Action, prev: GameState, next: GameState) {
    const clear = timedClearFor(action);
    if (clear) {
      this.schedule(clear.key, clear.delayMs, () => {
        if (timedClearApplies(this.state0, clear.action)) this.commit(clear.action);
      });
    }
    const suggestion = suggestedAutomation(next, action, prev);
    if (suggestion) this.schedule(null, automationDelayMs(action), () => this.commit(suggestion));
  }

  private armAbandonTimer() {
    if (this.abandonTimer) return;
    this.abandonTimer = setTimeout(() => {
      this.abandonTimer = null;
      this.disconnect().catch((error: unknown) =>
        console.error(`[game ${this.roomId}] disconnect failed`, error),
      );
    }, GameRoom.reconnectSeconds * 1000);
  }

  private clearAbandonTimer() {
    if (this.abandonTimer) clearTimeout(this.abandonTimer);
    this.abandonTimer = null;
  }
}
