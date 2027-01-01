import { randomUUID } from 'node:crypto';
import { Room, ServerError, type AuthContext, type Client, type Delayed } from '@colyseus/core';
import {
  BANNED_CLOSE_CODE,
  CHAT_MESSAGE,
  DEFAULT_EGG_SLEEVE_ID,
  DEFAULT_SLEEVE_ID,
  GAME_ACTION,
  GAME_CHAT_HISTORY,
  GAME_DECK_PICK,
  GAME_INACTIVITY,
  GAME_INFO,
  GAME_LOBBY,
  GAME_LOBBY_CLOSED_CODE,
  GAME_LOBBY_KICKED_CODE,
  GAME_LOG,
  GAME_LOG_HISTORY,
  GAME_MAX_CLIENTS,
  GAME_MULLIGAN,
  GAME_PILE_PEEK,
  GAME_RECONNECT_SECONDS,
  GAME_REMATCH,
  GAME_RPS,
  GAME_SNAPSHOT,
  GAME_SPECTATE,
  GAME_SPECTATOR_CHAT,
  INACTIVITY_CLAIMS_BEFORE_LOSS,
  INACTIVITY_COUNTDOWN_MS,
  INACTIVITY_NOTICE_MS,
  STARTER_DECKS,
  STARTER_MATCHUPS,
  applyAction,
  automationDelayMs,
  createInitialState,
  defaultLobbyTitle,
  describeAction,
  endedPeeks,
  expandDeck,
  gameStartActions,
  isClientAction,
  isKnownStarterDeckId,
  isLobbyFormat,
  isLobbyVisibility,
  isPilePeekRequest,
  isRpsChoice,
  lobbyDeckEligible,
  lobbyEntryBlocker,
  lobbyFormatLabel,
  lobbyPlayMode,
  lobbyPlayerCount,
  lobbyStartBlocker,
  LOBBY_MAX_PLAYERS,
  mulliganActions,
  nextMatchup,
  normalizeChatText,
  normalizeLobbyPassword,
  normalizeLobbyTitle,
  redactForSpectator,
  redactLogEntry,
  redactSpectatorAction,
  rematchActions,
  rematchStarter,
  resolveCard,
  resolveClientAction,
  resolveDeckPick,
  resultCounts,
  rpsWinner,
  seatOfUser,
  spectatorAliasRotation,
  spectatorPatch,
  suggestedAutomation,
  timedClearApplies,
  timedClearFor,
  type Action,
  type ApplyResult,
  type ChatMessage,
  type DeckPickResolution,
  type DeckPickStatus,
  type GameResult,
  type GameRoomInfo,
  type GameSeatInfo,
  type GameSnapshot,
  type GameSpectator,
  type GameState,
  type InactivityStatus,
  type LobbyRole,
  type LobbyStatus,
  type LobbyVisibility,
  type LobbyFormat,
  type PeekPile,
  type PilePeekStatus,
  type PlayMode,
  type ReducerContext,
  type RematchStatus,
  type RpsChoice,
  type RpsReveal,
  type RoomLogItem,
  type RpsStatus,
  type Seat,
  type SpectatorChatMessage,
  type SpectatorUpdate,
  type StartDeck,
  type StarterDeckId,
  type ServerAction,
} from '@drasil/shared';
import { getCardIndex } from '../cards/cardIndex';
import { recordResult } from '../db/gameResults';
import { blockedEither, loadRelation } from '../friends/friendStore';
import { isLobbySetup, takeGameSetup, type GameSetupPlayer } from './gameSetups';
import { consumeInvites, dropInvitesForGame, hasInvite } from './lobbyInvites';
import { publishGame, publishLobby, removeGame, removeLobby } from './lobbyRegistry';
import { loadQuickPlayDeck, type QuickPlayDeck } from './quickPlayDecks';
import { randomIndex, randomSeat, relayRandom } from './random';
import { releaseRoom, setSeated } from './inGame';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';
import type { RoomTranscript, TranscriptKind } from '../reports/transcript';

type SeatMeta = Omit<GameSeatInfo, 'connected' | 'mulliganDecided'>;

/** The deck-pick stage of a Starter game (ADR-066). Index = `Seat`. */
interface DeckPick {
  /** Index into `STARTER_MATCHUPS`. */
  matchup: number;
  chosen: [StarterDeckId | null, StarterDeckId | null];
  ready: [boolean, boolean];
  reroll: [boolean, boolean];
  rerolled: boolean;
  resolved: DeckPickResolution | null;
}

/** One user in a custom room's lobby stage (ADR-078); several tabs are one member. */
interface LobbyMember {
  userId: string;
  displayName: string;
  avatarId: string;
  discordAvatarUrl: string | null;
  role: LobbyRole;
  /** The server-loaded deck and its key; null before one was chosen. */
  deckKey: string | null;
  deck: QuickPlayDeck | null;
  /** Bumped by every deck request: a slower, older load is dropped. */
  deckRequest: number;
}

/** A custom room's lobby (ADR-078); kept after the start for the private-room join rule. */
interface Lobby {
  title: string;
  leaderId: string;
  leaderName: string;
  format: LobbyFormat;
  visibility: LobbyVisibility;
  /** Set at creation (human 2026-11-09); the leader may change it until the start (2026-11-11). */
  spectatorsAllowed: boolean;
  /** Decks with custom cards may be played (ADR-091); the leader may change it until the start. */
  customCardsAllowed: boolean;
  /** Null: none. Only ever compared here, never sent. */
  password: string | null;
  /** Join order. */
  members: Map<string, LobbyMember>;
  /** Removed by the leader: may not come back. */
  kicked: Set<string>;
  /** Everyone who ever entered (a private room lets them back in, also after the start). */
  admitted: Set<string>;
  started: boolean;
  /** Dissolved (the leader left): the room is disconnecting. */
  closed: boolean;
  createdAt: number;
}

/** The inactivity measurement of the turn seat (ADR-067). */
interface Inactivity {
  /** The seat measured: `state.turn` when the measurement (re)started. */
  seat: Seat;
  /** When its turn started (room clock). */
  turnStart: number;
  /** The notice went out (the opponent may start the countdown). */
  notice: boolean;
  /** End of the running countdown; null: none. */
  deadline: number | null;
  /** The pending notice or countdown timer (Colyseus clock). */
  timer: Delayed | null;
}

/** Appends `value`, dropping the oldest entries beyond `cap` (in place). */
function pushCapped<T>(list: T[], value: T, cap: number) {
  list.push(value);
  if (list.length > cap) list.splice(0, list.length - cap);
}

/**
 * Two-seat game room: the deterministic action relay (ADR-060). It holds a plain `GameState` and
 * `seq`; it never enforces game rules.
 *
 * - Created only with a registered setup id (`matchMaker.createRoom`): by the Quick Play queue
 *   (both users' ids, names, avatars and server-loaded decks) or by `POST /api/lobbies` (a custom
 *   room, ADR-078: leader, format, visibility). Who sits on seat 0 is decided here with the
 *   CSPRNG; who starts is decided by rock-paper-scissors (ADR-061).
 * - Custom rooms (ADR-078) open with the lobby stage (`GAME_LOBBY`, room metadata, never in
 *   `GameState`): joiners are players while one of the two player seats is free, else
 *   spectators, and may switch while a seat is free; the leader edits title and format, kicks
 *   (close code `GAME_LOBBY_KICKED_CODE`, no way back) and starts once `lobbyStartBlocker` allows
 *   it (Standard: both players' server-loaded decks eligible). Private rooms admit the leader,
 *   invited users (`lobbyInvites`) and earlier members only; a lobby join is refused when the
 *   user blocks or is blocked by a member. A non-leader's last connection leaving frees their
 *   place; the leader's dissolves the lobby (everyone closed with `GAME_LOBBY_CLOSED_CODE`).
 *   Lobby connections may reconnect for `lobbyReconnectSeconds`. Start: the two players become
 *   the seats exactly like a Quick Play match (seat order by CSPRNG, Starter deck pick, …); the
 *   room list entry and the lobby's invites go away; everything below applies unchanged.
 * - Starter games (ADR-066, human 2026-11-07) open with the deck-pick stage (`GAME_DECK_PICK`):
 *   the room draws one of `STARTER_MATCHUPS` (CSPRNG); each seat logs in one of its two decks
 *   (switching freely) and locks it with "ready"; everyone sees both current choices. One reroll
 *   per stage: once both seats voted, another matchup is drawn (never the current one) and
 *   choices, ready flags and votes reset; later votes are dropped. Both ready: different decks →
 *   each its own; the same deck → the room assigns the two at random (`forced`). The starter decks
 *   (with their sleeves) become the seats' decks and rock-paper-scissors opens. A rematch keeps
 *   them. Until then rock-paper-scissors picks are ignored. Standard games skip the stage.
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
 * - Win counters (ADR-064): when a committed action sets `state.result` (null → set), the
 *   winner seat's user gets a win in the room's format and both seats' users a game played
 *   (`recordResult`, fire-and-forget). A further result action counts nothing; after a rematch
 *   reset the next result counts again.
 *   Early exits (ADR-064 revision, #105): the room notes when the game really starts (boot stage
 *   GAME_IN_PROGRESS, reset by a rematch); a surrender, leave or timeout within
 *   `EARLY_EXIT_GRACE_MS` of it (or before it) counts nothing (`resultCounts`); admitted always
 *   counts.
 * - Leaving (human 2026-11-07, #105): once no connection of a seat is left (a consented leave, or a
 *   drop not reconnected within the window) while the game runs (boot stage GAME_IN_PROGRESS, no
 *   result), the room commits `forfeit` (`left`) for that seat: the other seat wins. Before boot
 *   stage GAME_IN_PROGRESS or after a result leaving changes nothing.
 * - Inactivity (human 2026-11-07, ADR-067): while the game runs, the turn seat is measured from its
 *   turn start or its last applied client action, whichever is later (chat does not count). After
 *   `INACTIVITY_NOTICE_MS` the status (`GAME_INACTIVITY`) offers the opponent the countdown; once
 *   it starts it (`GAME_INACTIVITY`, once per episode), `INACTIVITY_COUNTDOWN_MS` later the room
 *   commits `claimTurn` (the opponent takes over the turn; human 2026-12-31) and, once that
 *   seat's turn was claimed `INACTIVITY_CLAIMS_BEFORE_LOSS` times in the game, `forfeit`
 *   (`timeout`) instead. Any applied action of the inactive seat, a turn change, a
 *   result, a rematch or the dispose clears it. Timers run on the room clock.
 * - A dropped seat may reconnect for `GAME_RECONNECT_SECONDS` (120 s); once no seated user is
 *   connected for that long, the room disconnects everyone and disposes.
 *
 * - Spectators (human 2026-11-09, ADR-081): a user without a seat joins only where the room
 *   allows it (custom rooms: spectators allowed, private rooms only for admitted users) and never
 *   next to a player they block or are blocked by; a password room asks for the password unless
 *   the user is an earlier member or a friend of a player. Seated players get the full state
 *   (unchanged); spectators get a redacted stream instead: `GAME_SNAPSHOT` with
 *   `redactForSpectator` and, per committed action, a `GAME_SPECTATE` update (the redacted
 *   action, the zone-level patch of the redacted state and the redacted log line) — never a
 *   hidden card identity. Card uids reach spectators through a per-game alias map that is renewed
 *   for the shuffled zones on every shuffle / mulligan. Spectators have their own chat
 *   (`GAME_SPECTATOR_CHAT`, never sent to a player connection) and read the players' chat; they
 *   may reconnect within the window and count for nothing (wins, inactivity, forfeits).
 *   `GAME_INFO` lists them (`spectatorList`). The running game is listed for the Spectate list
 *   (`publishGame`) from its seating until the room goes away.
 * - "Look at top card" (human 2026-11-12, ADR-085, divergence #125): `GAME_PILE_PEEK` — a seat
 *   opens (`uid` = the pile's current top card, else ignored) or closes the look at its own deck /
 *   egg deck top card while the game runs. The room keeps the peeked uid (never sent) and sends
 *   everyone the pile flags only (`PilePeekStatus`), on join / reconnect / snapshot and on every
 *   change. A committed change of that pile (`endedPeeks`: another top card, a reorder), a result
 *   or the seat's last connection leaving ends it. Room metadata, not game state; no log line.
 *
 * Handlers never throw: errors are logged and the action is dropped.
 */
export class GameRoom extends Room {
  /** Reconnection / abandon window in seconds (tests shorten it). */
  static reconnectSeconds = GAME_RECONNECT_SECONDS;
  /** Reconnection window of lobby-stage connections in seconds (ADR-078; tests shorten it). */
  static lobbyReconnectSeconds = 30;
  /** Inactivity notice / countdown (ms; tests shorten them, ADR-067). */
  static inactivityNoticeMs = INACTIVITY_NOTICE_MS;
  static inactivityCountdownMs = INACTIVITY_COUNTDOWN_MS;
  /** Turn claims per seat and game before an expired countdown is a loss (tests change it). */
  static inactivityClaimsBeforeLoss = INACTIVITY_CLAIMS_BEFORE_LOSS;
  /** The room's wall clock (epoch ms); tests move it. Never used in shared code. */
  static now: () => number = () => Date.now();

  private state0: GameState = createInitialState();
  private seq = 0;
  private ctx: ReducerContext = { catalog: () => undefined };
  /** How the seated game runs and which win counter a result goes to (`lobbyPlayMode`). */
  private format: PlayMode = 'standard';
  /** A Quick Play game's format (its queue's, listed in Spectate); custom rooms use the lobby's. */
  private queueFormat: LobbyFormat = 'standard';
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
  /** Starter games: the deck-pick stage (ADR-066); null for Standard. */
  private pick: DeckPick | null = null;
  /** Keyed relay timers (timed clears, automations); a new timer under a key replaces the old. */
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private timerKey = 0;
  private abandonTimer: ReturnType<typeof setTimeout> | null = null;
  /** Game log and chat history (newest last, capped). */
  private readonly logHistory: RoomLogItem[] = [];
  private readonly chatHistory: ChatMessage[] = [];
  /** When the current game reached boot stage GAME_IN_PROGRESS (#105); null before / after a reset. */
  private startedAt: number | null = null;
  /** The turn seat's inactivity measurement while the game runs (ADR-067); null otherwise. */
  private inactivity: Inactivity | null = null;
  /** Each seat's last applied client action (room clock, ADR-067). */
  private readonly lastActivity: [number, number] = [0, 0];
  /** How often each seat's turn was claimed in this game (ADR-067 revision); a rematch resets it. */
  private turnClaims: [number, number] = [0, 0];
  /** Custom rooms (ADR-078): the lobby; null in a Quick Play room. */
  private lobby: Lobby | null = null;
  /** sessionId → userId of every connection (dropped ones included until they leave). */
  private readonly sessionUsers = new Map<string, string>();
  /** Connections the room closes itself (kick, dissolve): no reconnection for them. */
  private readonly closing = new Set<string>();
  /** userId → how the room shows them (the spectator list, ADR-081). */
  private readonly userMeta = new Map<string, GameSpectator>();
  /** Spectator aliases of card uids (ADR-081); a uid without an entry is its own alias. */
  private readonly aliases = new Map<string, string>();
  /** The redacted state the spectators hold (the base of the next patch); null: no spectator. */
  private spectatorView: GameState | null = null;
  /** The spectators' chat (ADR-081), newest last, capped like the players' chat. */
  private readonly spectatorChatHistory: SpectatorChatMessage[] = [];
  /**
   * Users who watched this game as spectators (no seat, after the seating), also after they left:
   * a spectator-chat report needs the reporter to be one (ADR-084).
   */
  private readonly spectatorUsers = new Set<string>();
  /** When the seats were set (Quick Play: creation; custom room: start); the list's order. */
  private seatedAt = 0;
  /** Users banned while in this room (ADR-083): a pending reconnection of theirs is closed. */
  private readonly bannedUsers = new Set<string>();
  /** "Look at top card" (ADR-085): the peeked top uid per seat and pile, null = closed. */
  private readonly peeks: [Record<PeekPile, string | null>, Record<PeekPile, string | null>] = [
    { deck: null, eggDeck: null },
    { deck: null, eggDeck: null },
  ];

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
    if (isLobbySetup(setup)) {
      const {
        leaderId,
        leaderName,
        format,
        visibility,
        title,
        spectatorsAllowed,
        customCardsAllowed,
        password,
      } = setup.lobby;
      this.format = lobbyPlayMode(format);
      this.lobby = {
        title: title ?? defaultLobbyTitle(leaderName),
        leaderId,
        leaderName,
        format,
        visibility,
        spectatorsAllowed,
        customCardsAllowed,
        password,
        members: new Map(),
        kicked: new Set(),
        admitted: new Set([leaderId]),
        started: false,
        closed: false,
        createdAt: GameRoom.now(),
      };
      this.publishLobby();
    } else {
      // Exactly like a custom room of the queue's format (ADR-080): every deck format plays
      // like Standard, Starter Matchups opens the deck-pick stage.
      this.queueFormat = setup.format;
      this.seatPlayers(lobbyPlayMode(setup.format), setup.players);
      this.publishGameListing();
    }

    this.onMessage(GAME_ACTION, (client, payload: unknown) =>
      this.guard('action', () => this.clientAction(client, payload)),
    );
    this.onMessage(GAME_MULLIGAN, (client, payload: unknown) =>
      this.guard('mulligan', () => this.mulligan(client, payload)),
    );
    this.onMessage(GAME_DECK_PICK, (client, payload: unknown) =>
      this.guard('deckPick', () => this.deckPick(client, payload)),
    );
    this.onMessage(GAME_RPS, (client, payload: unknown) =>
      this.guard('rps', () => this.rps(client, payload)),
    );
    this.onMessage(GAME_REMATCH, (client, payload: unknown) =>
      this.guard('rematch', () => this.rematch(client, payload)),
    );
    this.onMessage(GAME_SNAPSHOT, (client) =>
      this.guard('snapshot', () => {
        client.send(GAME_SNAPSHOT, this.snapshotFor(client.sessionId));
        client.send(GAME_INACTIVITY, this.inactivityStatus());
        client.send(GAME_PILE_PEEK, this.pilePeekStatus());
      }),
    );
    this.onMessage(GAME_PILE_PEEK, (client, payload: unknown) =>
      this.guard('pile peek', () => this.pilePeek(client, payload)),
    );
    this.onMessage(GAME_SPECTATOR_CHAT, (client, payload: unknown) =>
      this.guard('spectator chat', () => this.spectatorChat(client, payload)),
    );
    this.onMessage(GAME_INACTIVITY, (client) =>
      this.guard('inactivity', () => this.startCountdown(client)),
    );
    this.onMessage(CHAT_MESSAGE, (client, payload: unknown) =>
      this.guard('chat', () => this.chat(client, payload)),
    );
    this.onMessage(GAME_LOBBY, (client, payload: unknown) =>
      this.guard('lobby', () => this.lobbyRequest(client, payload)),
    );
    // Nobody may ever come: the room still goes away.
    this.armAbandonTimer();
  }

  /**
   * The two players become the seats (a Quick Play match, or a custom room's start): seat order
   * by the CSPRNG; Standard takes their server-loaded decks, Starter opens the deck-pick stage.
   */
  private seatPlayers(format: PlayMode, players: readonly [GameSetupPlayer, GameSetupPlayer]) {
    this.format = format;
    const [a, b] = players;
    const seated = randomSeat() === 0 ? ([a, b] as const) : ([b, a] as const);
    this.seatMeta = [seated[0], seated[1]].map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      discordAvatarUrl: p.discordAvatarUrl,
      // Starter: no deck until the deck-pick stage is resolved.
      deckName: p.deck?.name ?? '',
      mainSleeveId: p.deck?.mainSleeveId ?? DEFAULT_SLEEVE_ID,
      eggSleeveId: p.deck?.eggSleeveId ?? DEFAULT_EGG_SLEEVE_ID,
    })) as [SeatMeta, SeatMeta];
    if (this.format === 'starter') {
      this.pick = {
        matchup: nextMatchup(null, randomIndex(STARTER_MATCHUPS.length)),
        chosen: [null, null],
        ready: [false, false],
        reroll: [false, false],
        rerolled: false,
        resolved: null,
      };
      this.seatedAt = GameRoom.now();
    } else {
      this.seatedAt = GameRoom.now();
      const [d0, d1] = [seated[0].deck, seated[1].deck];
      if (!d0 || !d1) throw new ServerError(400, 'standard games need both decks');
      this.decks = [d0, d1];
    }
  }

  override onJoin(client: Client, options?: { password?: unknown }): void | Promise<void> {
    const auth = client.auth as RoomAuth;
    this.userMeta.set(auth.userId, {
      userId: auth.userId,
      displayName: auth.displayName,
      avatarId: auth.avatarId,
      discordAvatarUrl: auth.discordAvatarUrl,
    });
    if (this.lobby && !this.lobby.started) return this.joinLobby(client, options?.password);
    return this.joinGame(client, options?.password);
  }

  /**
   * A spectator's relation to the two players (ADR-081): a block in either direction with one of
   * them refuses the join; being a friend of one waives a room password.
   */
  private async spectatorRelations(userId: string): Promise<{ blocked: boolean; friend: boolean }> {
    const meta = this.seatMeta!;
    let relations: Awaited<ReturnType<typeof loadRelation>>[];
    try {
      relations = await Promise.all(meta.map((m) => loadRelation(userId, m.userId)));
    } catch (error) {
      console.error(`[game ${this.roomId}] loading the spectator's relations failed`, error);
      throw new ServerError(503, 'blocks_unavailable');
    }
    return {
      blocked: relations.some((r) => r.iBlocked || r.blockedMe),
      friend: relations.some((r) => r.friendship?.status === 'accepted'),
    };
  }

  /** A join once the game exists (Quick Play, or a custom room after its start). */
  private async joinGame(client: Client, password?: unknown) {
    const auth = client.auth as RoomAuth;
    const seat = this.seatMeta ? seatOfUser({ seats: this.seatMeta }, auth.userId) : null;
    // A private custom room after its start (ADR-078): its seats and earlier members only.
    if (
      seat === null &&
      this.lobby?.visibility === 'private' &&
      !this.lobby.admitted.has(auth.userId)
    )
      throw new ServerError(403, 'private');
    // Custom room settings (human 2026-11-09): watchers only with spectators allowed (earlier
    // members stay welcome, human 2026-11-11), and the password for anyone not admitted before.
    if (
      seat === null &&
      this.lobby &&
      !this.lobby.spectatorsAllowed &&
      !this.lobby.admitted.has(auth.userId)
    )
      throw new ServerError(403, 'no_spectators');
    if (seat === null && this.seatMeta) {
      // ADR-081: no spectator next to a block; a player's friend needs no password.
      const relations = await this.spectatorRelations(auth.userId);
      if (relations.blocked) throw new ServerError(403, 'blocked');
      if (
        this.lobby?.password != null &&
        !this.lobby.admitted.has(auth.userId) &&
        !relations.friend &&
        password !== this.lobby.password
      )
        throw new ServerError(403, 'password');
      this.lobby?.admitted.add(auth.userId);
    }
    this.sessions.set(client.sessionId, seat);
    this.sessionUsers.set(client.sessionId, auth.userId);
    if (seat === null && this.seatMeta) this.spectatorUsers.add(auth.userId);
    if (seat !== null) {
      this.clearAbandonTimer();
      // Presence `inGame` (ADR-076): seated from the first connection on.
      setSeated(this.roomId, auth.userId, true);
    }
    if (this.lobby) client.send(GAME_LOBBY, this.lobbyStatus(auth.userId));
    const pick = this.deckPickStatus();
    if (pick) client.send(GAME_DECK_PICK, pick);
    client.send(GAME_RPS, this.rpsStatus(seat));
    client.send(GAME_REMATCH, this.rematchStatus());
    client.send(GAME_SNAPSHOT, this.snapshotFor(client.sessionId));
    client.send(GAME_INACTIVITY, this.inactivityStatus());
    client.send(GAME_PILE_PEEK, this.pilePeekStatus());
    this.broadcastInfo();
  }

  /**
   * A join during the lobby stage (ADR-078): kicked users never, private rooms only with an
   * invite (or as the leader / an earlier member), never next to a member the user blocks or is
   * blocked by. A newcomer plays while a seat is free.
   */
  private async joinLobby(client: Client, password: unknown) {
    const auth = client.auth as RoomAuth;
    const lobby = this.lobby!;
    const { userId } = auth;
    if (lobby.kicked.has(userId)) throw new ServerError(403, 'kicked');
    const invited = hasInvite(this.roomId, userId);
    if (lobby.visibility === 'private' && !lobby.admitted.has(userId)) {
      if (!invited) throw new ServerError(403, 'private');
    }
    // Password and spectator rule (human 2026-11-09); invited friends skip the password.
    const entry = lobbyEntryBlocker({
      password: lobby.password,
      givenPassword: password,
      admittedOrInvited: lobby.admitted.has(userId) || invited,
      alreadyMember: lobby.members.has(userId),
      spectatorsAllowed: lobby.spectatorsAllowed,
      players: lobbyPlayerCount([...lobby.members.values()]),
    });
    if (entry === 'password') throw new ServerError(403, 'password');
    if (entry === 'full') throw new ServerError(409, 'full');
    let blocked: string[];
    try {
      blocked = await blockedEither(userId);
    } catch (error) {
      console.error(`[game ${this.roomId}] loading the blocks failed`, error);
      throw new ServerError(503, 'blocks_unavailable');
    }
    // The lobby may have moved on while the blocks loaded.
    if (lobby.closed) throw new ServerError(410, 'closed');
    if (lobby.kicked.has(userId)) throw new ServerError(403, 'kicked');
    if ([...lobby.members.keys()].some((id) => id !== userId && blocked.includes(id)))
      throw new ServerError(403, 'blocked');
    lobby.admitted.add(userId);
    consumeInvites(this.roomId, userId);
    if (lobby.started) {
      await this.joinGame(client, password);
      return;
    }
    // The seats may have filled while the blocks loaded.
    if (
      !lobby.members.has(userId) &&
      !lobby.spectatorsAllowed &&
      lobbyPlayerCount([...lobby.members.values()]) >= LOBBY_MAX_PLAYERS
    )
      throw new ServerError(409, 'full');
    if (!lobby.members.has(userId)) {
      lobby.members.set(userId, {
        userId,
        displayName: auth.displayName,
        avatarId: auth.avatarId,
        discordAvatarUrl: auth.discordAvatarUrl,
        role:
          lobbyPlayerCount([...lobby.members.values()]) < LOBBY_MAX_PLAYERS
            ? 'player'
            : 'spectator',
        deckKey: null,
        deck: null,
        deckRequest: 0,
      });
    }
    this.sessions.set(client.sessionId, null);
    this.sessionUsers.set(client.sessionId, userId);
    if (userId === lobby.leaderId) this.clearAbandonTimer();
    client.send(GAME_RPS, this.rpsStatus(null));
    client.send(GAME_REMATCH, this.rematchStatus());
    client.send(GAME_SNAPSHOT, this.snapshotFor(client.sessionId));
    client.send(GAME_INACTIVITY, this.inactivityStatus());
    client.send(GAME_PILE_PEEK, this.pilePeekStatus());
    this.lobbyChanged();
  }

  override onDrop(client: Client) {
    // Kicked / dissolved: no way back; `onLeave` follows.
    if (this.closing.has(client.sessionId)) return;
    if (this.lobby && !this.lobby.started) {
      // A refused join (onJoin threw) also ends here: nothing to keep.
      if (!this.sessionUsers.has(client.sessionId)) return;
      this.dropped.add(client.sessionId);
      this.allowReconnection(client, GameRoom.lobbyReconnectSeconds);
      return;
    }
    const seat = this.sessions.get(client.sessionId);
    // Seats and spectators (ADR-081) may come back within the window; a refused join may not.
    if (seat === undefined) return;
    this.dropped.add(client.sessionId);
    this.allowReconnection(client, GameRoom.reconnectSeconds);
    this.broadcastInfo();
  }

  override onReconnect(client: Client) {
    this.dropped.delete(client.sessionId);
    const userId = this.sessionUsers.get(client.sessionId);
    // Banned while the connection was down (ADR-083).
    if (userId && this.bannedUsers.has(userId)) {
      this.closing.add(client.sessionId);
      client.leave(BANNED_CLOSE_CODE);
      return;
    }
    if (this.lobby && !this.lobby.started) {
      // Kicked while the connection was down.
      if (!userId || !this.lobby.members.has(userId)) {
        this.closing.add(client.sessionId);
        client.leave(GAME_LOBBY_KICKED_CODE);
        return;
      }
    }
    const seat = this.sessions.get(client.sessionId) ?? null;
    if (this.lobby && userId) client.send(GAME_LOBBY, this.lobbyStatus(userId));
    const pick = this.deckPickStatus();
    if (pick) client.send(GAME_DECK_PICK, pick);
    client.send(GAME_RPS, this.rpsStatus(seat));
    client.send(GAME_REMATCH, this.rematchStatus());
    client.send(GAME_SNAPSHOT, this.snapshotFor(client.sessionId));
    client.send(GAME_INACTIVITY, this.inactivityStatus());
    client.send(GAME_PILE_PEEK, this.pilePeekStatus());
    this.broadcastInfo();
  }

  /**
   * A consented leave, or a drop whose reconnection window ran out. When it was the seat's last
   * connection while the game runs, the seat forfeits (`left`, #105). In the lobby stage the
   * user's last connection frees their place; the leader's dissolves the lobby (ADR-078).
   */
  override onLeave(client: Client) {
    const seat = this.sessions.get(client.sessionId);
    const userId = this.sessionUsers.get(client.sessionId);
    // A lobby member who watched the started game (ADR-084): still a spectator for reports.
    if (
      seat === null &&
      userId &&
      this.seatMeta &&
      seatOfUser({ seats: this.seatMeta }, userId) === null
    )
      this.spectatorUsers.add(userId);
    this.sessions.delete(client.sessionId);
    this.sessionUsers.delete(client.sessionId);
    this.dropped.delete(client.sessionId);
    this.closing.delete(client.sessionId);
    if (this.lobby && !this.lobby.started) {
      if (userId) this.guard('lobby leave', () => this.lobbyLeft(userId));
      return;
    }
    if (seat !== null && seat !== undefined) {
      this.guard('leave', () => this.seatLeft(seat));
      // The seat's last connection is gone: no longer `inGame` (ADR-076).
      if (![...this.sessions.values()].includes(seat)) {
        setSeated(this.roomId, this.seatMeta![seat].userId, false);
      }
    }
    if (![...this.sessions.values()].some((seat) => seat !== null)) this.armAbandonTimer();
    if (![...this.sessions.values()].includes(null)) this.spectatorView = null;
    this.broadcastInfo();
  }

  override onDispose() {
    releaseRoom(this.roomId);
    removeLobby(this.roomId);
    removeGame(this.roomId);
    dropInvitesForGame(this.roomId);
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.clearAbandonTimer();
    this.stopInactivity();
  }

  /** The seat of a connection, null for a spectator, undefined when unknown (tests). */
  seatOf(sessionId: string): Seat | null | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * A report's transcript (human 2026-11-11, ADR-084), reached with `matchMaker.remoteRoomCall`
   * from `POST /api/reports`: the history at this moment as plain data. `game`: the players' chat
   * and the full, unredacted log, only for a seat's user; `spectatorChat`: the spectator chat
   * only, only for a user who is or was a spectator of this game. Never throws.
   */
  reportTranscript(reporterId: string, kind: TranscriptKind): RoomTranscript {
    const meta = this.seatMeta;
    if (!meta) return { ok: false, reason: 'not_member' };
    const seated = seatOfUser({ seats: meta }, reporterId) !== null;
    const watching = [...this.sessionUsers].some(
      ([sessionId, userId]) => userId === reporterId && this.sessions.get(sessionId) === null,
    );
    const base = {
      players: [meta[0].displayName, meta[1].displayName] as [string, string],
      format: lobbyFormatLabel(this.lobby?.format ?? this.queueFormat),
      capturedAt: GameRoom.now(),
    };
    if (kind === 'game') {
      if (!seated) return { ok: false, reason: 'not_member' };
      return {
        ok: true,
        data: { kind, ...base, log: [...this.logHistory], chat: [...this.chatHistory] },
      };
    }
    if (seated || !(watching || this.spectatorUsers.has(reporterId)))
      return { ok: false, reason: 'not_member' };
    return { ok: true, data: { kind, ...base, messages: [...this.spectatorChatHistory] } };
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

  /** The spectator alias of a card uid (ADR-081). */
  private readonly alias = (uid: string) => this.aliases.get(uid) ?? uid;

  /**
   * The snapshot as a spectator receives it (ADR-081): the redacted state (which becomes the base
   * of the next patch), the redacted log, the players' chat and the spectators' chat.
   */
  spectatorSnapshot(): GameSnapshot {
    const state = redactForSpectator(this.state0, this.ctx, this.alias);
    this.spectatorView = state;
    return {
      seq: this.seq,
      state,
      log: this.logHistory.map((item) => ({
        seq: item.seq,
        entry: redactLogEntry(item.entry, this.alias),
        ...(item.at === undefined ? {} : { at: item.at }),
      })),
      chat: [...this.chatHistory],
      spectatorChat: [...this.spectatorChatHistory],
    };
  }

  /** The snapshot for one connection: full for a seat, redacted for anyone else. */
  private snapshotFor(sessionId: string): GameSnapshot {
    const seat = this.sessions.get(sessionId);
    return seat === 0 || seat === 1 ? this.snapshot() : this.spectatorSnapshot();
  }

  /** Users without a seat, once each, in join order (ADR-081). */
  spectatorList(): GameSpectator[] {
    const ids = new Set<string>();
    for (const [sessionId, seat] of this.sessions) {
      const userId = this.sessionUsers.get(sessionId);
      if (seat === null && userId) ids.add(userId);
    }
    return [...ids].flatMap((id) => {
      const meta = this.userMeta.get(id);
      return meta ? [meta] : [];
    });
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

  /** The deck-pick stage (ADR-066), the same for everyone; null in a Standard game. */
  deckPickStatus(): DeckPickStatus | null {
    const p = this.pick;
    if (!p) return null;
    const m = STARTER_MATCHUPS[p.matchup]!;
    return {
      matchup: [m[0], m[1]],
      chosen: [p.chosen[0], p.chosen[1]],
      ready: [p.ready[0], p.ready[1]],
      reroll: [p.reroll[0], p.reroll[1]],
      rerolled: p.rerolled,
      resolved: p.resolved,
    };
  }

  /** Tests: the measured seat and since when (the later of turn start and its last action). */
  inactivityMeasure(): { seat: Seat; since: number } | null {
    const i = this.inactivity;
    return i ? { seat: i.seat, since: Math.max(i.turnStart, this.lastActivity[i.seat]) } : null;
  }

  /** The inactivity status (ADR-067), the same for everyone. */
  inactivityStatus(): InactivityStatus {
    const i = this.inactivity;
    return {
      inactiveSeat: i && i.notice ? i.seat : null,
      noticeAvailable: !!i && i.notice && i.deadline === null,
      deadline: i?.deadline ?? null,
      claims: [this.turnClaims[0], this.turnClaims[1]],
      serverNow: GameRoom.now(),
    };
  }

  /** "Look at top card" (ADR-085): which piles each seat looks at, the same for everyone. */
  pilePeekStatus(): PilePeekStatus {
    const flags = (seat: Seat) => ({
      deck: this.peeks[seat].deck !== null,
      eggDeck: this.peeks[seat].eggDeck !== null,
    });
    return { seats: [flags(0), flags(1)] };
  }

  /** The rematch votes (ADR-063), the same for everyone. */
  rematchStatus(): RematchStatus {
    return { votes: [this.rematchVotes[0], this.rematchVotes[1]] };
  }

  info(): GameRoomInfo {
    const spectatorList = this.spectatorList();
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
      spectators: spectatorList.length,
      spectatorList,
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
    if (!this.seatMeta) return;
    this.broadcast(GAME_INFO, this.info());
    this.publishGameListing();
  }

  /** The Spectate list entry (ADR-081): from the seating on, listed while a seat is connected. */
  private publishGameListing() {
    const meta = this.seatMeta;
    if (!meta) return;
    const lobby = this.lobby;
    const connected = [...this.sessions].some(([id, s]) => s !== null && !this.dropped.has(id));
    const player = (m: SeatMeta) => ({
      userId: m.userId,
      displayName: m.displayName,
      avatarId: m.avatarId,
      discordAvatarUrl: m.discordAvatarUrl,
    });
    publishGame({
      listing: {
        gameId: this.roomId,
        title: lobby?.title ?? null,
        format: lobby?.format ?? this.queueFormat,
        players: [player(meta[0]), player(meta[1])],
        spectators: this.spectatorList().length,
        hasPassword: lobby?.password != null,
      },
      listed: (!lobby || lobby.visibility === 'public') && connected,
      spectatorsAllowed: lobby?.spectatorsAllowed ?? true,
      admittedIds: lobby ? [...lobby.admitted] : [],
      createdAt: this.seatedAt,
    });
  }

  /** The lobby (ADR-078) as `viewerId` sees it (only their own deck key); null: no viewer. */
  lobbyStatus(viewerId: string | null): LobbyStatus {
    const lobby = this.lobby!;
    return {
      gameId: this.roomId,
      title: lobby.title,
      leaderId: lobby.leaderId,
      format: lobby.format,
      visibility: lobby.visibility,
      spectatorsAllowed: lobby.spectatorsAllowed,
      customCardsAllowed: lobby.customCardsAllowed,
      hasPassword: lobby.password !== null,
      participants: [...lobby.members.values()].map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        avatarId: m.avatarId,
        discordAvatarUrl: m.discordAvatarUrl,
        role: m.role,
        deck: m.deck
          ? {
              name: m.deck.name,
              allowedFormats: m.deck.allowedFormats,
              eligible: lobbyDeckEligible(lobby.format, m.deck, lobby.customCardsAllowed),
              hasCustomCards: m.deck.hasCustomCards,
            }
          : null,
        deckKey: m.userId === viewerId ? m.deckKey : null,
      })),
      started: lobby.started,
    };
  }

  /** Every connection gets its personalised lobby status; the room list its entry. */
  private lobbyChanged() {
    for (const client of this.clients) {
      const userId = this.sessionUsers.get(client.sessionId);
      if (userId) client.send(GAME_LOBBY, this.lobbyStatus(userId));
    }
    this.publishLobby();
  }

  /** The room list entry (ADR-078); gone once started or dissolved. */
  private publishLobby() {
    const lobby = this.lobby;
    if (!lobby || lobby.started || lobby.closed) {
      removeLobby(this.roomId);
      return;
    }
    const members = [...lobby.members.values()];
    const leader = lobby.members.get(lobby.leaderId);
    const players = lobbyPlayerCount(members);
    publishLobby({
      listing: {
        gameId: this.roomId,
        title: lobby.title,
        leaderName: leader?.displayName ?? lobby.leaderName,
        format: lobby.format,
        players,
        spectators: members.length - players,
        hasPassword: lobby.password !== null,
        spectatorsAllowed: lobby.spectatorsAllowed,
        customCardsAllowed: lobby.customCardsAllowed,
      },
      visibility: lobby.visibility,
      started: lobby.started,
      leaderPresent: leader !== undefined,
      participantIds: members.map((m) => m.userId),
      createdAt: lobby.createdAt,
      leaderId: lobby.leaderId,
    });
  }

  /**
   * A member's lobby request (ADR-078). Dropped: non-members, after the start, malformed or
   * unauthorised requests (the room settings, kick and start are the leader's). The settings
   * (human 2026-11-11) follow the create rules of `POST /api/lobbies`; a change never removes
   * anyone: members and earlier members stay admitted (private room, new password), spectators
   * stay when spectators are switched off.
   */
  private lobbyRequest(client: Client, payload: unknown) {
    const lobby = this.lobby;
    if (!lobby || lobby.started || lobby.closed) return;
    const userId = this.sessionUsers.get(client.sessionId);
    const member = userId ? lobby.members.get(userId) : undefined;
    if (!member || typeof payload !== 'object' || payload === null) return;
    const request = payload as Record<string, unknown>;
    const leader = member.userId === lobby.leaderId;
    switch (request.kind) {
      case 'title': {
        const title = normalizeLobbyTitle(request.title);
        if (!leader || title === null || title === lobby.title) return;
        lobby.title = title;
        break;
      }
      case 'format':
        if (!leader || !isLobbyFormat(request.format) || request.format === lobby.format) return;
        lobby.format = request.format;
        this.format = lobbyPlayMode(request.format);
        break;
      case 'visibility':
        if (!leader || !isLobbyVisibility(request.visibility)) return;
        if (request.visibility === lobby.visibility) return;
        lobby.visibility = request.visibility;
        break;
      case 'spectators':
        if (!leader || typeof request.spectatorsAllowed !== 'boolean') return;
        if (request.spectatorsAllowed === lobby.spectatorsAllowed) return;
        lobby.spectatorsAllowed = request.spectatorsAllowed;
        break;
      case 'customCards':
        // ADR-091. Off: a chosen custom deck stays chosen but blocks the start (`lobbyStartBlocker`).
        if (!leader || typeof request.customCardsAllowed !== 'boolean') return;
        if (request.customCardsAllowed === lobby.customCardsAllowed) return;
        lobby.customCardsAllowed = request.customCardsAllowed;
        break;
      case 'password': {
        // `null` / `''` removes; a missing field is malformed, not a removal.
        if (!leader || !('password' in request)) return;
        const password = normalizeLobbyPassword(request.password);
        if (password === undefined || password === lobby.password) return;
        lobby.password = password;
        break;
      }
      case 'role':
        if (request.role === 'spectator' && member.role === 'player') {
          if (!lobby.spectatorsAllowed) return; // human 2026-11-09
          member.role = 'spectator';
        } else if (
          request.role === 'player' &&
          member.role === 'spectator' &&
          lobbyPlayerCount([...lobby.members.values()]) < LOBBY_MAX_PLAYERS
        )
          member.role = 'player';
        else return;
        break;
      case 'deck': {
        const key = request.deckKey;
        if (typeof key !== 'string' || key.length === 0 || key.length > 128) return;
        this.loadLobbyDeck(member, key);
        return;
      }
      case 'kick': {
        const target = request.userId;
        if (!leader || typeof target !== 'string' || target === lobby.leaderId) return;
        if (!lobby.members.has(target)) return;
        this.kick(target);
        return;
      }
      case 'start':
        if (!leader || lobbyStartBlocker(this.lobbyStatus(null)) !== null) return;
        this.startLobbyGame();
        return;
      default:
        return;
    }
    this.lobbyChanged();
  }

  /** Loads a member's deck like the Quick Play queue (own decks from the DB, starters). */
  private loadLobbyDeck(member: LobbyMember, deckKey: string) {
    const request = ++member.deckRequest;
    const current = () =>
      !!this.lobby &&
      !this.lobby.started &&
      !this.lobby.closed &&
      this.lobby.members.get(member.userId) === member &&
      member.deckRequest === request;
    loadQuickPlayDeck(member.userId, deckKey).then(
      (deck) =>
        this.guard('lobby deck', () => {
          if (!deck || !current()) return;
          // ADR-091: a deck with custom cards only where the room allows them (the client's
          // picker already blocks it; this is the server's word).
          if (deck.hasCustomCards && !this.lobby!.customCardsAllowed) return;
          member.deck = deck;
          member.deckKey = deckKey;
          this.lobbyChanged();
        }),
      (error: unknown) => console.error(`[game ${this.roomId}] loading a lobby deck failed`, error),
    );
  }

  /** The leader removes `userId`: their connections close, they may not come back. */
  private kick(userId: string) {
    const lobby = this.lobby!;
    lobby.kicked.add(userId);
    lobby.admitted.delete(userId);
    lobby.members.delete(userId);
    consumeInvites(this.roomId, userId);
    for (const client of this.clients) {
      if (this.sessionUsers.get(client.sessionId) !== userId) continue;
      this.closing.add(client.sessionId);
      client.leave(GAME_LOBBY_KICKED_CODE);
    }
    this.lobbyChanged();
  }

  /**
   * Live ban (ADR-083, via `kickBannedUser`). Lobby stage: the user leaves the lobby like a kick
   * (the leader's ban dissolves it). Seated: while the game has no result, a room-made log line
   * (`banned`) tells everyone, and a running game ends with `forfeit` (`left`) for that seat (the
   * opponent wins); before the game runs the seat just goes. Every connection of the user closes
   * with `BANNED_CLOSE_CODE` (no reconnection); spectators are simply removed.
   */
  kickBanned(userId: string) {
    this.guard('ban', () => {
      this.bannedUsers.add(userId);
      const lobby = this.lobby;
      if (lobby && !lobby.started) {
        lobby.admitted.delete(userId);
        lobby.members.delete(userId);
        consumeInvites(this.roomId, userId);
        if (userId === lobby.leaderId && !lobby.closed) {
          this.dissolve();
          return;
        }
        this.closeBanned(userId);
        this.lobbyChanged();
        return;
      }
      const seat = this.seatMeta?.findIndex((meta) => meta.userId === userId) ?? -1;
      if ((seat === 0 || seat === 1) && this.state0.result === null) {
        const line: RoomLogItem = {
          seq: this.seq,
          entry: { kind: 'banned', seat },
          at: GameRoom.now(),
        };
        this.recordLog(line);
        this.broadcast(GAME_LOG, line);
        if (this.running()) this.commit({ type: 'forfeit', seat, reason: 'left' });
      }
      this.closeBanned(userId);
    });
  }

  /** Closes every connection of a banned user; `closing` keeps `onDrop` from waiting for them. */
  private closeBanned(userId: string) {
    for (const client of this.clients) {
      if (this.sessionUsers.get(client.sessionId) !== userId) continue;
      this.closing.add(client.sessionId);
      client.leave(BANNED_CLOSE_CODE);
    }
  }

  /** The user's last connection left the lobby: the leader dissolves it, anyone else leaves it. */
  private lobbyLeft(userId: string) {
    const lobby = this.lobby!;
    if (lobby.closed) return;
    if ([...this.sessionUsers.values()].includes(userId)) return; // another tab is still in
    if (userId === lobby.leaderId) {
      this.dissolve();
      return;
    }
    if (lobby.members.delete(userId)) this.lobbyChanged();
  }

  /** The leader left (ADR-078): everyone is closed with `GAME_LOBBY_CLOSED_CODE`, the room goes. */
  private dissolve() {
    const lobby = this.lobby!;
    lobby.closed = true;
    removeLobby(this.roomId);
    dropInvitesForGame(this.roomId);
    for (const client of this.clients) this.closing.add(client.sessionId);
    this.disconnect(GAME_LOBBY_CLOSED_CODE).catch((error: unknown) =>
      console.error(`[game ${this.roomId}] dissolving the lobby failed`, error),
    );
  }

  /**
   * The leader's Start (ADR-078): the two players become the seats exactly like a Quick Play
   * match; from here on the room is a normal game room.
   */
  private startLobbyGame() {
    const lobby = this.lobby!;
    const [a, b] = [...lobby.members.values()].filter((m) => m.role === 'player');
    if (!a || !b) return;
    const player = (m: LobbyMember): GameSetupPlayer => ({
      userId: m.userId,
      displayName: m.displayName,
      avatarId: m.avatarId,
      discordAvatarUrl: m.discordAvatarUrl,
      deck: lobby.format === 'starter' ? null : m.deck,
    });
    // Every deck format plays like Standard (own decks); the start check was the room format's.
    this.seatPlayers(lobbyPlayMode(lobby.format), [player(a), player(b)]);
    lobby.started = true;
    removeLobby(this.roomId);
    dropInvitesForGame(this.roomId);
    this.publishGameListing();
    for (const [sessionId, userId] of this.sessionUsers) {
      const seat = seatOfUser({ seats: this.seatMeta! }, userId);
      this.sessions.set(sessionId, seat);
      if (seat !== null) setSeated(this.roomId, userId, true);
    }
    for (const client of this.clients) {
      const userId = this.sessionUsers.get(client.sessionId);
      if (userId) client.send(GAME_LOBBY, this.lobbyStatus(userId));
    }
    const pick = this.deckPickStatus();
    if (pick) this.broadcast(GAME_DECK_PICK, pick);
    this.broadcastRps();
    this.broadcastInfo();
  }

  private broadcastRps() {
    for (const client of this.clients) {
      client.send(GAME_RPS, this.rpsStatus(this.sessions.get(client.sessionId) ?? null));
    }
  }

  /**
   * A seat's deck-pick message (ADR-066). Dropped: spectators, a Standard game, after the
   * resolution, a deck outside the current matchup, any change after the seat's "ready", "ready"
   * without a choice, a reroll vote after the stage's one reroll.
   */
  private deckPick(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    const p = this.pick;
    if (seat === null || seat === undefined || !p || p.resolved) return;
    if (typeof payload !== 'object' || payload === null) return;
    const { kind, deckId } = payload as { kind?: unknown; deckId?: unknown };
    const matchup = STARTER_MATCHUPS[p.matchup]!;
    if (kind === 'choose') {
      if (p.ready[seat] || !isKnownStarterDeckId(deckId) || !matchup.includes(deckId)) return;
      if (p.chosen[seat] === deckId) return;
      p.chosen[seat] = deckId;
    } else if (kind === 'ready') {
      if (p.ready[seat] || p.chosen[seat] === null) return;
      p.ready[seat] = true;
      const [c0, c1] = p.chosen;
      if (p.ready[0] && p.ready[1] && c0 && c1) {
        this.resolveDeckPick(resolveDeckPick(matchup, [c0, c1], randomSeat()));
        return;
      }
    } else if (kind === 'reroll') {
      if (p.rerolled) return;
      p.reroll[seat] = !p.reroll[seat];
      if (p.reroll[0] && p.reroll[1]) {
        p.matchup = nextMatchup(p.matchup, randomIndex(STARTER_MATCHUPS.length - 1));
        p.chosen = [null, null];
        p.ready = [false, false];
        p.reroll = [false, false];
        p.rerolled = true;
      }
    } else {
      return;
    }
    this.broadcast(GAME_DECK_PICK, this.deckPickStatus());
  }

  /** Both seats ready: the starter decks (with their sleeves) become the seats' decks. */
  private resolveDeckPick(resolution: DeckPickResolution) {
    const p = this.pick!;
    const meta = this.seatMeta!;
    const decks = resolution.decks.map((id) => STARTER_DECKS.find((d) => d.id === id)!);
    p.resolved = resolution;
    p.reroll = [false, false];
    this.decks = [
      { main: expandDeck(decks[0]!.main), egg: expandDeck(decks[0]!.egg) },
      { main: expandDeck(decks[1]!.main), egg: expandDeck(decks[1]!.egg) },
    ];
    for (const seat of [0, 1] as const) {
      const deck = decks[seat]!;
      meta[seat] = {
        ...meta[seat],
        deckName: deck.name,
        mainSleeveId: deck.mainSleeveId,
        eggSleeveId: deck.eggSleeveId,
      };
    }
    this.broadcastInfo();
    this.broadcast(GAME_DECK_PICK, this.deckPickStatus());
  }

  private rps(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined || this.startingPlayer !== null) return;
    // Starter: no rock-paper-scissors before both decks are settled (ADR-066).
    if (!this.decks) return;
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
    // The next game's start time comes with its boot stage GAME_IN_PROGRESS (#105).
    this.startedAt = null;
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
    // Any applied game action of the seat is activity (ADR-067); a rejected one is not.
    if (this.commit(action)) this.syncInactivity(seat);
  }

  /**
   * A seat opens or closes the look at its own deck / egg deck top card (ADR-085). Opening needs
   * the running game and the pile's current top card as `uid`; spectators and stale or malformed
   * requests are dropped. Only a change is broadcast.
   */
  private pilePeek(client: Client, payload: unknown) {
    const seat = this.sessions.get(client.sessionId);
    if (seat === null || seat === undefined) return; // spectators are read-only
    if (!isPilePeekRequest(payload)) return;
    const { pile, open } = payload;
    let next: string | null = null;
    if (open) {
      if (!this.running()) return;
      const top = this.state0.players[seat][pile][0];
      if (!top || top.uid !== payload.uid) return;
      next = top.uid;
    }
    if (this.peeks[seat][pile] === next) return;
    this.peeks[seat][pile] = next;
    this.broadcast(GAME_PILE_PEEK, this.pilePeekStatus());
  }

  /** Closes the looks a committed change (or the seat leaving) ended; broadcasts once. */
  private closePeeks(ended: readonly { seat: Seat; pile: PeekPile }[]) {
    if (ended.length === 0) return;
    for (const { seat, pile } of ended) this.peeks[seat][pile] = null;
    this.broadcast(GAME_PILE_PEEK, this.pilePeekStatus());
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
    // (human 2026-11-05). The security stack was dealt in the start burst (divergence #124).
    if (wanted !== true) {
      const line: RoomLogItem = {
        seq: this.seq,
        entry: { kind: 'mulligan', taken: false, seat },
        at: GameRoom.now(),
      };
      this.recordLog(line);
      this.broadcast(GAME_LOG, line);
    }
    // The decided flags first: the deciding client switches its dialog to "waiting" before its
    // mulligan arrives; after the second decision both flags close the dialogs (ADR-060).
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

  /**
   * The spectators' chat (ADR-081): only from a spectator of a game that has seats; stamped and
   * sent to the spectator connections only (never to a player).
   */
  private spectatorChat(client: Client, payload: unknown) {
    if (!this.seatMeta || this.sessions.get(client.sessionId) !== null) return;
    const userId = this.sessionUsers.get(client.sessionId);
    const meta = userId ? this.userMeta.get(userId) : undefined;
    if (!meta) return;
    const raw =
      typeof payload === 'object' && payload !== null
        ? (payload as { text?: unknown }).text
        : undefined;
    const text = normalizeChatText(raw);
    if (text === null) return;
    const message: SpectatorChatMessage = {
      id: randomUUID(),
      userId: meta.userId,
      displayName: meta.displayName,
      text,
      at: Date.now(),
    };
    pushCapped(this.spectatorChatHistory, message, GAME_CHAT_HISTORY);
    this.spectatorUsers.add(meta.userId);
    for (const c of this.clients) {
      if (this.sessions.get(c.sessionId) === null) c.send(GAME_SPECTATOR_CHAT, message);
    }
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
    // The room's clock stamps the action and its log line (ADR-084); the reducer never reads it.
    const sequenced: ServerAction = { ...action, seq: this.seq, at: GameRoom.now() };
    const entry = this.recordAction(prev, sequenced, next);
    this.sendCommitted(action, sequenced, prev, next, entry);
    // After the action, so every client has applied it when its look disappears.
    this.closePeeks(endedPeeks(this.peeks, prev, next));
    if (prev.bootStage !== 3 && next.bootStage === 3) this.startedAt = GameRoom.now();
    if (action.type === 'resetGame') {
      this.startedAt = null;
      this.turnClaims = [0, 0];
    }
    if (prev.result === null && next.result !== null) this.countResult(next.result);
    this.afterCommit(action, prev, next);
    this.syncInactivity(null);
    return true;
  }

  /**
   * Counts the result for the two seats' users in the room's format (ADR-064), unless it is an
   * early exit (`resultCounts`, #105). Fire-and-forget: never awaited, never throws into the
   * room; a failure is only logged.
   */
  private countResult(result: GameResult) {
    const meta = this.seatMeta;
    if (!meta) return;
    if (!resultCounts(result.reason, this.startedAt, GameRoom.now())) return;
    const winner = result.winner;
    const winnerId = meta[winner].userId;
    const loserId = meta[winner === 0 ? 1 : 0].userId;
    try {
      recordResult({ winnerUserId: winnerId, loserUserId: loserId, format: this.format }).catch(
        (error: unknown) => console.error('[game] counting the result failed', error),
      );
    } catch (error) {
      console.error('[game] counting the result failed', error);
    }
  }

  /** The log line of a committed action, as every client derives it from the same stream. */
  private recordAction(prev: GameState, action: ServerAction, next: GameState) {
    let entry: ReturnType<typeof describeAction>;
    try {
      entry = describeAction(prev, action, next, this.ctx);
    } catch (error) {
      console.debug(`[game ${this.roomId}] describeAction threw on`, action.type, error);
      return null;
    }
    if (entry) this.recordLog({ seq: action.seq, entry, at: action.at ?? GameRoom.now() });
    return entry;
  }

  /**
   * Sends a committed action: the `ServerAction` to every seated connection, the redacted
   * `SpectatorUpdate` to every other one (ADR-081). The aliases of shuffled zones are renewed
   * first, so the patch already carries the new ones.
   */
  private sendCommitted(
    action: Action,
    sequenced: ServerAction,
    prev: GameState,
    next: GameState,
    entry: ReturnType<typeof describeAction>,
  ) {
    for (const uid of spectatorAliasRotation(action, next)) this.aliases.set(uid, randomUUID());
    const watchers: Client[] = [];
    for (const client of this.clients) {
      const seat = this.sessions.get(client.sessionId);
      if (seat === 0 || seat === 1) client.send(GAME_ACTION, sequenced);
      else watchers.push(client);
    }
    if (watchers.length === 0) {
      this.spectatorView = null;
      return;
    }
    const before = this.spectatorView ?? redactForSpectator(prev, this.ctx, this.alias);
    const after = redactForSpectator(next, this.ctx, this.alias);
    this.spectatorView = after;
    const update: SpectatorUpdate = {
      seq: sequenced.seq,
      action: redactSpectatorAction(action, this.alias),
      patch: spectatorPatch(before, after),
      entry: entry ? redactLogEntry(entry, this.alias) : null,
      ...(sequenced.at === undefined ? {} : { at: sequenced.at }),
    };
    for (const client of watchers) client.send(GAME_SPECTATE, update);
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

  /** The game runs: boot stage GAME_IN_PROGRESS, no result. */
  private running(): boolean {
    return this.state0.bootStage === 3 && this.state0.result === null;
  }

  /** A seated session left for good: the seat forfeits when it has no connection left (#105). */
  private seatLeft(seat: Seat) {
    if ([...this.sessions.values()].includes(seat)) return; // another tab still holds the seat
    this.closePeeks(
      (['deck', 'eggDeck'] as const)
        .filter((pile) => this.peeks[seat][pile] !== null)
        .map((pile) => ({ seat, pile })),
    );
    if (!this.running()) return;
    this.commit({ type: 'forfeit', seat, reason: 'left' });
  }

  /**
   * Keeps the inactivity measurement in step with the state (ADR-067), after every commit and
   * every applied client action (`actor`: its seat). Stops it once the game does not run; a turn
   * change or an action of the measured seat restarts it (notice and countdown cleared).
   */
  private syncInactivity(actor: Seat | null) {
    if (!this.running() || this.startedAt === null) {
      if (this.inactivity) {
        this.stopInactivity();
        this.broadcast(GAME_INACTIVITY, this.inactivityStatus());
      }
      return;
    }
    const turn = this.state0.turn;
    const i = this.inactivity;
    if (i && i.seat === turn && actor !== turn) return;
    const shown = !!i && (i.notice || i.deadline !== null);
    const now = GameRoom.now();
    this.stopInactivity();
    // A new turn starts the measurement; an action of the turn seat restarts it from now.
    this.inactivity = {
      seat: turn,
      turnStart: i && i.seat === turn ? i.turnStart : now,
      notice: false,
      deadline: null,
      timer: null,
    };
    this.lastActivity[turn] = actor === turn ? now : this.lastActivity[turn];
    this.armNotice();
    if (shown) this.broadcast(GAME_INACTIVITY, this.inactivityStatus());
  }

  /** The notice timer: from the later of the turn start and the seat's last action. */
  private armNotice() {
    const i = this.inactivity;
    if (!i) return;
    const since = Math.max(i.turnStart, this.lastActivity[i.seat]);
    const wait = Math.max(0, since + GameRoom.inactivityNoticeMs - GameRoom.now());
    i.timer = this.clock.setTimeout(() => {
      this.guard('inactivity notice', () => {
        if (this.inactivity !== i) return;
        i.timer = null;
        i.notice = true;
        this.broadcast(GAME_INACTIVITY, this.inactivityStatus());
      });
    }, wait);
  }

  /** The opponent of the inactive seat starts the countdown (once per episode). */
  private startCountdown(client: Client) {
    const seat = this.sessions.get(client.sessionId);
    const i = this.inactivity;
    if (seat === null || seat === undefined || !i || !i.notice || i.deadline !== null) return;
    if (seat === i.seat || !this.running()) return;
    i.timer?.clear();
    i.deadline = GameRoom.now() + GameRoom.inactivityCountdownMs;
    i.timer = this.clock.setTimeout(() => {
      this.guard('inactivity timeout', () => {
        if (this.inactivity !== i) return;
        i.timer = null;
        // The opponent takes over the turn; once the seat's turn was claimed
        // `inactivityClaimsBeforeLoss` times in this game, the expiry is its loss (human
        // 2026-12-31). Either commit's sync ends this measurement (a new turn seat, or the result)
        // and broadcasts the reset with the new count.
        if (this.turnClaims[i.seat] >= GameRoom.inactivityClaimsBeforeLoss) {
          this.commit({ type: 'forfeit', seat: i.seat, reason: 'timeout' });
          return;
        }
        this.turnClaims[i.seat] += 1;
        // (never rejected here: the game runs and `i.seat` is the turn seat; if it were, the
        // count is taken back and the measurement starts anew)
        if (!this.commit({ type: 'claimTurn', seat: i.seat })) {
          this.turnClaims[i.seat] -= 1;
          this.inactivity = null;
          this.syncInactivity(null);
          this.broadcast(GAME_INACTIVITY, this.inactivityStatus());
        }
      });
    }, GameRoom.inactivityCountdownMs);
    this.broadcast(GAME_INACTIVITY, this.inactivityStatus());
  }

  private stopInactivity() {
    this.inactivity?.timer?.clear();
    this.inactivity = null;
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
