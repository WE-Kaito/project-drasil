/*
 * Pure rules of custom rooms (ADR-078): titles, who sits where, when the leader may start, which
 * rooms a user sees in the room list and whether an invite may go out. The game room, the room
 * list room, the presence room and the UI all decide with these.
 */
import type { DeckFormat } from '../decks/formats';
import {
  LOBBY_MAX_PLAYERS,
  LOBBY_PASSWORD_MAX,
  lobbyFormatLabel,
  type LobbyFormat,
  LOBBY_TITLE_MAX,
  type LobbyInviteError,
  type LobbyRole,
  type LobbyVisibility,
  type RoomListing,
} from '../types/lobby';

/** Collapsed whitespace, trimmed, 1–`LOBBY_TITLE_MAX` characters; null otherwise. */
export function normalizeLobbyTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const title = raw.replace(/\s+/g, ' ').trim();
  if (title.length === 0 || [...title].length > LOBBY_TITLE_MAX) return null;
  return title;
}

/**
 * A create request's password (human 2026-11-09): absent, `null` or `''` → no password (`null`);
 * a string of 1–`LOBBY_PASSWORD_MAX` characters is kept as typed (no trimming); anything else is
 * invalid (`undefined`).
 */
export function normalizeLobbyPassword(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || [...raw].length > LOBBY_PASSWORD_MAX) return undefined;
  return raw;
}

/**
 * Why a newcomer may not enter a lobby, or null (the checks after kicked / private / blocks):
 * a password room needs the password unless the user is admitted (leader, earlier member) or
 * invited; a room without spectators is full once both seats are taken.
 */
export function lobbyEntryBlocker(entry: {
  password: string | null;
  givenPassword: unknown;
  admittedOrInvited: boolean;
  alreadyMember: boolean;
  spectatorsAllowed: boolean;
  players: number;
}): 'password' | 'full' | null {
  if (
    entry.password !== null &&
    !entry.admittedOrInvited &&
    !(typeof entry.givenPassword === 'string' && entry.givenPassword === entry.password)
  )
    return 'password';
  if (!entry.alreadyMember && !entry.spectatorsAllowed && entry.players >= LOBBY_MAX_PLAYERS)
    return 'full';
  return null;
}

/** "<Leader>'s room", cut to `LOBBY_TITLE_MAX` characters. */
export function defaultLobbyTitle(leaderName: string): string {
  return [...`${leaderName}'s room`].slice(0, LOBBY_TITLE_MAX).join('');
}

/** Players among `participants`. */
export const lobbyPlayerCount = (participants: readonly { role: LobbyRole }[]) =>
  participants.filter((p) => p.role === 'player').length;

/** A newcomer plays while a seat is free, else watches. */
export const lobbyJoinRole = (participants: readonly { role: LobbyRole }[]): LobbyRole =>
  lobbyPlayerCount(participants) < LOBBY_MAX_PLAYERS ? 'player' : 'spectator';

/**
 * Why the leader may not start yet, or null. A deck format (ADR-080): both players need a deck
 * whose server-computed `allowedFormats` holds it; Starter Matchups: only two players.
 */
export function lobbyStartBlocker(lobby: {
  format: LobbyFormat;
  participants: readonly {
    role: LobbyRole;
    deck: { allowedFormats: readonly DeckFormat[] } | null;
  }[];
}): string | null {
  const players = lobby.participants.filter((p) => p.role === 'player');
  if (players.length < LOBBY_MAX_PLAYERS) return 'Two players are needed.';
  const { format } = lobby;
  if (format !== 'starter' && players.some((p) => !lobbyDeckEligible(format, p.deck)))
    return `Both players need a deck allowed in ${lobbyFormatLabel(format)}.`;
  return null;
}

/** Whether a deck may be played in a custom room of `format` (Starter Matchups: any or none). */
export const lobbyDeckEligible = (
  format: LobbyFormat,
  deck: { allowedFormats: readonly DeckFormat[] } | null | undefined,
) => format === 'starter' || !!deck?.allowedFormats.includes(format);

/** A custom room as the server's lobby registry describes it. */
export interface LobbyListEntry {
  listing: RoomListing;
  visibility: LobbyVisibility;
  started: boolean;
  /** The leader joined (a room whose leader never arrived is not listed). */
  leaderPresent: boolean;
  /** Everyone in the lobby (players and spectators). */
  participantIds: readonly string[];
  /** Creation time (server clock): the newest room is listed first. */
  createdAt: number;
}

/** Listed: public, not started, the leader is in, a player seat is free. */
export const lobbyListed = (entry: LobbyListEntry) =>
  entry.visibility === 'public' &&
  !entry.started &&
  entry.leaderPresent &&
  entry.listing.players < LOBBY_MAX_PLAYERS;

/**
 * The room list a user with `blockedIds` (users they block or are blocked by) sees: listed rooms
 * without any participant from `blockedIds`, newest first.
 */
export function visibleRooms(
  entries: readonly LobbyListEntry[],
  blockedIds: readonly string[],
): RoomListing[] {
  const blocked = new Set(blockedIds);
  return entries
    .filter((e) => lobbyListed(e) && !e.participantIds.some((id) => blocked.has(id)))
    .sort((a, b) => b.createdAt - a.createdAt || a.listing.gameId.localeCompare(b.listing.gameId))
    .map((e) => e.listing);
}

/** Everything the presence room knows when someone invites `targetId` into `lobby`. */
export interface LobbyInviteCheck {
  inviterId: string;
  targetId: string;
  /** The lobby; null when the room is unknown, closed or started. */
  lobby: { started: boolean; participantIds: readonly string[] } | null;
  targetOnline: boolean;
  /** Seated in a running game (presence `inGame`). */
  targetInGame: boolean;
  /** Loaded from the database; null when not loaded yet (the cheaper checks failed first). */
  relation: { friends: boolean; blocked: boolean } | null;
}

/** Why an invite may not go out, or null. The cheap checks come before the relation. */
export function lobbyInviteDecision(check: LobbyInviteCheck): LobbyInviteError | null {
  if (check.inviterId === check.targetId) return 'self';
  if (!check.lobby || check.lobby.started) return 'no_lobby';
  if (!check.lobby.participantIds.includes(check.inviterId)) return 'not_member';
  if (check.lobby.participantIds.includes(check.targetId)) return 'already_in';
  if (!check.targetOnline) return 'offline';
  if (check.targetInGame) return 'in_game';
  if (!check.relation) return 'unavailable';
  if (check.relation.blocked) return 'blocked';
  if (!check.relation.friends) return 'not_friends';
  return null;
}
