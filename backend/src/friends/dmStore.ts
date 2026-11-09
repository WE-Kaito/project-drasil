import { DM_MAX_AGE_MS, type DirectMessage } from '@drasil/shared';
import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { directMessagesPending } from '../db/schema';

/*
 * Database side of the private chat queue (ADR-079). The presence room goes through these
 * functions only, so its tests mock this module (no DB in tests). Rows exist only while the
 * recipient is offline; there is no message history on the server.
 */

/** A queued row as the room handles it (`queued` is the sender's view, always true here). */
export type PendingMessage = Omit<DirectMessage, 'queued'>;

const columns = {
  id: directMessagesPending.id,
  fromUserId: directMessagesPending.fromUserId,
  toUserId: directMessagesPending.toUserId,
  body: directMessagesPending.body,
  createdAt: directMessagesPending.createdAt,
};

const toPending = (row: {
  id: string;
  fromUserId: string;
  toUserId: string;
  body: string;
  createdAt: Date;
}): PendingMessage => ({ ...row, createdAt: row.createdAt.getTime() });

/** Queued messages from → to. */
export async function countPending(fromUserId: string, toUserId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(directMessagesPending)
    .where(
      and(
        eq(directMessagesPending.fromUserId, fromUserId),
        eq(directMessagesPending.toUserId, toUserId),
      ),
    );
  return row?.n ?? 0;
}

export async function insertPending(messages: PendingMessage[]): Promise<void> {
  if (messages.length === 0) return;
  await db
    .insert(directMessagesPending)
    .values(messages.map((m) => ({ ...m, createdAt: new Date(m.createdAt) })))
    .onConflictDoNothing();
}

/**
 * Removes and returns every queued message for `toUserId`, oldest first (one atomic
 * `DELETE … RETURNING`, so two joins cannot deliver the same row twice). The caller drops the
 * expired ones.
 */
export async function takePending(toUserId: string): Promise<PendingMessage[]> {
  const rows = await db
    .delete(directMessagesPending)
    .where(eq(directMessagesPending.toUserId, toUserId))
    .returning(columns);
  return rows.map(toPending).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

/** Ids of `fromUserId`'s messages still queued (any recipient), oldest first. */
export async function pendingIdsFrom(fromUserId: string): Promise<string[]> {
  const rows = await db
    .select({ id: directMessagesPending.id })
    .from(directMessagesPending)
    .where(eq(directMessagesPending.fromUserId, fromUserId))
    .orderBy(asc(directMessagesPending.createdAt));
  return rows.map((r) => r.id);
}

/** Deletes queued messages older than `DM_MAX_AGE_MS` at `now`; returns how many. */
export async function prunePending(now: number): Promise<number> {
  const rows = await db
    .delete(directMessagesPending)
    .where(lt(directMessagesPending.createdAt, new Date(now - DM_MAX_AGE_MS)))
    .returning({ id: directMessagesPending.id });
  return rows.length;
}
