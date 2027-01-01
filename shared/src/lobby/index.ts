/*
 * Pure rules of custom rooms (ADR-078): titles, who sits where, when the leader may start, which
 * rooms a user sees in the room list and whether an invite may go out. The game room, the room
 * list room, the presence room and the UI all decide with these.
 */
import { deckHasCustomCards } from '../customCards/ids';
import { isMainDeckComplete, type DeckFormat } from '../decks/formats';
import {
  CUSTOM_CARDS_NOT_ALLOWED,
  LOBBY_MAX_PLAYERS,
  LOBBY_PASSWORD_MAX,
  lobbyFormatLabel,
  type LobbyDeckFacts,
  type LobbyFormat,
  LOBBY_TITLE_MAX,
  type LobbyInviteError,
  type LobbyRole,
  type LobbyVisibility,
  type RoomListing,
  type SpectateListing,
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
 * they may play in it (`lobbyDeckEligible`); Starter Matchups: only two players. A deck with custom
 * cards outside "Unlimited + Custom Cards" gets its own text.
 */
export function lobbyStartBlocker(lobby: {
  format: LobbyFormat;
  participants: readonly {
    role: LobbyRole;
    deck: LobbyDeckFacts | null;
  }[];
}): string | null {
  const players = lobby.participants.filter((p) => p.role === 'player');
  if (players.length < LOBBY_MAX_PLAYERS) return 'Two players are needed.';
  const { format } = lobby;
  if (format === 'starter') return null;
  if (format !== 'custom' && players.some((p) => p.deck?.hasCustomCards))
    return CUSTOM_CARDS_NOT_ALLOWED;
  if (players.some((p) => !lobbyDeckEligible(format, p.deck)))
    return `Both players need a deck allowed in ${lobbyFormatLabel(format)}.`;
  return null;
}

/** The facts `lobbyDeckEligible` decides with, from a deck's lists and its stored formats. */
export const lobbyDeckFacts = (deck: {
  main: readonly string[];
  egg: readonly string[];
  allowedFormats: readonly DeckFormat[];
}): LobbyDeckFacts => ({
  allowedFormats: deck.allowedFormats,
  hasCustomCards: deckHasCustomCards(deck),
  complete: isMainDeckComplete(deck),
});

/**
 * Whether a deck may be played in a custom room of `format` (ADR-080, ADR-096):
 * - Starter Matchups: any or none.
 * - A deck with custom cards: only `custom` ("Unlimited + Custom Cards"), with a complete main deck
 *   (Unlimited's rule). Its stored formats are never asked: rows from before ADR-096 may hold some.
 * - Any other deck: its `allowedFormats` holds the format; in `custom`, Unlimited.
 */
export function lobbyDeckEligible(
  format: LobbyFormat,
  deck: LobbyDeckFacts | null | undefined,
): boolean {
  if (format === 'starter') return true;
  if (!deck) return false;
  if (deck.hasCustomCards) return format === 'custom' && deck.complete;
  return deck.allowedFormats.includes(format === 'custom' ? 'unlimited' : format);
}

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

/**
 * A running game as the server's registry describes it (ADR-081): Quick Play games from their
 * seating, custom rooms from their start, until the room goes away.
 */
export interface SpectateListEntry {
  /** `hasPassword` here: the room has one (for everybody). */
  listing: SpectateListing;
  /** Quick Play, or a custom room that is not private. */
  listed: boolean;
  spectatorsAllowed: boolean;
  /** Users who need no password (earlier members of the custom room). */
  admittedIds: readonly string[];
  createdAt: number;
}

/** Who looks at the Spectate list: the user, their blocks (either direction) and friends. */
export interface SpectateViewer {
  userId: string;
  blockedIds: readonly string[];
  friendIds: readonly string[];
}

/**
 * Whether `viewer` may watch the game and whether they need its password (human 2026-11-09):
 * listed, spectators allowed, not seated in it, no block with a player; a password room asks
 * everyone but friends of a player and earlier members (the same rule as the room's join check).
 */
export function spectateAccess(
  entry: Pick<SpectateListEntry, 'listed' | 'spectatorsAllowed' | 'admittedIds'> & {
    playerIds: readonly string[];
    hasPassword: boolean;
  },
  viewer: SpectateViewer,
): { allowed: boolean; passwordNeeded: boolean } {
  const blocked = new Set(viewer.blockedIds);
  const allowed =
    entry.listed &&
    entry.spectatorsAllowed &&
    !entry.playerIds.includes(viewer.userId) &&
    !entry.playerIds.some((id) => blocked.has(id));
  const waived =
    entry.admittedIds.includes(viewer.userId) ||
    entry.playerIds.some((id) => viewer.friendIds.includes(id));
  return { allowed, passwordNeeded: entry.hasPassword && !waived };
}

/** The Spectate list of `viewer`: the games they may watch, newest first, personalised lock. */
export function visibleGames(
  entries: readonly SpectateListEntry[],
  viewer: SpectateViewer,
): SpectateListing[] {
  return entries
    .map((e) => ({
      e,
      access: spectateAccess(
        {
          ...e,
          playerIds: e.listing.players.map((p) => p.userId),
          hasPassword: e.listing.hasPassword,
        },
        viewer,
      ),
    }))
    .filter(({ access }) => access.allowed)
    .sort(
      (a, b) =>
        b.e.createdAt - a.e.createdAt || a.e.listing.gameId.localeCompare(b.e.listing.gameId),
    )
    .map(({ e, access }) => ({ ...e.listing, hasPassword: access.passwordNeeded }));
}
