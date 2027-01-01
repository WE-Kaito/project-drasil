/**
 * Custom rooms (human 2026-11-08, ADR-078). A custom room is a game room (`GAME_ROOM`) created by
 * `POST /api/lobbies` with a pre-boot lobby stage: the leader edits every room setting, up to two
 * players pick their decks, spectators wait; the leader's Start turns the room into the exact
 * Quick Play flow (Starter: deck pick, then rock-paper-scissors, mulligan, …). The lobby stage is
 * room metadata (plain messages, ADR-019), never part of `GameState`.
 */
import {
  DECK_FORMATS,
  DECK_FORMAT_DESCRIPTION,
  DECK_FORMAT_LABEL,
  type DeckFormat,
} from '../decks/formats';
import type { PlayMode } from './quickPlay';

/**
 * A custom room's format (human 2026-11-09, ADR-080): one of the deck formats (each player's deck
 * must allow it), `custom` = "Unlimited + Custom Cards" (human 2027-01-01, ADR-096: Unlimited's rule,
 * custom cards permitted; a room format only, never in Quick Play) or Starter Matchups (no own
 * deck; a mode, listed last).
 */
export type LobbyFormat = DeckFormat | 'custom' | 'starter';

export const LOBBY_FORMATS: readonly LobbyFormat[] = [...DECK_FORMATS, 'custom', 'starter'];

export const isLobbyFormat = (value: unknown): value is LobbyFormat =>
  typeof value === 'string' && (LOBBY_FORMATS as readonly string[]).includes(value);

const LOBBY_FORMAT_LABEL: Record<LobbyFormat, string> = {
  ...DECK_FORMAT_LABEL,
  custom: 'Unlimited + Custom Cards',
  starter: 'Starter Matchups',
};

const LOBBY_FORMAT_DESCRIPTION: Record<LobbyFormat, string> = {
  ...DECK_FORMAT_DESCRIPTION,
  custom: 'No ban list, custom cards allowed',
  starter: 'Starter decks, picked in the room',
};

export const lobbyFormatLabel = (format: LobbyFormat) => LOBBY_FORMAT_LABEL[format];

export const lobbyFormatDescription = (format: LobbyFormat) => LOBBY_FORMAT_DESCRIPTION[format];

/** Why a deck with custom cards cannot be used in a room of another format (ADR-096). */
export const CUSTOM_CARDS_NOT_ALLOWED = `Decks with custom cards can only be played in "${LOBBY_FORMAT_LABEL.custom}" rooms.`;

/**
 * How the started game runs: every format with own decks (the deck formats, `custom`) plays like Standard,
 * Starter Matchups opens the deck-pick stage. Also the win counter the result goes to (ADR-064).
 */
export const lobbyPlayMode = (format: LobbyFormat): PlayMode =>
  format === 'starter' ? 'starter' : 'standard';

/** Public: listed in the room list, anyone may join (as player while a seat is free). */
export type LobbyVisibility = 'public' | 'private';

export const isLobbyVisibility = (value: unknown): value is LobbyVisibility =>
  value === 'public' || value === 'private';

/** Longest room password (characters; human 2026-11-09). */
export const LOBBY_PASSWORD_MAX = 64;

/** Longest room title (characters after trimming). */
export const LOBBY_TITLE_MAX = 40;

/** Player seats of a custom room. */
export const LOBBY_MAX_PLAYERS = 2;

/**
 * The lobby stage, both directions. Room → client: `LobbyStatus` (personalised: only the
 * receiver's own `deckKey` is filled), on join / reconnect and on every change; the last one has
 * `started: true`. Client → room: a `LobbyRequest`.
 */
export const GAME_LOBBY = 'lobby';

/** Close code of a connection the leader removed from the lobby. */
export const GAME_LOBBY_KICKED_CODE = 4410;

/** Close code of every connection when the leader left the lobby (it is dissolved). */
export const GAME_LOBBY_CLOSED_CODE = 4411;

export type LobbyRole = 'player' | 'spectator';

/** What `lobbyDeckEligible` needs to know about a deck. */
export interface LobbyDeckFacts {
  /** The deck's server-computed formats (ADR-080); none with custom cards (ADR-096). */
  allowedFormats: readonly DeckFormat[];
  /** The deck holds a custom card (`CUSTOM-…`, ADR-091). */
  hasCustomCards: boolean;
  /** The main deck has exactly 50 cards. */
  complete: boolean;
}

/** A player's chosen deck as everyone sees it. */
export interface LobbyDeckInfo extends LobbyDeckFacts {
  name: string;
  /** May be played in the room's current format (`lobbyDeckEligible`). */
  eligible: boolean;
}

export interface LobbyParticipant {
  userId: string;
  displayName: string;
  avatarId: string;
  discordAvatarUrl: string | null;
  role: LobbyRole;
  /** The deck the server loaded for this participant; null before one was chosen. */
  deck: LobbyDeckInfo | null;
  /** The chosen deck's key (`mine:<id>` / `starter:<id>`): only in the receiver's own entry. */
  deckKey: string | null;
}

export interface LobbyStatus {
  gameId: string;
  title: string;
  leaderId: string;
  format: LobbyFormat;
  visibility: LobbyVisibility;
  /**
   * Spectators may join (human 2026-11-09). False: a newcomer is refused once both seats are
   * taken, and nobody may switch to spectator. The leader may change it in the lobby stage
   * (human 2026-11-11); current spectators stay.
   */
  spectatorsAllowed: boolean;
  /** Joining needs the room password (unless invited or already admitted). Never the password. */
  hasPassword: boolean;
  /** In join order. */
  participants: LobbyParticipant[];
  /** The leader started the game: the room runs the normal game flow from here on. */
  started: boolean;
}

export type LobbyRequest =
  /** Leader only. */
  | { kind: 'title'; title: string }
  /** Leader only. A chosen deck the new format does not allow stays chosen and blocks the start. */
  | { kind: 'format'; format: LobbyFormat }
  /**
   * Leader only (human 2026-11-11): the create form's other settings, editable until the start.
   * Everyone already admitted stays admitted; nobody is removed.
   */
  | { kind: 'visibility'; visibility: LobbyVisibility }
  /** Leader only. Off: current spectators stay (they may still take a free seat). */
  | { kind: 'spectators'; spectatorsAllowed: boolean }
  /**
   * Leader only: set / change (1–`LOBBY_PASSWORD_MAX` characters, kept as typed) or remove
   * (`null` or `''`). Same rule as `CreateLobbyRequest.password` (`normalizeLobbyPassword`).
   */
  | { kind: 'password'; password: string | null }
  /** Own role; `player` only while a seat is free. */
  | { kind: 'role'; role: LobbyRole }
  /** Own deck (players): the server loads it like the Quick Play queue does. */
  | { kind: 'deck'; deckKey: string }
  /** Leader only, never the leader. */
  | { kind: 'kick'; userId: string }
  /** Leader only, when `lobbyStartBlocker` is null. */
  | { kind: 'start' };

/** `POST /api/lobbies` body. */
export interface CreateLobbyRequest {
  format: LobbyFormat;
  /** `private`: not listed in the room list, invite only. */
  visibility: LobbyVisibility;
  /** Room title; omitted or blank: `defaultLobbyTitle`. */
  title?: string;
  /** Default true. */
  spectatorsAllowed?: boolean;
  /** Omitted or empty: no password. At most `LOBBY_PASSWORD_MAX` characters. */
  password?: string;
}

/** `joinById(gameId, options)` of a game room. */
export interface GameJoinOptions {
  token: string;
  /** A password room's password (invited and admitted users need none). */
  password?: string;
}

/** `POST /api/lobbies` 201 body. */
export interface CreateLobbyResult {
  gameId: string;
}

/** Unstarted lobbies one user may lead at the same time (`POST /api/lobbies` answers 429). */
export const LOBBIES_PER_LEADER = 3;

// --- Room list -----------------------------------------------------------------------------

/** Colyseus room name of the live room list (joined while the Play view is open). */
export const ROOM_LIST_ROOM = 'roomList';

/** Room list room → client: `RoomListMessage`, on join and after every change (coalesced). */
export const ROOM_LIST = 'rooms';

/** One joinable public room as the room list shows it. */
export interface RoomListing {
  gameId: string;
  title: string;
  leaderName: string;
  format: LobbyFormat;
  players: number;
  spectators: number;
  /** A password is needed to join (the list shows a lock; the password itself never leaves). */
  hasPassword: boolean;
  spectatorsAllowed: boolean;
}

/** One player of a running game in the Spectate list. */
export interface SpectatePlayer {
  userId: string;
  displayName: string;
  avatarId: string;
  discordAvatarUrl: string | null;
}

/**
 * One running game the receiver may watch (human 2026-11-09, ADR-081): listed (Quick Play, or a
 * listed custom room), spectators allowed, no block between the receiver and a player, the
 * receiver not seated in it. Personalised: `hasPassword` is false when the receiver needs none.
 */
export interface SpectateListing {
  gameId: string;
  /** A custom room's title; null for a Quick Play game. */
  title: string | null;
  /** The game's format (a Quick Play game: its queue's format). */
  format: LobbyFormat;
  /** Index = seat. */
  players: [SpectatePlayer, SpectatePlayer];
  /** Spectators watching right now (users). */
  spectators: number;
  /** The receiver must type the room password (friends of a player and earlier members need none). */
  hasPassword: boolean;
}

export interface RoomListMessage {
  rooms: RoomListing[];
  /** Running games the receiver may spectate (ADR-081), newest first. */
  games: SpectateListing[];
}

// --- Invites (through the presence room) ---------------------------------------------------

/** An invite expires this long after it was sent (or earlier, when the lobby starts / closes). */
export const LOBBY_INVITE_TTL_MS = 10 * 60 * 1000;

/** Presence room → one user's connections: `LobbyInvitesMessage` (their pending invites). */
export const LOBBY_INVITES = 'invites';

/**
 * Client → presence room: `LobbyInviteRequest`. Presence room → the sending connection:
 * `LobbyInviteResult`.
 */
export const LOBBY_INVITE = 'invite';

/** Client → presence room: `LobbyInviteDecline`. */
export const LOBBY_INVITE_DECLINE = 'inviteDecline';

export interface LobbyInvite {
  id: string;
  gameId: string;
  title: string;
  format: LobbyFormat;
  fromUserId: string;
  fromName: string;
  fromAvatarId: string;
  fromDiscordAvatarUrl: string | null;
  /** Epoch ms (server clock). */
  expiresAt: number;
}

export interface LobbyInvitesMessage {
  invites: LobbyInvite[];
}

export interface LobbyInviteRequest {
  gameId: string;
  userId: string;
}

export type LobbyInviteError =
  | 'bad_request'
  | 'self'
  | 'no_lobby'
  | 'not_member'
  | 'offline'
  | 'in_game'
  | 'already_in'
  | 'not_friends'
  | 'blocked'
  | 'unavailable';

export interface LobbyInviteResult {
  userId: string;
  /** Null: the invite was sent. */
  error: LobbyInviteError | null;
}

export interface LobbyInviteDecline {
  inviteId: string;
}

export const LOBBY_INVITE_ERROR_TEXT: Record<LobbyInviteError, string> = {
  bad_request: 'The invite could not be sent.',
  self: 'You cannot invite yourself.',
  no_lobby: 'The room is no longer open.',
  not_member: 'You are not in this room.',
  offline: 'This player is offline.',
  in_game: 'This player is in a game.',
  already_in: 'This player is already in the room.',
  not_friends: 'You can only invite friends.',
  blocked: 'Not possible with this player.',
  unavailable: 'Invites are unavailable right now.',
};
