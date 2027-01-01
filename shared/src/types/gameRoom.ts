/**
 * Online game room protocol (ADR-060). The room is a deterministic action relay: clients send
 * `ClientAction`s, the room checks seat authority, resolves randomness, sequences, applies the
 * shared reducer and broadcasts the `ServerAction`. Room metadata (seats, names, connection
 * status) travels as plain messages, like presence (ADR-019), never inside `GameState`.
 */
import type { StarterDeckId } from '../data/starterDecks';
import type { LogEntry } from '../log/describeAction';
import type { SpectatorPatch } from '../spectate/index';
import type { Action } from './actions';
import type { ChatMessage } from './chat';
import type { Seat, Snapshot } from './state';

/** Colyseus room name of a two-seat game room (`backend/src/rooms/GameRoom.ts`). */
export const GAME_ROOM = 'game';

/** Client → room: a `ClientAction`. Room → clients: the sequenced `ServerAction`. */
export const GAME_ACTION = 'action';

/**
 * Room → client: a `GameSnapshot` (join, reconnect, request): the `Snapshot` plus the room's log
 * and chat history. Client → room: a request, no payload.
 */
export const GAME_SNAPSHOT = 'snapshot';

/** Client → room: the seat's mulligan decision (`MulliganRequest`) during boot stage MULLIGAN. */
export const GAME_MULLIGAN = 'mulligan';

/**
 * Rock-paper-scissors for the starting player (ADR-061), both directions. Client → room: the
 * seat's `RpsPick` (once per round, no take-back). Room → client: `RpsStatus`, personalised per
 * connection (only a seat's own connections see its pick before the reveal), on join / reconnect
 * and on every change.
 */
export const GAME_RPS = 'rps';

/**
 * Rematch votes (human 2026-11-07, ADR-063), both directions. Client → room: the seat's
 * `RematchVote` (a toggle: `vote` false takes it back; spectators are ignored). Room → clients:
 * `RematchStatus`, on join / reconnect and on every change. Once both seats voted the room
 * resets the game (after a result: the loser starts, no rock-paper-scissors; otherwise
 * rock-paper-scissors again) and clears the votes.
 */
export const GAME_REMATCH = 'rematch';

/**
 * Deck-pick stage of a Starter Quick Play game (human 2026-11-07, ADR-066), both directions;
 * before rock-paper-scissors. Client → room: a seat's `DeckPickRequest`. Room → client:
 * `DeckPickStatus`, on join / reconnect and on every change (the same for everyone: the
 * opponent's current choice is visible live). Standard games never send it.
 */
export const GAME_DECK_PICK = 'deckPick';

/**
 * Inactivity timer (human 2026-11-07, ADR-067), both directions. Room → clients:
 * `InactivityStatus` (the same for everyone), on join / reconnect / snapshot request and on every
 * change. Client → room: no payload — the opponent of the inactive seat starts the countdown
 * (only while `noticeAvailable`; anyone else is ignored). When it expires the opponent takes over
 * the turn; the third time in a game the inactive seat loses (human 2026-12-31).
 */
export const GAME_INACTIVITY = 'inactivity';

/** Without a game action of the seat whose turn it is for this long, its opponent is told (ms). */
export const INACTIVITY_NOTICE_MS = 120_000;

/**
 * The countdown the opponent can start (ms). At zero the opponent takes over the turn
 * (`claimTurn`); once a seat's turn was claimed `INACTIVITY_CLAIMS_BEFORE_LOSS` times in a game,
 * its next expired countdown loses the game (`timeout`; human 2026-12-31, ADR-067 revision).
 */
export const INACTIVITY_COUNTDOWN_MS = 60_000;

/** A seat's turn can be claimed this often per game; the next expired countdown is its loss. */
export const INACTIVITY_CLAIMS_BEFORE_LOSS = 2;

/** Payload of the room's `GAME_INACTIVITY`. Times are the room's clock (epoch ms). */
export interface InactivityStatus {
  /** The turn seat that was inactive for `INACTIVITY_NOTICE_MS`; null: nobody (or reset). */
  inactiveSeat: Seat | null;
  /** The opponent may start the countdown now (notice shown, no countdown yet). */
  noticeAvailable: boolean;
  /** When the running countdown ends; null: none running. */
  deadline: number | null;
  /**
   * How often each seat's turn was claimed in this game (index = seat; a rematch resets it). At
   * `INACTIVITY_CLAIMS_BEFORE_LOSS` the seat's next expired countdown ends the game.
   */
  claims: [number, number];
  /** The room's clock when this status was sent (clients derive their offset from it). */
  serverNow: number;
}

/** Room → clients: `GameRoomInfo`, on join / reconnect, whenever a seat's connection changes and
 * when a seat takes its mulligan decision. */
export const GAME_INFO = 'info';

/**
 * Room → clients: one room-made `RoomLogItem` (a line no action describes, e.g. a seat's
 * "mulligan: no"), live; it is in the snapshot history as well.
 */
export const GAME_LOG = 'log';

/** How long a dropped seat may reconnect, and how long a room waits for an absent seat (s). */
export const GAME_RECONNECT_SECONDS = 120;

/**
 * Log lines the room keeps for snapshots (the newest; older ones drop off). 3000 since every
 * visible action is logged (human 2026-11-11, ADR-084; was 1000).
 */
export const GAME_LOG_HISTORY = 3000;

/** Chat messages the room keeps for snapshots (the newest; older ones drop off). */
export const GAME_CHAT_HISTORY = 200;

/**
 * One game-log line as the room recorded it: the shared `describeAction` entry of a sequenced
 * action (identical on every client, which derive the same entry live), or a room-made line such
 * as a seat's "mulligan: no" (sends no action). `seq`: the action's, or the room's current seq
 * for a room-made line.
 */
export interface RoomLogItem {
  seq: number;
  entry: LogEntry;
  /**
   * When the room appended the line (room clock, epoch ms; human 2026-11-11, ADR-084). Room
   * metadata, never game state; the log view shows it as HH:MM. Optional on the wire only for an
   * older room.
   */
  at?: number;
}

/**
 * Payload of the room's `GAME_SNAPSHOT`: the game state (`Snapshot`, unchanged) plus the history
 * for this connection, so a reload or late join shows the full log and chat. A client replaces
 * its log and chat with it (no duplicates); live actions / messages after `seq` append.
 */
export interface GameSnapshot extends Snapshot {
  log: RoomLogItem[];
  chat: ChatMessage[];
  /**
   * Spectators only (ADR-081): the spectators' chat history. Players never receive it (nor this
   * field).
   */
  spectatorChat?: SpectatorChatMessage[];
}

/**
 * Room → spectators only (human 2026-11-09, ADR-081): one committed action as a spectator may
 * see it, instead of the `GAME_ACTION` the players get. Spectators' snapshots are redacted the
 * same way (`redactForSpectator`); a gap in `seq` asks for a snapshot.
 */
export const GAME_SPECTATE = 'spectate';

export interface SpectatorUpdate {
  seq: number;
  /** `redactSpectatorAction`: sounds, animations and the end screen key on it; never reduced. */
  action: Action;
  /** The zones and gauges that changed in the redacted state (`applySpectatorPatch`). */
  patch: SpectatorPatch;
  /** The action's log line, hidden cards redacted (`redactLogEntry`); null: none. */
  entry: LogEntry | null;
  /** When the room committed the action (epoch ms, ADR-084): the log line's time. */
  at?: number;
}

/**
 * The spectators' chat (human 2026-11-09, ADR-081), both directions: client → room `{ text }`
 * (spectators only; players are ignored), room → spectators only a `SpectatorChatMessage`. Never
 * sent to a player connection. Spectators read the players' chat (`CHAT_MESSAGE`) but cannot write
 * there.
 */
export const GAME_SPECTATOR_CHAT = 'spectatorChat';

export interface SpectatorChatMessage {
  id: string;
  userId: string;
  displayName: string;
  text: string;
  /** Server time, ms since the epoch. */
  at: number;
}

/** Upper bound of connections per game room (two seats plus spectators). */
export const GAME_MAX_CLIENTS = 64;

export interface MulliganRequest {
  wanted: boolean;
}

/** One seat as every client sees it. */
export interface GameSeatInfo {
  /** Internal user id (`MeUser.id`); identifies who plays this seat. */
  userId: string;
  displayName: string;
  avatarId: string;
  /**
   * The seat user's Discord avatar URL when they turned the option on (ADR-065), as stored when
   * the seat was created; null: the sprite `avatarId` shows.
   */
  discordAvatarUrl: string | null;
  deckName: string;
  /** Sleeves of the seat's server-loaded deck (main deck / egg deck); every client shows them. */
  mainSleeveId: string;
  eggSleeveId: string;
  /** The seat took its mulligan decision (boot stage MULLIGAN); the game starts once both did. */
  mulliganDecided: boolean;
  /** At least one live connection of this user is in the room. */
  connected: boolean;
}

/** Payload of `GAME_INFO`. Seat index = `Seat`. */
export interface GameRoomInfo {
  gameId: string;
  format: 'standard' | 'starter';
  seats: [GameSeatInfo, GameSeatInfo];
  /** Users without a seat that are in the room (several tabs count once). */
  spectators: number;
  /** Those users, in join order (the header's ghost list, ADR-081). */
  spectatorList: GameSpectator[];
}

/** A spectator as everyone in the room sees them. */
export interface GameSpectator {
  userId: string;
  displayName: string;
  avatarId: string;
  discordAvatarUrl: string | null;
}

/** The seat `userId` plays in `info`, or null for a spectator. */
export function seatOfUser(
  info: { seats: readonly [{ userId: string }, { userId: string }] },
  userId: string,
): Seat | null {
  if (info.seats[0].userId === userId) return 0;
  if (info.seats[1].userId === userId) return 1;
  return null;
}

/** The three moves; `stone` is the old app's name for rock. */
export type RpsChoice = 'scissors' | 'stone' | 'paper';

export const RPS_CHOICES: readonly RpsChoice[] = ['scissors', 'stone', 'paper'];

export const isRpsChoice = (value: unknown): value is RpsChoice =>
  value === 'scissors' || value === 'stone' || value === 'paper';

/** Payload of a client's `GAME_RPS`: its move for round `round` (stale rounds are dropped). */
export interface RpsPick {
  round: number;
  choice: RpsChoice;
}

/** Both moves of a finished round. `winner` null = a tie: a new round follows at once. */
export interface RpsReveal {
  round: number;
  /** Index = `Seat`. */
  picks: [RpsChoice, RpsChoice];
  winner: Seat | null;
}

/** Payload of the room's `GAME_RPS`. */
export interface RpsStatus {
  /** The open round (1-based); after the decision, the deciding round. */
  round: number;
  /** Which seats locked a move in `round` (the moves stay hidden until both did). */
  locked: [boolean, boolean];
  /** The receiver's own move in `round`; null before it picked and for spectators. */
  own: RpsChoice | null;
  /** The latest finished round (a tie, or the deciding round). */
  last: RpsReveal | null;
  /** The winner of the deciding round; the start burst follows. Null while undecided. */
  startingPlayer: Seat | null;
}

/** Payload of a client's `GAME_REMATCH`. */
export interface RematchVote {
  vote: boolean;
}

/** Payload of the room's `GAME_REMATCH`. Index = `Seat`. */
export interface RematchStatus {
  votes: [boolean, boolean];
}

/**
 * Payload of a client's `GAME_DECK_PICK`: log in one of the matchup's decks (switching is free
 * until ready), lock the choice, or toggle the reroll vote (once per stage, until both are ready).
 */
export type DeckPickRequest =
  { kind: 'choose'; deckId: StarterDeckId } | { kind: 'ready' } | { kind: 'reroll' };

/** The decks each seat plays once the stage is resolved. Index = `Seat`. */
export interface DeckPickResolution {
  decks: [StarterDeckId, StarterDeckId];
  /** Both seats chose the same deck: the room assigned the two decks at random. */
  forced: boolean;
}

/** Payload of the room's `GAME_DECK_PICK`. Index = `Seat`. */
export interface DeckPickStatus {
  /** The two decks on offer, in display order (left, right); the same for every client. */
  matchup: readonly [StarterDeckId, StarterDeckId];
  /** Each seat's current choice (visible to everyone), null before it chose. */
  chosen: [StarterDeckId | null, StarterDeckId | null];
  /** Seats that locked their choice. */
  ready: [boolean, boolean];
  /** Reroll votes of the current matchup. */
  reroll: [boolean, boolean];
  /** The one reroll of this stage happened; no further votes are accepted. */
  rerolled: boolean;
  /** Set once both seats are ready; the room then runs rock-paper-scissors. */
  resolved: DeckPickResolution | null;
}
