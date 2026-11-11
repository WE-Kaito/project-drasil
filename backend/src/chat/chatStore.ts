import {
  GLOBAL_CHAT_MAX_AGE_MS,
  GLOBAL_CHAT_MAX_MESSAGES,
  type GlobalChatAuthor,
  type GlobalChatMessage,
  type GlobalChatPage,
} from '@drasil/shared';
import { and, asc, desc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { seatDiscordAvatarUrl } from '../auth/discordAvatar';
import { db } from '../db/client';
import { chatMessages, users } from '../db/schema';

/*
 * Database side of the global chat (ADR-071). The room and the REST routes go through these
 * functions only, so their tests mock this module (no DB in tests).
 */

/** Longest thread returned by `listReplies` (the 10 000-row retention bounds it anyway). */
export const MAX_REPLIES = 1000;

const replyCount = sql<number>`(select count(*) from ${chatMessages} as r where r.parent_id = ${chatMessages.id})::int`;

const columns = {
  id: chatMessages.id,
  parentId: chatMessages.parentId,
  body: chatMessages.body,
  createdAt: chatMessages.createdAt,
  userId: users.id,
  displayName: users.displayName,
  avatarId: users.avatarId,
  discordId: users.discordId,
  discordAvatar: users.discordAvatar,
  winsStandard: users.winsStandard,
  winsStarter: users.winsStarter,
  useDiscordAvatar: users.useDiscordAvatar,
};

type Row = {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: Date;
  userId: string;
  displayName: string;
  avatarId: string;
  discordId: string;
  discordAvatar: string | null;
  winsStandard: number;
  winsStarter: number;
  useDiscordAvatar: boolean;
  replyCount?: number;
};

const toMessage = (row: Row): GlobalChatMessage => ({
  id: row.id,
  parentId: row.parentId,
  body: row.body,
  createdAt: row.createdAt.getTime(),
  author: {
    id: row.userId,
    displayName: row.displayName,
    avatarId: row.avatarId,
    discordAvatarUrl: seatDiscordAvatarUrl(row),
  },
  replyCount: row.replyCount ?? 0,
});

/**
 * Top-level messages, oldest → newest: the newest `limit`, or with `before` the newest `limit`
 * strictly older than that cursor (created_at, id). Each carries its current reply count.
 */
export async function listTopLevel(
  limit: number,
  before?: { createdAt: number; id: string },
): Promise<GlobalChatPage> {
  const where: SQL[] = [isNull(chatMessages.parentId)];
  if (before) {
    where.push(
      sql`(${chatMessages.createdAt}, ${chatMessages.id}) < (${new Date(before.createdAt).toISOString()}::timestamptz, ${before.id})`,
    );
  }
  const rows = await db
    .select({ ...columns, replyCount })
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.userId))
    .where(and(...where))
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  return { messages: rows.slice(0, limit).reverse().map(toMessage), hasMore };
}

/** Every reply of `parentId`, oldest → newest (at most `MAX_REPLIES`, the newest ones). */
export async function listReplies(parentId: string): Promise<GlobalChatMessage[]> {
  const rows = await db
    .select(columns)
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.userId))
    .where(eq(chatMessages.parentId, parentId))
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(MAX_REPLIES);
  return rows.reverse().map(toMessage);
}

/** The message's parent link and author, or null when it does not exist (any more). */
export async function findMessage(
  id: string,
): Promise<{ id: string; parentId: string | null; userId: string } | null> {
  const [row] = await db
    .select({ id: chatMessages.id, parentId: chatMessages.parentId, userId: chatMessages.userId })
    .from(chatMessages)
    .where(eq(chatMessages.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * A message as a report shows it (ADR-083): text, author and time, looked up by id on the server
 * (never the client's text). Null when it no longer exists (deleted or pruned).
 */
export async function findMessageForReport(id: string): Promise<{
  id: string;
  userId: string;
  authorName: string;
  body: string;
  createdAt: number;
} | null> {
  const [row] = await db
    .select({
      id: chatMessages.id,
      userId: chatMessages.userId,
      authorName: users.displayName,
      body: chatMessages.body,
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.userId))
    .where(eq(chatMessages.id, id))
    .limit(1);
  return row ? { ...row, createdAt: row.createdAt.getTime() } : null;
}

export interface NewChatMessage {
  id: string;
  author: GlobalChatAuthor;
  parentId: string | null;
  body: string;
  createdAt: number;
}

/** Stores a validated message; resolves with it as broadcast (reply count 0). */
export async function insertMessage(message: NewChatMessage): Promise<GlobalChatMessage> {
  await db.insert(chatMessages).values({
    id: message.id,
    userId: message.author.id,
    parentId: message.parentId,
    body: message.body,
    createdAt: new Date(message.createdAt),
  });
  return { ...message, replyCount: 0 };
}

/**
 * Hard delete of one message written by `userId` (the author check is repeated in the statement);
 * a top-level message takes its replies with it (`parent_id` ON DELETE CASCADE). True when a row
 * was deleted.
 */
export async function deleteMessage(id: string, userId: string): Promise<boolean> {
  const result = await db.execute(
    sql`delete from ${chatMessages} where ${chatMessages.id} = ${id} and ${chatMessages.userId} = ${userId}`,
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Retention (ADR-071): deletes everything older than `GLOBAL_CHAT_MAX_AGE_MS`, then every row past
 * the newest `GLOBAL_CHAT_MAX_MESSAGES` (replies count as rows). Deleting a top-level message
 * cascades to its replies. Resolves with the number of rows deleted directly.
 */
export async function pruneChat(now: number): Promise<number> {
  const cutoff = new Date(now - GLOBAL_CHAT_MAX_AGE_MS).toISOString();
  const old = await db.execute(
    sql`delete from ${chatMessages} where ${chatMessages.createdAt} < ${cutoff}::timestamptz`,
  );
  const excess = await db.execute(
    sql`delete from ${chatMessages} where ${chatMessages.id} in (select id from ${chatMessages} order by created_at desc, id desc offset ${GLOBAL_CHAT_MAX_MESSAGES})`,
  );
  return (old.rowCount ?? 0) + (excess.rowCount ?? 0);
}
