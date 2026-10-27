import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { CHAT_MAX_LENGTH, CHAT_MESSAGE, GAME_ROOM, type ChatMessage } from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GameRoom } from '../src/rooms/GameRoom';

/* Same harness as PresenceRoom.test.ts (ADR-020): real Server + transport, real SDK client. */

const fakeUsers: Record<
  string,
  { id: string; discordId: string; displayName: string; banned: boolean }
> = {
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
  server.define(GAME_ROOM, GameRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

afterEach(async () => {
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

function listen(room: ClientRoom) {
  const messages: ChatMessage[] = [];
  room.onMessage(CHAT_MESSAGE, (message: ChatMessage) => messages.push(message));
  return messages;
}

/** Two players in one fresh room: Amy creates (seat 0), Bob joins by id (seat 1). */
async function pair() {
  const amy = await client.create(GAME_ROOM, { token: 'tok-amy' });
  open.push(amy);
  const bob = await client.joinById(amy.roomId, { token: 'tok-bob' });
  open.push(bob);
  return { amy, bob, amyChat: listen(amy), bobChat: listen(bob) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

describe('GameRoom auth', () => {
  it('rejects a join without a token, with an unknown token and a banned user', async () => {
    await expect(client.create(GAME_ROOM, {})).rejects.toMatchObject({ code: 401 });
    await expect(client.create(GAME_ROOM, { token: 'nope' })).rejects.toMatchObject({ code: 401 });
    await expect(client.create(GAME_ROOM, { token: 'tok-banned' })).rejects.toMatchObject({
      code: 403,
      message: 'banned',
    });
  });

  it('seats at most two clients', async () => {
    const { amy } = await pair();
    await expect(client.joinById(amy.roomId, { token: 'tok-amy' })).rejects.toBeTruthy();
  });
});

describe('GameRoom chat', () => {
  it('broadcasts a valid message to both seats, stamped with seat, server time and id', async () => {
    const { amy, amyChat, bobChat } = await pair();
    const before = Date.now();
    amy.send(CHAT_MESSAGE, { text: '  good game \n' });
    await vi.waitFor(() => expect(bobChat).toHaveLength(1), { timeout: 2000, interval: 10 });
    await vi.waitFor(() => expect(amyChat).toHaveLength(1), { timeout: 2000, interval: 10 });
    const [message] = bobChat;
    expect(message).toMatchObject({ seat: 0, text: 'good game' });
    expect(message!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(message!.at).toBeGreaterThanOrEqual(before);
    expect(message!.at).toBeLessThanOrEqual(Date.now());
    expect(amyChat[0]).toEqual(message);
  });

  it('stamps the second player with seat 1', async () => {
    const { bob, amyChat } = await pair();
    bob.send(CHAT_MESSAGE, { text: 'hi' });
    await vi.waitFor(() => expect(amyChat).toHaveLength(1), { timeout: 2000, interval: 10 });
    expect(amyChat[0]).toMatchObject({ seat: 1, text: 'hi' });
  });

  it('drops empty, whitespace-only, too long and malformed messages', async () => {
    const { amy, amyChat, bobChat } = await pair();
    amy.send(CHAT_MESSAGE, { text: '' });
    amy.send(CHAT_MESSAGE, { text: '   \n ' });
    amy.send(CHAT_MESSAGE, { text: 'x'.repeat(CHAT_MAX_LENGTH + 1) });
    amy.send(CHAT_MESSAGE, { text: 42 });
    amy.send(CHAT_MESSAGE, 'plain string');
    amy.send(CHAT_MESSAGE);
    await settle();
    expect(amyChat).toHaveLength(0);
    expect(bobChat).toHaveLength(0);
    // the limit itself is accepted, and the room still works after the rejects
    amy.send(CHAT_MESSAGE, { text: 'y'.repeat(CHAT_MAX_LENGTH) });
    await vi.waitFor(() => expect(bobChat).toHaveLength(1), { timeout: 2000, interval: 10 });
    expect(bobChat[0]!.text).toHaveLength(CHAT_MAX_LENGTH);
  });
});
