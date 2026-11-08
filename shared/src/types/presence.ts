/** Colyseus room name of the one global presence room. */
export const PRESENCE_ROOM = 'presence';

/** Server → client message type carrying the full online list. */
export const PRESENCE_MESSAGE = 'presence';

/** One online user. Several tabs of the same user count as one entry. */
export interface PresenceUser {
  id: string;
  displayName: string;
  /**
   * Seated in a game room right now (ADR-076): from the seat's first join until its last
   * connection left (a dropped seat counts until its reconnection window ran out) or the room
   * closed. Disables invites / enables watching (part C).
   */
  inGame: boolean;
}

/** Payload of `PRESENCE_MESSAGE`: every online user, sorted by displayName (case-insensitive). */
export interface PresenceMessage {
  users: PresenceUser[];
}
