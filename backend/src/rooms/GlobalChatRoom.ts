import { randomUUID } from 'node:crypto';
import { Room, type AuthContext, type Client } from '@colyseus/core';
import {
  GLOBAL_CHAT_DELETE,
  GLOBAL_CHAT_DELETED,
  GLOBAL_CHAT_DELETE_RATE_LIMIT_MS,
  GLOBAL_CHAT_ERROR,
  GLOBAL_CHAT_ERROR_TEXT,
  GLOBAL_CHAT_HISTORY,
  GLOBAL_CHAT_MESSAGE,
  GLOBAL_CHAT_PAGE_SIZE,
  GLOBAL_CHAT_POST,
  checkGlobalChatDelete,
  checkGlobalChatPost,
  globalChatRateLimited,
  type GlobalChatDeleted,
  type GlobalChatError,
  type GlobalChatErrorCode,
  type GlobalChatPage,
} from '@drasil/shared';
import {
  deleteMessage,
  findMessage,
  insertMessage,
  listTopLevel,
  pruneChat,
} from '../chat/chatStore';
import { closeUserConnections } from './banKick';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/** Retention prune interval on the room clock (ADR-071). */
export const CHAT_PRUNE_INTERVAL_MS = 10 * 60 * 1000;

/**
 * The one shared global chat room (ADR-071): a live relay in front of `chat_messages`. On join the
 * client gets the newest top-level page; a post is shape-checked, rate limited per user, its parent
 * checked (exists, top-level), stored, then broadcast to everyone (replies too: clients bump the
 * reply count and append to an open thread). Older pages and threads come over REST
 * (`/api/chat`). An author can hard-delete an own message (a top-level one with its replies):
 * checked (exists, written by the sender), rate limited per user, deleted, then `deleted` is
 * broadcast to everyone. Nothing here may throw past a handler: DB errors become an error message or a
 * log line.
 */
export class GlobalChatRoom extends Room {
  /** Wall clock (epoch ms); tests move it. */
  static now: () => number = () => Date.now();
  static pruneIntervalMs = CHAT_PRUNE_INTERVAL_MS;

  /** userId → time of the last accepted post (all of the user's tabs share it). */
  private readonly lastPostAt = new Map<string, number>();
  /** userId → time of the last accepted delete. */
  private readonly lastDeleteAt = new Map<string, number>();

  static override async onAuth(
    token: string,
    options: { token?: unknown } | undefined,
    _context: AuthContext,
  ): Promise<RoomAuth> {
    return authenticateRoomJoin(token, options);
  }

  override onCreate() {
    this.autoDispose = false;
    this.maxClients = 10000;
    this.onMessage(GLOBAL_CHAT_POST, (client, payload: unknown) => {
      this.post(client, payload).catch((error: unknown) => {
        console.error('global chat: post failed', error);
        this.reject(client, 'failed');
      });
    });
    this.onMessage(GLOBAL_CHAT_DELETE, (client, payload: unknown) => {
      this.remove(client, payload).catch((error: unknown) => {
        console.error('global chat: delete failed', error);
        this.reject(client, 'delete_failed');
      });
    });
    this.prune();
    this.clock.setInterval(() => this.prune(), GlobalChatRoom.pruneIntervalMs);
  }

  override async onJoin(client: Client) {
    try {
      const page: GlobalChatPage = await listTopLevel(GLOBAL_CHAT_PAGE_SIZE);
      client.send(GLOBAL_CHAT_HISTORY, page);
    } catch (error) {
      console.error('global chat: history failed', error);
      client.send(GLOBAL_CHAT_HISTORY, { messages: [], hasMore: false } satisfies GlobalChatPage);
    }
  }

  private async post(client: Client, payload: unknown) {
    const auth = client.auth as RoomAuth | undefined;
    if (!auth) return;
    const check = checkGlobalChatPost(payload);
    if (!check.ok) return this.reject(client, check.code);
    const now = GlobalChatRoom.now();
    if (globalChatRateLimited(this.lastPostAt.get(auth.userId), now)) {
      return this.reject(client, 'rate_limited');
    }
    // Claimed before any await, so two quick posts (two tabs) cannot both pass.
    this.lastPostAt.set(auth.userId, now);
    if (check.parentId !== null) {
      const parent = await findMessage(check.parentId);
      if (!parent || parent.parentId !== null) return this.reject(client, 'invalid_parent');
    }
    const message = await insertMessage({
      id: randomUUID(),
      author: {
        id: auth.userId,
        displayName: auth.displayName,
        avatarId: auth.avatarId,
        discordAvatarUrl: auth.discordAvatarUrl,
      },
      parentId: check.parentId,
      body: check.body,
      createdAt: now,
    });
    this.broadcast(GLOBAL_CHAT_MESSAGE, message);
  }

  private async remove(client: Client, payload: unknown) {
    const auth = client.auth as RoomAuth | undefined;
    if (!auth) return;
    const id = checkGlobalChatDelete(payload);
    if (id === null) return this.reject(client, 'not_found');
    const now = GlobalChatRoom.now();
    if (
      globalChatRateLimited(
        this.lastDeleteAt.get(auth.userId),
        now,
        GLOBAL_CHAT_DELETE_RATE_LIMIT_MS,
      )
    ) {
      return this.reject(client, 'delete_rate_limited');
    }
    this.lastDeleteAt.set(auth.userId, now);
    const message = await findMessage(id);
    if (!message) return this.reject(client, 'not_found');
    if (message.userId !== auth.userId) return this.reject(client, 'not_allowed');
    // Gone meanwhile (a second tab, the prune, or its parent's cascade): nothing to broadcast.
    if (!(await deleteMessage(id, auth.userId))) return this.reject(client, 'not_found');
    const deleted: GlobalChatDeleted = { id, parentId: message.parentId };
    this.broadcast(GLOBAL_CHAT_DELETED, deleted);
  }

  private reject(client: Client, code: GlobalChatErrorCode) {
    const error: GlobalChatError = { code, message: GLOBAL_CHAT_ERROR_TEXT[code] };
    try {
      client.send(GLOBAL_CHAT_ERROR, error);
    } catch {
      // The client left meanwhile.
    }
  }

  private prune() {
    pruneChat(GlobalChatRoom.now()).catch((error: unknown) =>
      console.error('global chat: prune failed', error),
    );
  }

  /** Live ban (ADR-083, via `kickBannedUser`): closes the user's connections here. */
  kickBanned(userId: string) {
    closeUserConnections(this, userId);
  }

  override onLeave() {
    // Keep `lastPostAt` small: forget users whose window has passed.
    const now = GlobalChatRoom.now();
    for (const [userId, at] of this.lastPostAt) {
      if (!globalChatRateLimited(at, now)) this.lastPostAt.delete(userId);
    }
    for (const [userId, at] of this.lastDeleteAt) {
      if (!globalChatRateLimited(at, now, GLOBAL_CHAT_DELETE_RATE_LIMIT_MS)) {
        this.lastDeleteAt.delete(userId);
      }
    }
  }
}
