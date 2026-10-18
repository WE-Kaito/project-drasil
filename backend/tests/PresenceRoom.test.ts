import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { PRESENCE_MESSAGE, PRESENCE_ROOM, type PresenceMessage } from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PresenceRoom } from '../src/rooms/PresenceRoom';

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
    expect(message.users).toEqual([{ id: 'u-amy', displayName: 'Amy' }]);
  });

  it('lists a user with two connections once', async () => {
    const first = await join('tok-amy');
    const second = await join('tok-amy');
    await until(second.latest, (m) => m.users.length === 1);
    expect(first.latest()?.users).toEqual([{ id: 'u-amy', displayName: 'Amy' }]);
    // closing one tab keeps the user online
    await second.room.leave();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(first.latest()?.users).toEqual([{ id: 'u-amy', displayName: 'Amy' }]);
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
      { id: 'u-bob', displayName: 'bob' },
      { id: 'u-amy', displayName: 'Zora' },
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
});
