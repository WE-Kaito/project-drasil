import { Room, type AuthContext, type Client } from '@colyseus/core';
import { PRESENCE_MESSAGE, type PresenceMessage, type PresenceUser } from '@drasil/shared';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/** What `onAuth` returns; Colyseus exposes it as `client.auth`. */
export type PresenceAuth = RoomAuth;

interface OnlineUser {
  displayName: string;
  /** Open connections (tabs) of this user. */
  connections: number;
}

/**
 * One global room that knows who is online. Presence travels as plain broadcast messages
 * (full sorted list on every change), not as `@colyseus/schema` state; see ADR-019.
 */
export class PresenceRoom extends Room {
  private readonly online = new Map<string, OnlineUser>();

  /** Static (matchmaking-time) auth, Colyseus 0.18 (`authenticateRoomJoin`). */
  static override async onAuth(
    token: string,
    options: { token?: unknown } | undefined,
    _context: AuthContext,
  ): Promise<PresenceAuth> {
    return authenticateRoomJoin(token, options);
  }

  override onCreate() {
    this.autoDispose = false;
    this.maxClients = 10000;
  }

  override onJoin(client: Client) {
    const auth = client.auth as PresenceAuth;
    const entry = this.online.get(auth.userId);
    if (entry) {
      entry.connections += 1;
      entry.displayName = auth.displayName;
    } else {
      this.online.set(auth.userId, { displayName: auth.displayName, connections: 1 });
    }
    // The joining client is already in `this.clients`, so the broadcast reaches it too.
    this.broadcastPresence();
  }

  override onLeave(client: Client) {
    const auth = client.auth as PresenceAuth | undefined;
    if (!auth) return;
    const entry = this.online.get(auth.userId);
    if (!entry) return;
    entry.connections -= 1;
    if (entry.connections <= 0) this.online.delete(auth.userId);
    this.broadcastPresence();
  }

  /**
   * Called via `matchMaker.remoteRoomCall` after `PATCH /api/me` changed a display name. No-op
   * (no broadcast) when the user is offline.
   */
  updateDisplayName(userId: string, displayName: string) {
    const entry = this.online.get(userId);
    if (!entry) return;
    entry.displayName = displayName;
    this.broadcastPresence();
  }

  private broadcastPresence() {
    const users: PresenceUser[] = [...this.online]
      .map(([id, { displayName }]) => ({ id, displayName }))
      .sort(
        (a, b) =>
          a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }) ||
          a.id.localeCompare(b.id),
      );
    const message: PresenceMessage = { users };
    this.broadcast(PRESENCE_MESSAGE, message);
  }
}
