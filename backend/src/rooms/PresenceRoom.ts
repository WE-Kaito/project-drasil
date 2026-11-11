import { Room, type AuthContext, type Client } from '@colyseus/core';
import {
  ACCOUNT_BANNED,
  DM_SEND,
  FRIENDS_EVENT,
  LOBBY_INVITE,
  LOBBY_INVITE_DECLINE,
  PRESENCE_MESSAGE,
  type FriendsEvent,
  type PresenceMessage,
  type PresenceUser,
} from '@drasil/shared';
import { clientsOfUser, closeUserConnections } from './banKick';
import { DM_PRUNE_INTERVAL_MS, DirectMessageRelay } from './directMessages';
import { isInGame, onInGameChange } from './inGame';
import { LobbyInviteRelay } from './lobbyInviteRelay';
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
 * own connections (`sendFriendsEvent`), never as a broadcast. Private chat messages (ADR-079)
 * travel the same way, through `DirectMessageRelay`. Custom-room invites (ADR-078) likewise,
 * through `LobbyInviteRelay`.
 */
export class PresenceRoom extends Room {
  private readonly online = new Map<string, OnlineUser>();
  private stopInGame: (() => void) | null = null;

  /** Wall clock (epoch ms) of the private chat (ADR-079); tests move it. */
  static now: () => number = () => Date.now();
  static dmPruneIntervalMs = DM_PRUNE_INTERVAL_MS;
  /** Private chat between friends (ADR-079): targeted relay plus the offline queue. */
  private readonly dms = new DirectMessageRelay({
    clientsOf: (userId) =>
      this.clients.filter((c) => (c.auth as PresenceAuth | undefined)?.userId === userId),
    isOnline: (userId) => this.online.has(userId),
    now: () => PresenceRoom.now(),
  });

  /** Custom-room invites (ADR-078): targeted pushes of each user's pending invites. */
  private readonly invites = new LobbyInviteRelay({
    clientsOf: (userId) =>
      this.clients.filter((c) => (c.auth as PresenceAuth | undefined)?.userId === userId),
    isOnline: (userId) => this.online.has(userId),
    schedule: (ms, run) => void this.clock.setTimeout(run, ms),
  });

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
    this.onMessage(DM_SEND, (client, payload: unknown) => {
      const auth = client.auth as PresenceAuth | undefined;
      if (auth) void this.dms.send(client, auth.userId, payload);
    });
    this.onMessage(LOBBY_INVITE, (client, payload: unknown) => {
      const auth = client.auth as PresenceAuth | undefined;
      if (auth)
        this.invites
          .invite(client, auth, payload)
          .catch((error: unknown) => console.error('lobby invite failed', error));
    });
    this.onMessage(LOBBY_INVITE_DECLINE, (client, payload: unknown) => {
      const auth = client.auth as PresenceAuth | undefined;
      if (auth) this.invites.decline(auth.userId, payload);
    });
    void this.dms.prune();
    this.clock.setInterval(() => void this.dms.prune(), PresenceRoom.dmPruneIntervalMs);
  }

  override onDispose() {
    this.stopInGame?.();
    this.stopInGame = null;
    this.invites.dispose();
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
    // Private chat (ADR-079): my still-queued ids, then whatever waited for me.
    void this.dms.join(client, auth.userId);
    // Custom-room invites (ADR-078): my pending ones.
    this.invites.join(client, auth.userId);
  }

  override onLeave(client: Client) {
    const auth = client.auth as PresenceAuth | undefined;
    if (!auth) return;
    const entry = this.online.get(auth.userId);
    if (!entry) return;
    entry.connections -= 1;
    if (entry.connections <= 0) this.online.delete(auth.userId);
    this.broadcastPresence();
    this.dms.forgetIdle();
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

  /**
   * Live ban (ADR-083, via `kickBannedUser`): tells every connection of `userId` (`ACCOUNT_BANNED`;
   * the client refetches `/api/me` and shows the banned screen), then closes them with
   * `BANNED_CLOSE_CODE`; `onLeave` takes them off the online list.
   */
  kickBanned(userId: string) {
    for (const client of clientsOfUser(this, userId)) client.send(ACCOUNT_BANNED, {});
    closeUserConnections(this, userId);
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
