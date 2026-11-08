import { randomUUID } from 'node:crypto';
import { Room, type AuthContext, type Client } from '@colyseus/core';
import {
  GLOBAL_CHAT_ERROR,
  GLOBAL_CHAT_ERROR_TEXT,
  GLOBAL_CHAT_HISTORY,
  GLOBAL_CHAT_MESSAGE,
  GLOBAL_CHAT_PAGE_SIZE,
  GLOBAL_CHAT_POST,
  checkGlobalChatPost,
  globalChatRateLimited,
  type GlobalChatError,
  type GlobalChatErrorCode,
  type GlobalChatPage,
} from '@drasil/shared';
import { findMessage, insertMessage, listTopLevel, pruneChat } from '../chat/chatStore';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/** Retention prune interval on the room clock (ADR-071). */
export const CHAT_PRUNE_INTERVAL_MS = 10 * 60 * 1000;

/**
 * The one shared global chat room (ADR-071): a live relay in front of `chat_messages`. On join the
 * client gets the newest top-level page; a post is shape-checked, rate limited per user, its parent
 * checked (exists, top-level), stored, then broadcast to everyone (replies too: clients bump the
 * reply count and append to an open thread). Older pages and threads come over REST
 * (`/api/chat`). Nothing here may throw past a handler: DB errors become an error message or a
 * log line.
 */
export class GlobalChatRoom extends Room {
  /** Wall clock (epoch ms); tests move it. */
  static now: () => number = () => Date.now();
  static pruneIntervalMs = CHAT_PRUNE_INTERVAL_MS;

  /** userId → time of the last accepted post (all of the user's tabs share it). */
  private readonly lastPostAt = new Map<string, number>();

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

  override onLeave() {
    // Keep `lastPostAt` small: forget users whose window has passed.
    const now = GlobalChatRoom.now();
    for (const [userId, at] of this.lastPostAt) {
      if (!globalChatRateLimited(at, now)) this.lastPostAt.delete(userId);
    }
  }
}
