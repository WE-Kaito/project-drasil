import { Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  GLOBAL_CHAT_DELETE,
  GLOBAL_CHAT_DELETED,
  GLOBAL_CHAT_ERROR,
  GLOBAL_CHAT_HISTORY,
  GLOBAL_CHAT_MAX_LENGTH,
  GLOBAL_CHAT_MESSAGE,
  GLOBAL_CHAT_PAGE_SIZE,
  GLOBAL_CHAT_POST,
  GLOBAL_CHAT_ROOM,
  type GlobalChatDeleted,
  type GlobalChatError,
  type GlobalChatMessage,
  type GlobalChatPage,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteMessage,
  findMessage,
  insertMessage,
  listTopLevel,
  pruneChat,
} from '../src/chat/chatStore';
import { GlobalChatRoom } from '../src/rooms/GlobalChatRoom';
import { collect, fakeUsers, freePort, settle, until } from './roomHarness';

vi.mock('../src/auth/session', async () => {
  const { fakeUsers } = await import('./roomHarness');
  return {
    validateSessionToken: vi.fn(async (token: string) => {
      const user = fakeUsers[token];
      return user ? { session: { id: `s-${token}` }, user } : null;
    }),
  };
});

// The chat store is mocked: an in-memory table, no DB.
const stored: GlobalChatMessage[] = [];
vi.mock('../src/chat/chatStore', () => ({
  listTopLevel: vi.fn(async (limit: number) => {
    const top = stored.filter((m) => m.parentId === null);
    return { messages: top.slice(-limit), hasMore: top.length > limit };
  }),
  findMessage: vi.fn(async (id: string) => {
    const m = stored.find((s) => s.id === id);
    return m ? { id: m.id, parentId: m.parentId, userId: m.author.id } : null;
  }),
  // Like the DB: only the author's row goes, a top-level message takes its replies (cascade).
  deleteMessage: vi.fn(async (id: string, userId: string) => {
    const m = stored.find((s) => s.id === id && s.author.id === userId);
    if (!m) return false;
    for (let i = stored.length - 1; i >= 0; i--) {
      if (stored[i]!.id === id || stored[i]!.parentId === id) stored.splice(i, 1);
    }
    return true;
  }),
  insertMessage: vi.fn(async (m: Omit<GlobalChatMessage, 'replyCount'>) => {
    const message = { ...m, replyCount: 0 };
    stored.push(message);
    return message;
  }),
  pruneChat: vi.fn(async () => 0),
}));

const message = (id: string, over: Partial<GlobalChatMessage> = {}): GlobalChatMessage => ({
  id,
  parentId: null,
  body: `body ${id}`,
  createdAt: 1000,
  author: { id: 'u-cat', displayName: 'Cat', avatarId: 'patamon', discordAvatarUrl: null },
  replyCount: 0,
  ...over,
});

let server: Server;
let client: Client;
const open: ClientRoom[] = [];
let clock = 1_000_000;

beforeAll(async () => {
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  GlobalChatRoom.now = () => clock;
  GlobalChatRoom.pruneIntervalMs = 50;
  server.define(GLOBAL_CHAT_ROOM, GlobalChatRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

beforeEach(() => {
  stored.length = 0;
  // Every test starts outside every user's rate-limit window.
  clock += 60_000;
  vi.mocked(insertMessage).mockClear();
  vi.mocked(findMessage).mockClear();
  vi.mocked(deleteMessage).mockClear();
});

afterEach(async () => {
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function join(token: string) {
  const room = await client.joinOrCreate(GLOBAL_CHAT_ROOM, { token });
  open.push(room);
  return {
    room,
    history: collect<GlobalChatPage>(room, GLOBAL_CHAT_HISTORY),
    messages: collect<GlobalChatMessage>(room, GLOBAL_CHAT_MESSAGE),
    errors: collect<GlobalChatError>(room, GLOBAL_CHAT_ERROR),
    deleted: collect<GlobalChatDeleted>(room, GLOBAL_CHAT_DELETED),
  };
}

describe('GlobalChatRoom', () => {
  it('rejects a join without a valid token and a banned user', async () => {
    await expect(client.joinOrCreate(GLOBAL_CHAT_ROOM, {})).rejects.toMatchObject({ code: 401 });
    await expect(client.joinOrCreate(GLOBAL_CHAT_ROOM, { token: 'nope' })).rejects.toMatchObject({
      code: 401,
    });
    await expect(
      client.joinOrCreate(GLOBAL_CHAT_ROOM, { token: 'tok-banned' }),
    ).rejects.toMatchObject({ code: 403, message: 'banned' });
    expect(fakeUsers['tok-banned']!.banned).toBe(true);
  });

  it('sends the newest top-level page with reply counts on join', async () => {
    for (let i = 0; i < GLOBAL_CHAT_PAGE_SIZE + 2; i++) stored.push(message(`m${i}`));
    stored[GLOBAL_CHAT_PAGE_SIZE + 1]!.replyCount = 3;
    const amy = await join('tok-amy');
    await until(() => expect(amy.history).toHaveLength(1));
    const page = amy.history[0]!;
    expect(listTopLevel).toHaveBeenCalledWith(GLOBAL_CHAT_PAGE_SIZE);
    expect(page.hasMore).toBe(true);
    expect(page.messages).toHaveLength(GLOBAL_CHAT_PAGE_SIZE);
    expect(page.messages.at(-1)).toMatchObject({
      id: `m${GLOBAL_CHAT_PAGE_SIZE + 1}`,
      replyCount: 3,
    });
  });

  it('a post is stored and broadcast to everyone with the author info', async () => {
    const amy = await join('tok-amy');
    const bob = await join('tok-bob');
    amy.room.send(GLOBAL_CHAT_POST, { body: '  hello\nworld  ' });
    await until(() => expect(bob.messages).toHaveLength(1));
    await until(() => expect(amy.messages).toHaveLength(1));
    expect(bob.messages[0]).toMatchObject({
      parentId: null,
      body: 'hello\nworld',
      createdAt: clock,
      replyCount: 0,
      author: {
        id: 'u-amy',
        displayName: 'Amy',
        avatarId: 'agumon',
        discordAvatarUrl: 'https://cdn.discordapp.com/avatars/d2/amyhash.png?size=128',
      },
    });
    expect(stored).toHaveLength(1);
  });

  it('rejects empty and too long bodies with an error to the sender only', async () => {
    const amy = await join('tok-amy');
    const bob = await join('tok-bob');
    amy.room.send(GLOBAL_CHAT_POST, { body: '   ' });
    await until(() => expect(amy.errors).toHaveLength(1));
    clock += 5000;
    amy.room.send(GLOBAL_CHAT_POST, { body: 'x'.repeat(GLOBAL_CHAT_MAX_LENGTH + 1) });
    await until(() => expect(amy.errors).toHaveLength(2));
    expect(amy.errors.map((e) => e.code)).toEqual(['invalid_body', 'invalid_body']);
    expect(amy.errors[0]!.message).toMatch(/1–500/);
    await settle();
    expect(bob.errors).toEqual([]);
    expect(bob.messages).toEqual([]);
    expect(insertMessage).not.toHaveBeenCalled();
  });

  it('accepts exactly the maximum length', async () => {
    const amy = await join('tok-amy');
    amy.room.send(GLOBAL_CHAT_POST, { body: 'x'.repeat(GLOBAL_CHAT_MAX_LENGTH) });
    await until(() => expect(amy.messages).toHaveLength(1));
  });

  it('rate limits one post per 2 s per user, across tabs', async () => {
    const amy = await join('tok-amy');
    const amy2 = await join('tok-amy');
    const bob = await join('tok-bob');
    amy.room.send(GLOBAL_CHAT_POST, { body: 'one' });
    await until(() => expect(amy.messages).toHaveLength(1));
    clock += 1999;
    amy2.room.send(GLOBAL_CHAT_POST, { body: 'two' });
    await until(() => expect(amy2.errors).toHaveLength(1));
    expect(amy2.errors[0]).toMatchObject({ code: 'rate_limited' });
    // Another user is not affected.
    bob.room.send(GLOBAL_CHAT_POST, { body: 'bob' });
    await until(() => expect(amy.messages).toHaveLength(2));
    clock += 1;
    amy.room.send(GLOBAL_CHAT_POST, { body: 'three' });
    await until(() => expect(amy.messages).toHaveLength(3));
    expect(amy.messages.map((m) => m.body)).toEqual(['one', 'bob', 'three']);
  });

  it('a reply to a top-level message is broadcast with its parent id', async () => {
    stored.push(message('top'));
    const amy = await join('tok-amy');
    const bob = await join('tok-bob');
    amy.room.send(GLOBAL_CHAT_POST, { body: 'reply', parentId: 'top' });
    await until(() => expect(bob.messages).toHaveLength(1));
    expect(bob.messages[0]).toMatchObject({ parentId: 'top', body: 'reply' });
    expect(findMessage).toHaveBeenCalledWith('top');
  });

  it('rejects a reply to a reply and to an unknown message', async () => {
    stored.push(message('top'), message('r1', { parentId: 'top' }));
    const amy = await join('tok-amy');
    amy.room.send(GLOBAL_CHAT_POST, { body: 'nested', parentId: 'r1' });
    await until(() => expect(amy.errors).toHaveLength(1));
    clock += 5000;
    amy.room.send(GLOBAL_CHAT_POST, { body: 'ghost', parentId: 'nope' });
    await until(() => expect(amy.errors).toHaveLength(2));
    expect(amy.errors.map((e) => e.code)).toEqual(['invalid_parent', 'invalid_parent']);
    expect(insertMessage).not.toHaveBeenCalled();
  });

  it('a store failure becomes an error message; the room keeps running', async () => {
    vi.mocked(insertMessage).mockRejectedValueOnce(new Error('db down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const amy = await join('tok-amy');
    amy.room.send(GLOBAL_CHAT_POST, { body: 'lost' });
    await until(() => expect(amy.errors).toHaveLength(1));
    expect(amy.errors[0]).toMatchObject({ code: 'failed' });
    clock += 5000;
    amy.room.send(GLOBAL_CHAT_POST, { body: 'works' });
    await until(() => expect(amy.messages).toHaveLength(1));
    spy.mockRestore();
  });

  describe('delete', () => {
    const AMY = { id: 'u-amy', displayName: 'Amy', avatarId: 'agumon', discordAvatarUrl: null };

    it('the author deletes an own top-level message: broadcast to all, replies cascade', async () => {
      stored.push(
        message('top', { author: AMY, replyCount: 2 }),
        message('r1', { parentId: 'top' }),
        message('r2', { parentId: 'top', author: AMY }),
        message('other'),
      );
      const amy = await join('tok-amy');
      const bob = await join('tok-bob');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'top' });
      await until(() => expect(bob.deleted).toHaveLength(1));
      await until(() => expect(amy.deleted).toHaveLength(1));
      expect(bob.deleted[0]).toEqual({ id: 'top', parentId: null });
      expect(deleteMessage).toHaveBeenCalledWith('top', 'u-amy');
      // The cascade took both replies (also Cat's reply in Amy's thread).
      expect(stored.map((m) => m.id)).toEqual(['other']);
      expect(amy.errors).toEqual([]);
    });

    it('deleting an own reply broadcasts its parent id (clients drop the count)', async () => {
      stored.push(
        message('top', { replyCount: 2 }),
        message('r1', { parentId: 'top', author: AMY }),
        message('r2', { parentId: 'top' }),
      );
      const amy = await join('tok-amy');
      const bob = await join('tok-bob');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'r1' });
      await until(() => expect(bob.deleted).toHaveLength(1));
      expect(bob.deleted[0]).toEqual({ id: 'r1', parentId: 'top' });
      expect(stored.map((m) => m.id)).toEqual(['top', 'r2']);
    });

    it("rejects another user's message with an error to the sender only", async () => {
      stored.push(message('cats'));
      const amy = await join('tok-amy');
      const bob = await join('tok-bob');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'cats' });
      await until(() => expect(amy.errors).toHaveLength(1));
      expect(amy.errors[0]).toEqual({
        code: 'not_allowed',
        message: 'You can only delete your own messages.',
      });
      await settle();
      expect(deleteMessage).not.toHaveBeenCalled();
      expect(stored).toHaveLength(1);
      expect(amy.deleted).toEqual([]);
      expect(bob.deleted).toEqual([]);
      expect(bob.errors).toEqual([]);
    });

    it('rejects an unknown id and a malformed payload', async () => {
      const amy = await join('tok-amy');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'ghost' });
      await until(() => expect(amy.errors).toHaveLength(1));
      clock += 5000;
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 42 });
      await until(() => expect(amy.errors).toHaveLength(2));
      expect(amy.errors.map((e) => e.code)).toEqual(['not_found', 'not_found']);
      expect(deleteMessage).not.toHaveBeenCalled();
      expect(amy.deleted).toEqual([]);
    });

    it('a row gone between check and delete is not_found, no broadcast', async () => {
      stored.push(message('mine', { author: AMY }));
      vi.mocked(deleteMessage).mockResolvedValueOnce(false);
      const amy = await join('tok-amy');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'mine' });
      await until(() => expect(amy.errors).toHaveLength(1));
      expect(amy.errors[0]).toMatchObject({ code: 'not_found' });
      expect(amy.deleted).toEqual([]);
    });

    it('rate limits one delete per second per user', async () => {
      stored.push(message('a', { author: AMY }), message('b', { author: AMY }));
      const amy = await join('tok-amy');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'a' });
      await until(() => expect(amy.deleted).toHaveLength(1));
      clock += 999;
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'b' });
      await until(() => expect(amy.errors).toHaveLength(1));
      expect(amy.errors[0]).toMatchObject({ code: 'delete_rate_limited' });
      clock += 1;
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'b' });
      await until(() => expect(amy.deleted).toHaveLength(2));
    });

    it('a store failure becomes delete_failed; the room keeps running', async () => {
      stored.push(message('a', { author: AMY }));
      vi.mocked(deleteMessage).mockRejectedValueOnce(new Error('db down'));
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const amy = await join('tok-amy');
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'a' });
      await until(() => expect(amy.errors).toHaveLength(1));
      expect(amy.errors[0]).toMatchObject({
        code: 'delete_failed',
        message: 'Message could not be deleted.',
      });
      expect(spy).toHaveBeenCalledWith('global chat: delete failed', expect.any(Error));
      clock += 5000;
      amy.room.send(GLOBAL_CHAT_DELETE, { id: 'a' });
      await until(() => expect(amy.deleted).toHaveLength(1));
      spy.mockRestore();
    });
  });

  it('prunes on create and then on the room clock, with the room time', async () => {
    // `pruneIntervalMs` is 50 ms here (beforeAll); the room exists since the first join.
    await join('tok-amy');
    const before = vi.mocked(pruneChat).mock.calls.length;
    expect(before).toBeGreaterThan(0);
    await until(() => expect(vi.mocked(pruneChat).mock.calls.length).toBeGreaterThan(before + 1));
    expect(vi.mocked(pruneChat).mock.calls.at(-1)).toEqual([clock]);
  });

  it('a failing prune is logged, not thrown', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(pruneChat).mockRejectedValueOnce(new Error('db down'));
    await join('tok-amy');
    await until(() =>
      expect(spy).toHaveBeenCalledWith('global chat: prune failed', expect.any(Error)),
    );
    spy.mockRestore();
  });
});
