import { Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  DM_DELIVERED,
  DM_ERROR,
  DM_MAX_AGE_MS,
  DM_MAX_LENGTH,
  DM_MESSAGES,
  DM_PENDING,
  DM_QUEUE_MAX,
  DM_SEND,
  PRESENCE_ROOM,
  type DirectMessageBatch,
  type DirectMessageDelivered,
  type DirectMessageError,
  type DirectMessagePending,
  type FriendRelation,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingMessage } from '../src/friends/dmStore';
import { PresenceRoom } from '../src/rooms/PresenceRoom';
import { collect, freePort, settle, until } from './roomHarness';

/*
 * Private chat through the presence room (ADR-079): real Server + transport + SDK client (ADR-020);
 * sessions, the friends relation and the pending queue are mocked in memory (no DB).
 */

vi.mock('../src/auth/session', async () => {
  const { fakeUsers } = await import('./roomHarness');
  return {
    validateSessionToken: vi.fn(async (token: string) => {
      const user = fakeUsers[token];
      return user ? { session: { id: `s-${token}` }, user } : null;
    }),
  };
});

// Friends: Amy ↔ bob are friends; Amy ↔ Cat are friends but Cat blocks Amy in one test.
const relations = new Map<string, FriendRelation>();
const pairKey = (a: string, b: string) => [a, b].sort().join('|');
vi.mock('../src/friends/friendStore', () => ({
  loadRelation: vi.fn(async (me: string, other: string): Promise<FriendRelation> => {
    const stored = relations.get(pairKey(me, other));
    if (!stored) return { friendship: null, iBlocked: false, blockedMe: false };
    return stored;
  }),
}));

// The queue: an in-memory table.
const queue: PendingMessage[] = [];
const prunedAt: number[] = [];
vi.mock('../src/friends/dmStore', async () => {
  const { DM_MAX_AGE_MS } = await import('@drasil/shared');
  return {
    countPending: vi.fn(
      async (from: string, to: string) =>
        queue.filter((m) => m.fromUserId === from && m.toUserId === to).length,
    ),
    insertPending: vi.fn(async (messages: PendingMessage[]) => {
      queue.push(...messages);
    }),
    takePending: vi.fn(async (to: string) => {
      const taken = queue.filter((m) => m.toUserId === to);
      for (const m of taken) queue.splice(queue.indexOf(m), 1);
      return taken;
    }),
    pendingIdsFrom: vi.fn(async (from: string) =>
      queue.filter((m) => m.fromUserId === from).map((m) => m.id),
    ),
    prunePending: vi.fn(async (now: number) => {
      prunedAt.push(now);
      const old = queue.filter((m) => m.createdAt < now - DM_MAX_AGE_MS);
      for (const m of old) queue.splice(queue.indexOf(m), 1);
      return old.length;
    }),
  };
});

let server: Server;
let client: Client;
const open: ClientRoom[] = [];
let clock = Date.UTC(2026, 10, 8, 12, 0, 0);

beforeAll(async () => {
  PresenceRoom.now = () => clock;
  PresenceRoom.dmPruneIntervalMs = 200;
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(PRESENCE_ROOM, PresenceRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

beforeEach(() => {
  // Each test starts a fresh rate-limit window.
  clock += 60_000;
  queue.length = 0;
  relations.clear();
  relations.set(pairKey('u-amy', 'u-bob'), {
    friendship: { requesterId: 'u-amy', status: 'accepted' },
    iBlocked: false,
    blockedMe: false,
  });
  relations.set(pairKey('u-amy', 'u-cat'), {
    friendship: { requesterId: 'u-cat', status: 'accepted' },
    iBlocked: false,
    blockedMe: false,
  });
});

afterEach(async () => {
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
  await settle(30);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function join(token: string) {
  const room = await client.joinOrCreate(PRESENCE_ROOM, { token });
  open.push(room);
  return {
    room,
    messages: collect<DirectMessageBatch>(room, DM_MESSAGES),
    delivered: collect<DirectMessageDelivered>(room, DM_DELIVERED),
    pending: collect<DirectMessagePending>(room, DM_PENDING),
    errors: collect<DirectMessageError>(room, DM_ERROR),
  };
}

const bodies = (batches: DirectMessageBatch[]) =>
  batches.flatMap((b) => b.messages.map((m) => m.body));

describe('PresenceRoom private chat', () => {
  it('relays live to every connection of the friend and echoes to my other tabs', async () => {
    const amy1 = await join('tok-amy');
    const amy2 = await join('tok-amy');
    const bob = await join('tok-bob');
    const cat = await join('tok-cat');
    amy1.room.send(DM_SEND, { to: 'u-bob', body: '  hi bob  ' });
    await until(() => expect(bob.messages).toHaveLength(1));
    const [message] = bob.messages[0]!.messages;
    expect(message).toMatchObject({
      fromUserId: 'u-amy',
      toUserId: 'u-bob',
      body: 'hi bob',
      createdAt: clock,
      queued: false,
    });
    expect(typeof message!.id).toBe('string');
    await until(() => {
      expect(amy1.messages).toEqual([{ messages: [message] }]);
      expect(amy2.messages).toEqual([{ messages: [message] }]);
    });
    await settle();
    expect(cat.messages).toEqual([]);
    expect(queue).toEqual([]);
    expect(amy1.errors).toEqual([]);
  });

  it('queues for an offline friend, delivers on their join, and tells the sender', async () => {
    const amy = await join('tok-amy');
    amy.room.send(DM_SEND, { to: 'u-bob', body: 'are you there?' });
    await until(() => expect(amy.messages).toHaveLength(1));
    expect(amy.messages[0]!.messages[0]).toMatchObject({ body: 'are you there?', queued: true });
    expect(queue).toHaveLength(1);
    const id = queue[0]!.id;

    // A second tab of Amy learns on join that the message still waits.
    const amy2 = await join('tok-amy');
    await until(() => expect(amy2.pending).toEqual([{ ids: [id] }]));

    clock += 1500;
    amy.room.send(DM_SEND, { to: 'u-bob', body: 'second' });
    await until(() => expect(queue).toHaveLength(2));
    const ids = queue.map((m) => m.id);

    const bob = await join('tok-bob');
    await until(() => expect(bodies(bob.messages)).toEqual(['are you there?', 'second']));
    expect(bob.messages[0]!.messages.every((m) => !m.queued)).toBe(true);
    expect(bob.pending).toEqual([{ ids: [] }]);
    await until(() => {
      expect(amy.delivered).toEqual([{ toUserId: 'u-bob', ids }]);
      expect(amy2.delivered).toHaveLength(1);
    });
    expect(queue).toEqual([]);
  });

  it('a sender who was offline during delivery sees nothing pending on the next join', async () => {
    const amy = await join('tok-amy');
    amy.room.send(DM_SEND, { to: 'u-bob', body: 'later' });
    await until(() => expect(queue).toHaveLength(1));
    await amy.room.leave();
    const bob = await join('tok-bob');
    await until(() => expect(bodies(bob.messages)).toEqual(['later']));
    const again = await join('tok-amy');
    await until(() => expect(again.pending).toEqual([{ ids: [] }]));
  });

  it('drops queued messages older than 3 days on delivery, and prunes on the room clock', async () => {
    const old: PendingMessage = {
      id: 'old',
      fromUserId: 'u-cat',
      toUserId: 'u-bob',
      body: 'stale',
      createdAt: clock - DM_MAX_AGE_MS - 1,
    };
    const fresh: PendingMessage = { ...old, id: 'fresh', body: 'fresh', createdAt: clock - 1000 };
    queue.push(old, fresh);
    const cat = await join('tok-cat');
    const bob = await join('tok-bob');
    await until(() => expect(bodies(bob.messages)).toEqual(['fresh']));
    await until(() => expect(cat.delivered).toEqual([{ toUserId: 'u-bob', ids: ['fresh'] }]));
    expect(queue).toEqual([]);

    // The clock prune (interval shortened for the test).
    queue.push({ ...old, toUserId: 'u-nobody' });
    const before = prunedAt.length;
    await until(() => expect(prunedAt.length).toBeGreaterThan(before), 2000);
    await until(() => expect(queue).toEqual([]));
  });

  it('rejects a non-friend and a blocked pair without relaying or queueing', async () => {
    const bob = await join('tok-bob');
    const cat = await join('tok-cat');
    bob.room.send(DM_SEND, { to: 'u-cat', body: 'hello stranger' });
    await until(() =>
      expect(bob.errors).toEqual([
        { code: 'not_friends', to: 'u-cat', message: 'You can only message your friends.' },
      ]),
    );
    relations.set(pairKey('u-amy', 'u-cat'), {
      friendship: { requesterId: 'u-cat', status: 'accepted' },
      iBlocked: false,
      blockedMe: true,
    });
    const amy = await join('tok-amy');
    amy.room.send(DM_SEND, { to: 'u-cat', body: 'hi cat' });
    await until(() => expect(amy.errors.map((e) => e.code)).toEqual(['not_friends']));
    // Offline target too: nothing is queued.
    clock += 2000;
    amy.room.send(DM_SEND, { to: 'u-zed', body: 'who?' });
    await until(() => expect(amy.errors).toHaveLength(2));
    await settle();
    expect(cat.messages).toEqual([]);
    expect(amy.messages).toEqual([]);
    expect(queue).toEqual([]);
  });

  it('rejects bad bodies (empty, too long) with invalid_body', async () => {
    const amy = await join('tok-amy');
    amy.room.send(DM_SEND, { to: 'u-bob', body: '   ' });
    await until(() => expect(amy.errors.map((e) => e.code)).toEqual(['invalid_body']));
    amy.room.send(DM_SEND, { to: 'u-bob', body: 'x'.repeat(DM_MAX_LENGTH + 1) });
    await until(() => expect(amy.errors).toHaveLength(2));
    expect(amy.errors[1]).toMatchObject({ code: 'invalid_body', to: 'u-bob' });
  });

  it('rate limits to one message per second per user, across tabs', async () => {
    const amy1 = await join('tok-amy');
    const amy2 = await join('tok-amy');
    const bob = await join('tok-bob');
    amy1.room.send(DM_SEND, { to: 'u-bob', body: 'one' });
    await until(() => expect(bob.messages).toHaveLength(1));
    clock += 500;
    amy2.room.send(DM_SEND, { to: 'u-bob', body: 'too fast' });
    await until(() => expect(amy2.errors.map((e) => e.code)).toEqual(['rate_limited']));
    clock += 500;
    amy2.room.send(DM_SEND, { to: 'u-bob', body: 'two' });
    await until(() => expect(bodies(bob.messages)).toEqual(['one', 'two']));
  });

  it('caps the queue per pair at DM_QUEUE_MAX', async () => {
    for (let i = 0; i < DM_QUEUE_MAX; i++) {
      queue.push({
        id: `q${i}`,
        fromUserId: 'u-amy',
        toUserId: 'u-bob',
        body: `q${i}`,
        createdAt: clock - 10_000 + i,
      });
    }
    const amy = await join('tok-amy');
    amy.room.send(DM_SEND, { to: 'u-bob', body: 'one too many' });
    await until(() => expect(amy.errors.map((e) => e.code)).toEqual(['queue_full']));
    expect(queue).toHaveLength(DM_QUEUE_MAX);
    // Another pair is unaffected.
    clock += 2000;
    amy.room.send(DM_SEND, { to: 'u-cat', body: 'fine' });
    await until(() => expect(queue).toHaveLength(DM_QUEUE_MAX + 1));
  });
});
