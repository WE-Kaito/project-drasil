import { randomUUID } from 'node:crypto';
import type { Client } from '@colyseus/core';
import {
  DM_DELIVERED,
  DM_ERROR,
  DM_ERROR_TEXT,
  DM_MESSAGES,
  DM_PENDING,
  DM_RATE_LIMIT_MS,
  checkDirectMessageSend,
  directMessageDecision,
  directMessageExpired,
  directMessageQueueFull,
  globalChatRateLimited,
  type DirectMessage,
  type DirectMessageBatch,
  type DirectMessageDelivered,
  type DirectMessageError,
  type DirectMessageErrorCode,
  type DirectMessagePending,
} from '@drasil/shared';
import {
  countPending,
  insertPending,
  pendingIdsFrom,
  prunePending,
  takePending,
  type PendingMessage,
} from '../friends/dmStore';
import { loadRelation } from '../friends/friendStore';

/** Queue prune interval on the presence room's clock (ADR-079). */
export const DM_PRUNE_INTERVAL_MS = 10 * 60 * 1000;

/** What the relay needs from the presence room. */
export interface DirectMessageHost {
  /** Every open presence connection of `userId`. */
  clientsOf(userId: string): Client[];
  isOnline(userId: string): boolean;
  /** Wall clock, epoch ms. */
  now(): number;
}

function safeSend(client: Client, type: string, payload: unknown) {
  try {
    client.send(type, payload);
  } catch {
    // The client left meanwhile.
  }
}

/**
 * Private chat relay inside the presence room (ADR-079). A send is shape-checked, rate limited per
 * user (all tabs), and allowed only between accepted friends without a block (checked against the
 * database on every send). An online recipient gets it on all of their connections at once; else
 * it waits in `direct_messages_pending` (at most `DM_QUEUE_MAX` per pair) and is delivered on
 * their next presence join, after which the sender's connections get `DM_DELIVERED`. The sender's
 * own connections always get the echo (with `queued`). No method throws: failures become a
 * `DM_ERROR` to the sender or a log line.
 */
export class DirectMessageRelay {
  /** userId → time of the last accepted send. */
  private readonly lastSendAt = new Map<string, number>();
  /** userId → the running delivery, so deliveries of one recipient never overlap. */
  private readonly delivering = new Map<string, Promise<void>>();

  constructor(private readonly host: DirectMessageHost) {}

  /** Handles a client's `DM_SEND`. */
  async send(client: Client, fromUserId: string, payload: unknown): Promise<void> {
    const check = checkDirectMessageSend(payload);
    if (!check.ok) return this.reject(client, check.code, check.to);
    const now = this.host.now();
    if (globalChatRateLimited(this.lastSendAt.get(fromUserId), now, DM_RATE_LIMIT_MS)) {
      return this.reject(client, 'rate_limited', check.to);
    }
    // Claimed before any await, so two quick sends (two tabs) cannot both pass.
    this.lastSendAt.set(fromUserId, now);
    try {
      const relation = await loadRelation(fromUserId, check.to);
      if ('error' in directMessageDecision(fromUserId, check.to, relation)) {
        return this.reject(client, 'not_friends', check.to);
      }
      const message: PendingMessage = {
        id: randomUUID(),
        fromUserId,
        toUserId: check.to,
        body: check.body,
        createdAt: now,
      };
      if (this.host.isOnline(check.to)) {
        const live: DirectMessage = { ...message, queued: false };
        this.sendTo(check.to, DM_MESSAGES, { messages: [live] } satisfies DirectMessageBatch);
        this.sendTo(fromUserId, DM_MESSAGES, { messages: [live] } satisfies DirectMessageBatch);
        return;
      }
      if (directMessageQueueFull(await countPending(fromUserId, check.to))) {
        return this.reject(client, 'queue_full', check.to);
      }
      await insertPending([message]);
      this.sendTo(fromUserId, DM_MESSAGES, {
        messages: [{ ...message, queued: true }],
      } satisfies DirectMessageBatch);
      // The recipient joined while we were writing: their join's delivery may have missed it.
      if (this.host.isOnline(check.to)) await this.deliver(check.to);
    } catch (error) {
      console.error('direct messages: send failed', error);
      this.reject(client, 'failed', check.to);
    }
  }

  /**
   * A presence connection of `userId` joined: it learns which of the user's messages are still
   * queued (the rest were delivered while it was away), then whatever waits for the user is
   * delivered.
   */
  async join(client: Client, userId: string): Promise<void> {
    try {
      const pending: DirectMessagePending = { ids: await pendingIdsFrom(userId) };
      safeSend(client, DM_PENDING, pending);
    } catch (error) {
      console.error('direct messages: pending list failed', error);
    }
    await this.deliver(userId);
  }

  /** Delivers and deletes every queued message for `userId` (expired ones are only deleted). */
  deliver(userId: string): Promise<void> {
    const previous = this.delivering.get(userId) ?? Promise.resolve();
    const next = previous
      .then(() => this.deliverNow(userId))
      .catch((error: unknown) => console.error('direct messages: delivery failed', error))
      .finally(() => {
        if (this.delivering.get(userId) === next) this.delivering.delete(userId);
      });
    this.delivering.set(userId, next);
    return next;
  }

  private async deliverNow(userId: string) {
    const rows = await takePending(userId);
    const now = this.host.now();
    const fresh = rows.filter((m) => !directMessageExpired(m.createdAt, now));
    if (fresh.length === 0) return;
    if (this.host.clientsOf(userId).length === 0) {
      // Gone again before delivery: back into the queue.
      await insertPending(fresh);
      return;
    }
    const batch: DirectMessageBatch = { messages: fresh.map((m) => ({ ...m, queued: false })) };
    this.sendTo(userId, DM_MESSAGES, batch);
    const bySender = new Map<string, string[]>();
    for (const m of fresh)
      bySender.set(m.fromUserId, [...(bySender.get(m.fromUserId) ?? []), m.id]);
    for (const [fromUserId, ids] of bySender) {
      const delivered: DirectMessageDelivered = { toUserId: userId, ids };
      this.sendTo(fromUserId, DM_DELIVERED, delivered);
    }
  }

  /** Age prune of the queue (room clock and room start). Never throws. */
  prune(): Promise<void> {
    return prunePending(this.host.now()).then(
      () => undefined,
      (error: unknown) => console.error('direct messages: prune failed', error),
    );
  }

  /** Keeps the rate-limit map small: forgets users whose window has passed. */
  forgetIdle() {
    const now = this.host.now();
    for (const [userId, at] of this.lastSendAt) {
      if (!globalChatRateLimited(at, now, DM_RATE_LIMIT_MS)) this.lastSendAt.delete(userId);
    }
  }

  private sendTo(userId: string, type: string, payload: unknown) {
    for (const client of this.host.clientsOf(userId)) safeSend(client, type, payload);
  }

  private reject(client: Client, code: DirectMessageErrorCode, to: string) {
    const error: DirectMessageError = { code, to, message: DM_ERROR_TEXT[code] };
    safeSend(client, DM_ERROR, error);
  }
}
