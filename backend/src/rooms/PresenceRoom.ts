import { Room, type AuthContext, type Client } from '@colyseus/core';
import {
  FRIENDS_EVENT,
  PRESENCE_MESSAGE,
  type FriendsEvent,
  type PresenceMessage,
  type PresenceUser,
} from '@drasil/shared';
import { isInGame, onInGameChange } from './inGame';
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
 * (full sorted list on every change), not as `@colyseus/schema` state; see ADR-019. Each entry
 * says whether the user is seated in a game room (`inGame`, ADR-076; the process-local `inGame`
 * registry tells the room about changes). Friends events (ADR-076) go only to the affected user's
 * own connections (`sendFriendsEvent`), never as a broadcast.
 */
export class PresenceRoom extends Room {
  private readonly online = new Map<string, OnlineUser>();
  private stopInGame: (() => void) | null = null;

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
    this.stopInGame = onInGameChange((userId) => {
      if (this.online.has(userId)) this.broadcastPresence();
    });
  }

  override onDispose() {
    this.stopInGame?.();
    this.stopInGame = null;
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

  /**
   * Called via `matchMaker.remoteRoomCall` after a friends change (`notifyFriendsEvent`): sends the
   * event to every connection of `userId` only. No-op when the user is offline.
   */
  sendFriendsEvent(userId: string, event: FriendsEvent) {
    for (const client of this.clients) {
      if ((client.auth as PresenceAuth | undefined)?.userId === userId) {
        client.send(FRIENDS_EVENT, event);
      }
    }
  }

  private broadcastPresence() {
    const users: PresenceUser[] = [...this.online]
      .map(([id, { displayName }]) => ({ id, displayName, inGame: isInGame(id) }))
      .sort(
        (a, b) =>
          a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }) ||
          a.id.localeCompare(b.id),
      );
    const message: PresenceMessage = { users };
    this.broadcast(PRESENCE_MESSAGE, message);
  }
}
