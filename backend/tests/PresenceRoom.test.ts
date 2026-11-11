import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  ACCOUNT_BANNED,
  BANNED_CLOSE_CODE,
  FRIENDS_EVENT,
  PRESENCE_MESSAGE,
  PRESENCE_ROOM,
  type FriendsEvent,
  type PresenceMessage,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PresenceRoom } from '../src/rooms/PresenceRoom';
import { releaseRoom, setSeated } from '../src/rooms/inGame';
import { kickBannedUser } from '../src/rooms/banKick';
import { notifyFriendsEvent } from '../src/rooms/presenceNotify';

/*
 * @colyseus/testing is not used: it imports @colyseus/tools, which loads backend/.env into the
 * test process on import (and pulls in @pm2/io). We boot the real Server + WebSocketTransport on a
 * free port instead and connect with the real @colyseus/sdk client. See ADR-020.
 */

// Session validation is mocked: no DB is touched. token → user.
const fakeUsers: Record<
  string,
  { id: string; discordId: string; displayName: string; banned: boolean }
> = {
  'tok-zed': { id: 'u-zed', discordId: 'd1', displayName: 'zed', banned: false },
  'tok-amy': { id: 'u-amy', discordId: 'd2', displayName: 'Amy', banned: false },
  'tok-bob': { id: 'u-bob', discordId: 'd3', displayName: 'bob', banned: false },
  'tok-banned': { id: 'u-ban', discordId: 'd4', displayName: 'Banned', banned: true },
};

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) => {
    const user = fakeUsers[token];
    return user ? { session: { id: `s-${token}` }, user } : null;
  }),
}));

let server: Server;
let client: Client;
const open: ClientRoom[] = [];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

beforeAll(async () => {
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(PRESENCE_ROOM, PresenceRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

afterEach(async () => {
  // leave() on an already-closed room never resolves, so only close what is still open.
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

/** Joins and resolves with the room plus a getter for the latest presence message. */
async function join(token?: string) {
  const messages: PresenceMessage[] = [];
  const room = await client.joinOrCreate(PRESENCE_ROOM, token === undefined ? {} : { token });
  room.onMessage(PRESENCE_MESSAGE, (message: PresenceMessage) => messages.push(message));
  open.push(room);
  return { room, latest: () => messages.at(-1) };
}

/** Waits until the latest presence message satisfies `check`. */
async function until(
  latest: () => PresenceMessage | undefined,
  check: (m: PresenceMessage) => boolean,
) {
  await vi.waitFor(
    () => {
      const message = latest();
      if (!message || !check(message)) throw new Error(`not yet: ${JSON.stringify(message)}`);
    },
    { timeout: 2000, interval: 10 },
  );
  return latest()!;
}

const names = (m: PresenceMessage) => m.users.map((u) => u.displayName);

describe('PresenceRoom', () => {
  it('rejects a join without a token', async () => {
    await expect(client.joinOrCreate(PRESENCE_ROOM, {})).rejects.toMatchObject({
      code: 401,
      message: 'unauthenticated',
    });
  });

  it('rejects a join with an unknown token', async () => {
    await expect(client.joinOrCreate(PRESENCE_ROOM, { token: 'nope' })).rejects.toMatchObject({
      code: 401,
      message: 'unauthenticated',
    });
  });

  it('rejects a banned user', async () => {
    await expect(client.joinOrCreate(PRESENCE_ROOM, { token: 'tok-banned' })).rejects.toMatchObject(
      {
        code: 403,
        message: 'banned',
      },
    );
  });

  it('sends the joining client a presence list containing itself', async () => {
    const amy = await join('tok-amy');
    const message = await until(amy.latest, (m) => m.users.length === 1);
    expect(message.users).toEqual([{ id: 'u-amy', displayName: 'Amy', inGame: false }]);
  });

  it('lists a user with two connections once', async () => {
    const first = await join('tok-amy');
    const second = await join('tok-amy');
    await until(second.latest, (m) => m.users.length === 1);
    expect(first.latest()?.users).toEqual([{ id: 'u-amy', displayName: 'Amy', inGame: false }]);
    // closing one tab keeps the user online
    await second.room.leave();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(first.latest()?.users).toEqual([{ id: 'u-amy', displayName: 'Amy', inGame: false }]);
  });

  it('sorts different users alphabetically, case-insensitive', async () => {
    const zed = await join('tok-zed');
    await join('tok-bob');
    await join('tok-amy');
    const message = await until(zed.latest, (m) => m.users.length === 3);
    expect(names(message)).toEqual(['Amy', 'bob', 'zed']);
  });

  it('removes a user on leave', async () => {
    const amy = await join('tok-amy');
    const bob = await join('tok-bob');
    await until(amy.latest, (m) => m.users.length === 2);
    await bob.room.leave();
    const message = await until(amy.latest, (m) => m.users.length === 1);
    expect(names(message)).toEqual(['Amy']);
  });

  it('updateDisplayName re-broadcasts the sorted list with the new name', async () => {
    const amy = await join('tok-amy');
    await join('tok-bob');
    await until(amy.latest, (m) => m.users.length === 2);
    await matchMaker.remoteRoomCall<PresenceRoom>(amy.room.roomId, 'updateDisplayName', [
      'u-amy',
      'Zora',
    ]);
    const message = await until(amy.latest, (m) => names(m).includes('Zora'));
    expect(message.users).toEqual([
      { id: 'u-bob', displayName: 'bob', inGame: false },
      { id: 'u-amy', displayName: 'Zora', inGame: false },
    ]);
  });

  it('updateDisplayName for an offline user is a no-op', async () => {
    const amy = await join('tok-amy');
    await until(amy.latest, (m) => m.users.length === 1);
    await matchMaker.remoteRoomCall<PresenceRoom>(amy.room.roomId, 'updateDisplayName', [
      'u-nobody',
      'Ghost',
    ]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(names(amy.latest()!)).toEqual(['Amy']);
  });

  it('is not disposed after the last client leaves', async () => {
    const amy = await join('tok-amy');
    const roomId = amy.room.roomId;
    await amy.room.leave();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const rooms = await matchMaker.query({ name: PRESENCE_ROOM });
    expect(rooms.map((r) => r.roomId)).toContain(roomId);
    // and the next join lands in the same room with an empty list plus the newcomer
    const bob = await join('tok-bob');
    expect(bob.room.roomId).toBe(roomId);
    const message = await until(bob.latest, (m) => m.users.length >= 1);
    expect(names(message)).toEqual(['bob']);
  });

  it('friends events reach only the affected user, on every one of their connections', async () => {
    const amy1 = await join('tok-amy');
    const amy2 = await join('tok-amy');
    const bob = await join('tok-bob');
    const got = (room: ClientRoom) => {
      const out: FriendsEvent[] = [];
      room.onMessage(FRIENDS_EVENT, (e: FriendsEvent) => out.push(e));
      return out;
    };
    const [a1, a2, b] = [got(amy1.room), got(amy2.room), got(bob.room)];
    await until(bob.latest, (m) => m.users.length === 2);
    // Through the same path the REST routes use (matchMaker.remoteRoomCall).
    await notifyFriendsEvent('u-amy', { kind: 'request', userId: 'u-bob' });
    await vi.waitFor(() => {
      expect(a1).toEqual([{ kind: 'request', userId: 'u-bob' }]);
      expect(a2).toEqual([{ kind: 'request', userId: 'u-bob' }]);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(b).toEqual([]);
    // An offline user: nothing is sent, nothing fails.
    await notifyFriendsEvent('u-nobody', { kind: 'sync', userId: 'u-amy' });
  });

  it('inGame follows the seat registry and is re-broadcast on change', async () => {
    const amy = await join('tok-amy');
    await join('tok-bob');
    await until(amy.latest, (m) => m.users.length === 2);
    setSeated('game-1', 'u-bob', true);
    let message = await until(amy.latest, (m) => m.users.some((u) => u.inGame));
    expect(message.users).toEqual([
      { id: 'u-amy', displayName: 'Amy', inGame: false },
      { id: 'u-bob', displayName: 'bob', inGame: true },
    ]);
    // A second room seating bob keeps him in game until both released him.
    setSeated('game-2', 'u-bob', true);
    setSeated('game-1', 'u-bob', false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(amy.latest()!.users.find((u) => u.id === 'u-bob')?.inGame).toBe(true);
    releaseRoom('game-2');
    message = await until(amy.latest, (m) => m.users.every((u) => !u.inGame));
    expect(message.users.map((u) => u.inGame)).toEqual([false, false]);
  });

  it('a user who joins while seated is listed as in game', async () => {
    setSeated('game-3', 'u-zed', true);
    const zed = await join('tok-zed');
    const message = await until(zed.latest, (m) => m.users.some((u) => u.id === 'u-zed'));
    expect(message.users.find((u) => u.id === 'u-zed')?.inGame).toBe(true);
    releaseRoom('game-3');
  });

  it('live ban (ADR-083): the banned user is told, closed with BANNED_CLOSE_CODE and unlisted', async () => {
    const amy = await join('tok-amy');
    const amy2 = await join('tok-amy');
    const bob = await join('tok-bob');
    await until(bob.latest, (m) => m.users.length === 2);
    const told: unknown[] = [];
    const codes: number[] = [];
    for (const conn of [amy, amy2]) {
      conn.room.onMessage(ACCOUNT_BANNED, (m: unknown) => told.push(m));
      conn.room.onLeave((code: number) => codes.push(code));
    }
    const bobTold: unknown[] = [];
    bob.room.onMessage(ACCOUNT_BANNED, (m: unknown) => bobTold.push(m));
    await kickBannedUser('u-amy');
    await vi.waitFor(() => expect(codes).toEqual([BANNED_CLOSE_CODE, BANNED_CLOSE_CODE]));
    expect(told).toHaveLength(2);
    const message = await until(bob.latest, (m) => m.users.length === 1);
    expect(message.users.map((u) => u.id)).toEqual(['u-bob']);
    expect(bobTold).toHaveLength(0);
    expect(bob.room.connection.isOpen).toBe(true);
  });
});
