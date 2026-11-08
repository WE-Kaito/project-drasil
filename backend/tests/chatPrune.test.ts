import { GLOBAL_CHAT_MAX_AGE_MS, GLOBAL_CHAT_MAX_MESSAGES } from '@drasil/shared';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

// The real chat store over a fake `db.execute` that records the statements (no DB).
const executed: SQL[] = [];
vi.mock('../src/db/client', () => ({
  db: {
    execute: vi.fn(async (query: SQL) => {
      executed.push(query);
      return { rowCount: executed.length === 1 ? 3 : 2 };
    }),
  },
}));

const { deleteMessage, pruneChat } = await import('../src/chat/chatStore');
const dialect = new PgDialect();

describe('pruneChat (retention, ADR-071)', () => {
  it('deletes rows older than 7 days, then everything past the newest 10 000', async () => {
    const now = Date.UTC(2026, 10, 8, 12, 0, 0);
    expect(await pruneChat(now)).toBe(5);
    expect(executed).toHaveLength(2);

    const age = dialect.sqlToQuery(executed[0]!);
    expect(age.sql).toBe(
      'delete from "chat_messages" where "chat_messages"."created_at" < $1::timestamptz',
    );
    expect(age.params).toEqual([new Date(now - GLOBAL_CHAT_MAX_AGE_MS).toISOString()]);
    expect(age.params[0]).toBe('2026-11-01T12:00:00.000Z');

    const count = dialect.sqlToQuery(executed[1]!);
    expect(count.sql).toBe(
      'delete from "chat_messages" where "chat_messages"."id" in (select id from "chat_messages" order by created_at desc, id desc offset $1)',
    );
    expect(count.params).toEqual([GLOBAL_CHAT_MAX_MESSAGES]);
    expect(GLOBAL_CHAT_MAX_MESSAGES).toBe(10_000);
  });
});

describe('deleteMessage', () => {
  it('deletes one row by id and author (replies go by the parent_id cascade)', async () => {
    executed.length = 0;
    expect(await deleteMessage('m1', 'u1')).toBe(true);
    const query = dialect.sqlToQuery(executed[0]!);
    expect(query.sql).toBe(
      'delete from "chat_messages" where "chat_messages"."id" = $1 and "chat_messages"."user_id" = $2',
    );
    expect(query.params).toEqual(['m1', 'u1']);
  });
});
