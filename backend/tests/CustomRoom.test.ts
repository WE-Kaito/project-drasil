import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  BANNED_CLOSE_CODE,
  GAME_DECK_PICK,
  GAME_INFO,
  GAME_LOBBY,
  GAME_LOBBY_CLOSED_CODE,
  GAME_LOBBY_KICKED_CODE,
  GAME_ROOM,
  LOBBIES_PER_LEADER,
  LOBBY_INVITE,
  LOBBY_INVITES,
  LOBBY_INVITE_DECLINE,
  PRESENCE_ROOM,
  ROOM_LIST,
  ROOM_LIST_ROOM,
  type DeckPickStatus,
  type GameRoomInfo,
  type LobbyInviteResult,
  type LobbyInvitesMessage,
  type LobbyRequest,
  type LobbyStatus,
  type RoomListMessage,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { kickBannedUser } from '../src/rooms/banKick';
import { GameRoom } from '../src/rooms/GameRoom';
import { PresenceRoom } from '../src/rooms/PresenceRoom';
import { RoomListRoom } from '../src/rooms/RoomListRoom';
import { isSeatedIn, releaseRoom, setSeated } from '../src/rooms/inGame';
import { LobbyInviteRelay } from '../src/rooms/lobbyInviteRelay';
import { clearInvites } from '../src/rooms/lobbyInvites';
import { allLobbies, getLobby } from '../src/rooms/lobbyRegistry';
import { collect, freePort, settle, until } from './roomHarness';

/*
 * Custom rooms (ADR-078): `POST /api/lobbies` → a game room in its lobby stage; the room list
 * room; invites through the presence room. Real Server + SDK clients (ADR-020); sessions, decks,
 * blocks and friendships are fakes.
 */

const extraUsers = {
  'tok-dan': {
    id: 'u-dan',
    discordId: 'd6',
    displayName: 'Dan',
    avatarId: 'guilmon',
    banned: false,
    discordAvatar: null,
    useDiscordAvatar: false,
  },
};

vi.mock('../src/auth/session', async () => {
  const { fakeUsers } = await import('./roomHarness');
  return {
    validateSessionToken: vi.fn(async (token: string) => {
      const user = { ...fakeUsers, ...extraUsers }[token];
      return user
        ? {
            session: { id: `s-${token}`, expiresAt: new Date(Date.now() + 3.6e6) },
            user: { banReason: null, ...user },
          }
        : null;
    }),
  };
});

vi.mock('../src/cards/cardIndex', async () => {
  const { indexCards } = await import('@drasil/shared');
  const index = indexCards([]);
  return { getCardIndex: () => index, getStarterDtos: () => null };
});

vi.mock('../src/rooms/quickPlayDecks', () => {
  // `allowedFormats` as the loader returns them (server-computed, ADR-080).
  type Formats = ('standard' | 'unlimited' | 'highlander' | 'pauper')[];
  const own = (main: string[], allowedFormats: Formats) => ({
    kind: 'mine' as const,
    name: 'Own',
    main,
    egg: ['ST7-01'],
    mainSleeveId: 'default-black',
    eggSleeveId: 'koromon',
    allowedFormats,
    hasCustomCards: main.some((id) => id.startsWith('CUSTOM-')),
  });
  const decks: Record<string, ReturnType<typeof own>> = {
    'mine:ready': own(Array<string>(50).fill('ST7-02'), ['standard', 'unlimited']),
    'mine:incomplete': own(Array<string>(12).fill('ST7-02'), []),
    'mine:pauper': own(Array<string>(50).fill('ST7-03'), ['standard', 'unlimited', 'pauper']),
    // ADR-096: a deck with a custom card plays no format, complete or not.
    'mine:custom': own([...Array<string>(49).fill('ST7-02'), 'CUSTOM-001'], []),
    'mine:custom-short': own([...Array<string>(12).fill('ST7-02'), 'CUSTOM-001'], []),
  };
  return { loadQuickPlayDeck: vi.fn(async (_userId: string, key: string) => decks[key] ?? null) };
});

vi.mock('../src/db/gameResults', () => ({ recordResult: vi.fn(async () => {}) }));

// Blocks `[blocker, blocked]` and accepted friendships (unordered pairs).
const blockPairs: [string, string][] = [];
const friendPairs: [string, string][] = [];
vi.mock('../src/friends/friendStore', () => ({
  blockedEither: vi.fn(async (userId: string) =>
    blockPairs.flatMap(([a, b]) => (a === userId ? [b] : b === userId ? [a] : [])),
  ),
  friendIdsOf: vi.fn(async (userId: string) =>
    friendPairs.flatMap(([a, b]) => (a === userId ? [b] : b === userId ? [a] : [])),
  ),
  loadRelation: vi.fn(async (me: string, other: string) => {
    const friends = friendPairs.some(
      ([a, b]) => (a === me && b === other) || (a === other && b === me),
    );
    return {
      friendship: friends ? { requesterId: me, status: 'accepted' } : null,
      iBlocked: blockPairs.some(([a, b]) => a === me && b === other),
      blockedMe: blockPairs.some(([a, b]) => a === other && b === me),
    };
  }),
}));

const { app } = await import('../src/http/app');

let server: Server;
let client: Client;
const open: ClientRoom[] = [];

beforeAll(async () => {
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(GAME_ROOM, GameRoom);
  server.define(ROOM_LIST_ROOM, RoomListRoom);
  server.define(PRESENCE_ROOM, PresenceRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

afterEach(async () => {
  blockPairs.length = 0;
  friendPairs.length = 0;
  LobbyInviteRelay.ttlMs = 10 * 60 * 1000;
  releaseRoom('other-game');
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
  await settle(30);
  // Lobbies whose leader never joined stay until their abandon timer: close them.
  for (const entry of allLobbies()) {
    await matchMaker.remoteRoomCall(entry.listing.gameId, 'disconnect').catch(() => undefined);
  }
  clearInvites();
  await settle(30);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function createLobby(
  who: 'amy' | 'bob' | 'cat' | 'dan',
  body: unknown = { format: 'standard', visibility: 'public' },
) {
  return app.request('/api/lobbies', {
    method: 'POST',
    headers: { Cookie: `drasil_session=tok-${who}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function newLobby(
  who: 'amy' | 'bob' | 'cat' | 'dan',
  format = 'standard',
  visibility = 'public',
): Promise<string> {
  const res = await createLobby(who, { format, visibility });
  expect(res.status).toBe(201);
  return ((await res.json()) as { gameId: string }).gameId;
}

async function enter(token: string, gameId: string, password?: string) {
  const room = await client.joinById(
    gameId,
    password === undefined ? { token } : { token, password },
  );
  open.push(room);
  const lobby = collect<LobbyStatus>(room, GAME_LOBBY);
  const info = collect<GameRoomInfo>(room, GAME_INFO);
  const pick = collect<DeckPickStatus>(room, GAME_DECK_PICK);
  for (const type of ['rps', 'rematch', 'snapshot', 'inactivity', 'action', 'log', 'chat'])
    room.onMessage(type, () => undefined);
  let leftWith: number | null = null;
  room.onLeave((code) => (leftWith = code));
  const send = (request: LobbyRequest) => room.send(GAME_LOBBY, request);
  return { room, lobby, info, pick, send, leftCode: () => leftWith };
}

async function viewList(token: string) {
  const room = await client.joinOrCreate(ROOM_LIST_ROOM, { token });
  open.push(room);
  return collect<RoomListMessage>(room, ROOM_LIST);
}

async function presence(token: string) {
  const room = await client.joinOrCreate(PRESENCE_ROOM, { token });
  open.push(room);
  room.onMessage('presence', () => undefined);
  room.onMessage('dm_pending', () => undefined);
  room.onMessage('dm', () => undefined);
  const invites = collect<LobbyInvitesMessage>(room, LOBBY_INVITES);
  const results = collect<LobbyInviteResult>(room, LOBBY_INVITE);
  return { room, invites, results };
}

const last = <T>(list: T[]) => list.at(-1)!;
const roles = (status: LobbyStatus) => status.participants.map((p) => `${p.displayName}:${p.role}`);

describe('POST /api/lobbies', () => {
  it('creates a lobby room; rejects bad bodies and a fourth open lobby of the same leader', async () => {
    expect((await createLobby('cat', { format: 'casual', visibility: 'public' })).status).toBe(400);
    expect((await createLobby('cat', { format: 'Pauper', visibility: 'public' })).status).toBe(400);
    expect((await createLobby('cat', { format: 'standard', visibility: 'secret' })).status).toBe(
      400,
    );
    const ids: string[] = [];
    for (let i = 0; i < LOBBIES_PER_LEADER; i++) ids.push(await newLobby('cat'));
    expect((await createLobby('cat')).status).toBe(429);
    expect(new Set(ids).size).toBe(LOBBIES_PER_LEADER);
    // Not listed until the leader is in.
    expect(getLobby(ids[0]!)?.leaderPresent).toBe(false);
    const res = await app.request('/api/lobbies', { method: 'POST' });
    expect(res.status).toBe(401);
  });

  it('a client cannot create a game room itself', async () => {
    await expect(client.create(GAME_ROOM, { token: 'tok-amy' })).rejects.toBeTruthy();
  });
});

describe('lobby stage', () => {
  it('public: leader first, then players while a seat is free, then spectators; default title', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    await until(() => expect(amy.lobby.length).toBeGreaterThan(0));
    expect(last(amy.lobby)).toMatchObject({
      gameId,
      title: "Amy's room",
      leaderId: 'u-amy',
      format: 'standard',
      visibility: 'public',
      started: false,
    });
    const bob = await enter('tok-bob', gameId);
    const cat = await enter('tok-cat', gameId);
    await until(() =>
      expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player', 'Cat:spectator']),
    );
    expect(amy.info).toHaveLength(0); // no seats before the start
    // Cat cannot take a player seat while both are taken; Bob steps aside, then Cat can.
    cat.send({ kind: 'role', role: 'player' });
    await settle();
    expect(roles(last(cat.lobby))).toEqual(['Amy:player', 'bob:player', 'Cat:spectator']);
    bob.send({ kind: 'role', role: 'spectator' });
    cat.send({ kind: 'role', role: 'player' });
    await until(() =>
      expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:spectator', 'Cat:player']),
    );
  });

  it('title and format: only the leader; invalid titles are ignored', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    await until(() => expect(last(bob.lobby).participants).toHaveLength(2));
    bob.send({ kind: 'title', title: 'Hijacked' });
    bob.send({ kind: 'format', format: 'starter' });
    amy.send({ kind: 'title', title: '   ' });
    await settle();
    expect(last(bob.lobby)).toMatchObject({ title: "Amy's room", format: 'standard' });
    amy.send({ kind: 'title', title: '  Friday   night ' });
    amy.send({ kind: 'format', format: 'starter' });
    await until(() =>
      expect(last(bob.lobby)).toMatchObject({ title: 'Friday night', format: 'starter' }),
    );
    expect(getLobby(gameId)?.listing).toMatchObject({ title: 'Friday night', format: 'starter' });
  });

  it('decks: loaded server-side; only the own entry carries the key', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    amy.send({ kind: 'deck', deckKey: 'mine:ready' });
    // An unknown key changes nothing; the newer request wins.
    bob.send({ kind: 'deck', deckKey: 'mine:unknown' });
    await settle();
    bob.send({ kind: 'deck', deckKey: 'mine:incomplete' });
    await until(() => {
      const seen = last(amy.lobby).participants;
      expect(seen[0]).toMatchObject({
        deck: { name: 'Own', eligible: true },
        deckKey: 'mine:ready',
      });
      expect(seen[1]).toMatchObject({ deck: { name: 'Own', eligible: false }, deckKey: null });
    });
    expect(last(bob.lobby).participants[1]!.deckKey).toBe('mine:incomplete');
    expect(last(bob.lobby).participants[0]!.deckKey).toBeNull();
  });

  it('kick: leader only; the kicked user is closed with the kick code and cannot come back', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    const cat = await enter('tok-cat', gameId);
    await until(() => expect(last(amy.lobby).participants).toHaveLength(3));
    bob.send({ kind: 'kick', userId: 'u-cat' });
    amy.send({ kind: 'kick', userId: 'u-amy' });
    await settle();
    expect(last(amy.lobby).participants).toHaveLength(3);
    amy.send({ kind: 'kick', userId: 'u-cat' });
    await until(() => expect(cat.leftCode()).toBe(GAME_LOBBY_KICKED_CODE));
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player']));
    await expect(client.joinById(gameId, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'kicked',
    });
  });

  it('live ban (ADR-083): a banned member is closed with the ban code and leaves the lobby; a banned leader dissolves it', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    const cat = await enter('tok-cat', gameId);
    await until(() => expect(last(amy.lobby).participants).toHaveLength(3));
    await kickBannedUser('u-cat');
    await until(() => expect(cat.leftCode()).toBe(BANNED_CLOSE_CODE));
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player']));
    await kickBannedUser('u-amy');
    await until(() => expect(bob.leftCode()).toBe(GAME_LOBBY_CLOSED_CODE));
    expect(getLobby(gameId)).toBeNull();
  });

  it('a non-leader leaving frees the seat; the leader leaving dissolves the lobby', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    const cat = await enter('tok-cat', gameId);
    await until(() => expect(last(amy.lobby).participants).toHaveLength(3));
    await bob.room.leave();
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'Cat:spectator']));
    // the free seat is listed again
    expect(getLobby(gameId)?.listing.players).toBe(1);
    await amy.room.leave();
    await until(() => expect(cat.leftCode()).toBe(GAME_LOBBY_CLOSED_CODE));
    expect(getLobby(gameId)).toBeNull();
    await until(() => expect(matchMaker.getLocalRoomById(gameId)).toBeUndefined());
  });

  it('start: leader only, Standard needs two eligible decks; then the Quick Play flow', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    const cat = await enter('tok-cat', gameId);
    await until(() => expect(last(amy.lobby).participants).toHaveLength(3));
    amy.send({ kind: 'start' }); // no decks
    amy.send({ kind: 'deck', deckKey: 'mine:ready' });
    bob.send({ kind: 'deck', deckKey: 'mine:incomplete' });
    await until(() => expect(last(amy.lobby).participants[1]!.deck).not.toBeNull());
    amy.send({ kind: 'start' }); // bob's deck is not eligible
    bob.send({ kind: 'deck', deckKey: 'mine:ready' });
    await until(() => expect(last(amy.lobby).participants[1]!.deck?.eligible).toBe(true));
    bob.send({ kind: 'start' }); // not the leader
    await settle();
    expect(last(amy.lobby).started).toBe(false);
    expect(amy.info).toHaveLength(0);

    amy.send({ kind: 'start' });
    await until(() => expect(last(cat.lobby).started).toBe(true));
    await until(() => expect(cat.info.length).toBeGreaterThan(0));
    const info = last(cat.info);
    expect(info.format).toBe('standard');
    expect(info.seats.map((s) => s.userId).sort()).toEqual(['u-amy', 'u-bob']);
    expect(info.seats[0].deckName).toBe('Own');
    expect(info.spectators).toBe(1);
    const game = matchMaker.getLocalRoomById(gameId) as GameRoom;
    expect(game.seatOf(cat.room.sessionId)).toBeNull();
    expect(game.seatOf(amy.room.sessionId)).not.toBeNull();
    expect(isSeatedIn(gameId, 'u-amy')).toBe(true);
    expect(isSeatedIn(gameId, 'u-cat')).toBe(false);
    expect(getLobby(gameId)).toBeNull();
    // Lobby requests are over.
    amy.send({ kind: 'title', title: 'Too late' });
    await settle();
    expect(last(amy.lobby).title).toBe("Amy's room");
    // A public started room: anyone else watches.
    const dan = await enter('tok-dan', gameId);
    await until(() => expect(dan.info.length).toBeGreaterThan(0));
    expect(game.seatOf(dan.room.sessionId)).toBeNull();
    // The leader leaving now dissolves nothing (the game flow's own rules apply).
    await amy.room.leave();
    await settle();
    expect(cat.leftCode()).toBeNull();
  });

  it('custom cards (ADR-096): a custom deck is refused in other formats, allowed in "Unlimited + Custom Cards"', async () => {
    const gameId = await newLobby('amy', 'unlimited');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    amy.send({ kind: 'deck', deckKey: 'mine:ready' });
    bob.send({ kind: 'deck', deckKey: 'mine:custom' }); // refused by the server
    await until(() => expect(last(amy.lobby).participants[0]!.deck?.hasCustomCards).toBe(false));
    await settle();
    expect(last(bob.lobby).participants[1]!.deck).toBeNull();
    bob.send({ kind: 'format', format: 'custom' }); // not the leader: dropped
    await settle();
    expect(last(bob.lobby).format).toBe('unlimited');
    amy.send({ kind: 'format', format: 'custom' });
    await until(() => expect(last(bob.lobby).format).toBe('custom'));
    // Unlimited's rule: a complete deck without custom cards plays here too.
    expect(last(bob.lobby).participants[0]!.deck?.eligible).toBe(true);
    bob.send({ kind: 'deck', deckKey: 'mine:custom' });
    await until(() =>
      expect(last(bob.lobby).participants[1]!.deck).toMatchObject({
        hasCustomCards: true,
        complete: true,
        eligible: true,
      }),
    );
    // Another format: the deck stays chosen but is not eligible; the start is refused.
    for (const format of ['unlimited', 'standard'] as const) {
      amy.send({ kind: 'format', format });
      await until(() => expect(last(bob.lobby).format).toBe(format));
      expect(last(bob.lobby).participants[1]!.deck).toMatchObject({
        hasCustomCards: true,
        eligible: false,
      });
      amy.send({ kind: 'start' });
      await settle();
      expect(last(amy.lobby).started).toBe(false);
    }
    amy.send({ kind: 'format', format: 'custom' });
    await until(() => expect(last(bob.lobby).participants[1]!.deck?.eligible).toBe(true));
    amy.send({ kind: 'start' });
    await until(() => expect(last(bob.lobby).started).toBe(true));
  });

  it('custom cards (ADR-096): an incomplete custom deck may be chosen but blocks the start', async () => {
    const gameId = await newLobby('amy', 'custom');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    amy.send({ kind: 'deck', deckKey: 'mine:ready' });
    bob.send({ kind: 'deck', deckKey: 'mine:custom-short' });
    await until(() =>
      expect(last(amy.lobby).participants[1]!.deck).toMatchObject({
        hasCustomCards: true,
        complete: false,
        eligible: false,
      }),
    );
    amy.send({ kind: 'start' });
    await settle();
    expect(last(amy.lobby).started).toBe(false);
  });

  it('custom cards (ADR-096): POST /api/lobbies takes the format; the old flag does nothing', async () => {
    const res = await createLobby('dan', { format: 'custom', visibility: 'private' });
    expect(res.status).toBe(201);
    const { gameId } = (await res.json()) as { gameId: string };
    const dan = await enter('tok-dan', gameId);
    await until(() => expect(last(dan.lobby).format).toBe('custom'));
    await dan.room.leave();
    // an old client's body
    const old = await createLobby('dan', {
      format: 'standard',
      visibility: 'private',
      customCardsAllowed: true,
    });
    expect(old.status).toBe(201);
    const oldId = ((await old.json()) as { gameId: string }).gameId;
    const again = await enter('tok-dan', oldId);
    await until(() => expect(last(again.lobby).format).toBe('standard'));
    expect(last(again.lobby)).not.toHaveProperty('customCardsAllowed');
    again.send({ kind: 'deck', deckKey: 'mine:custom' });
    await settle();
    expect(last(again.lobby).participants[0]!.deck).toBeNull();
  });

  it('deck formats (ADR-080): a room in every format; the start needs both decks allowed in it', async () => {
    for (const format of ['unlimited', 'highlander', 'pauper']) {
      const id = await newLobby('dan', format, 'private');
      const dan = await enter('tok-dan', id);
      await until(() => expect(last(dan.lobby).format).toBe(format));
      await dan.room.leave();
    }
    const gameId = await newLobby('amy', 'pauper');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    amy.send({ kind: 'deck', deckKey: 'mine:pauper' });
    bob.send({ kind: 'deck', deckKey: 'mine:ready' });
    await until(() => {
      const [a, b] = last(amy.lobby).participants;
      expect(a!.deck).toMatchObject({
        eligible: true,
        allowedFormats: ['standard', 'unlimited', 'pauper'],
      });
      expect(b!.deck).toMatchObject({ eligible: false, allowedFormats: ['standard', 'unlimited'] });
    });
    amy.send({ kind: 'start' }); // bob's deck is not allowed in Pauper: refused by the server
    await settle();
    expect(last(amy.lobby).started).toBe(false);
    // The leader switches to Unlimited: both decks allowed, eligibility follows the format.
    amy.send({ kind: 'format', format: 'unlimited' });
    await until(() => expect(last(amy.lobby).participants[1]!.deck?.eligible).toBe(true));
    amy.room.send(GAME_LOBBY, { kind: 'format', format: 'bogus' }); // dropped
    amy.send({ kind: 'start' });
    await until(() => expect(last(bob.lobby).started).toBe(true));
    await until(() => expect(bob.info.length).toBeGreaterThan(0));
    // A deck format plays like Standard (own decks, no deck pick).
    expect(last(bob.info).format).toBe('standard');
    expect(last(bob.info).seats[0].deckName).toBe('Own');
  });

  it('start in Starter Matchups: no decks needed, the deck-pick stage opens', async () => {
    const gameId = await newLobby('amy', 'starter');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    await until(() => expect(last(amy.lobby).participants).toHaveLength(2));
    amy.send({ kind: 'start' });
    await until(() => expect(bob.pick.length).toBeGreaterThan(0));
    expect(last(bob.pick).resolved).toBeNull();
    await until(() => expect(last(bob.info).format).toBe('starter'));
  });
});

describe('private rooms, blocks and the room list', () => {
  it('private: not listed; only invited users get in (also after the start)', async () => {
    const list = await viewList('tok-dan');
    const gameId = await newLobby('amy', 'standard', 'private');
    await enter('tok-amy', gameId);
    await settle(400);
    expect(last(list).rooms).toEqual([]);
    await expect(client.joinById(gameId, { token: 'tok-dan' })).rejects.toMatchObject({
      code: 403,
      message: 'private',
    });
  });

  it('lists public rooms live, hides full ones and rooms with a blocked participant', async () => {
    blockPairs.push(['u-cat', 'u-dan']); // Cat blocks Dan
    const danList = await viewList('tok-dan');
    const catList = await viewList('tok-cat');
    await until(() => expect(danList.length).toBeGreaterThan(0));
    expect(last(danList).rooms).toEqual([]);
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    await until(() =>
      expect(last(danList).rooms).toEqual([
        {
          gameId,
          title: "Amy's room",
          leaderName: 'Amy',
          format: 'standard',
          players: 1,
          spectators: 0,
          hasPassword: false,
          spectatorsAllowed: true,
        },
      ]),
    );
    const bob = await enter('tok-bob', gameId);
    await until(() => expect(last(danList).rooms).toEqual([])); // full
    bob.send({ kind: 'role', role: 'spectator' });
    await until(() =>
      expect(last(danList).rooms).toMatchObject([{ gameId, players: 1, spectators: 1 }]),
    );
    // Cat joins: Dan (blocked by Cat) no longer sees the room and cannot join it.
    await enter('tok-cat', gameId);
    await until(() => expect(last(danList).rooms).toEqual([]));
    expect(last(catList).rooms).toEqual([]); // full again (Cat took the free seat)
    await expect(client.joinById(gameId, { token: 'tok-dan' })).rejects.toMatchObject({
      code: 403,
      message: 'blocked',
    });
    expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:spectator', 'Cat:player']);
  });
});

describe('room settings (human 2026-11-09): title, password, spectators', () => {
  it('create: title, spectators and password are checked; defaults otherwise', async () => {
    const bad = [
      { format: 'standard', visibility: 'public', title: 'x'.repeat(41) },
      { format: 'standard', visibility: 'public', spectatorsAllowed: 'no' },
      { format: 'standard', visibility: 'public', password: 'x'.repeat(65) },
      { format: 'standard', visibility: 'public', password: 7 },
    ];
    for (const body of bad)
      expect((await createLobby('dan', body)).status, JSON.stringify(body)).toBe(400);
    const res = await createLobby('dan', {
      format: 'highlander',
      visibility: 'public',
      title: '  Friday   night ',
      spectatorsAllowed: false,
      password: '',
    });
    expect(res.status).toBe(201);
    const { gameId } = (await res.json()) as { gameId: string };
    const dan = await enter('tok-dan', gameId);
    await until(() =>
      expect(last(dan.lobby)).toMatchObject({
        title: 'Friday night',
        format: 'highlander',
        spectatorsAllowed: false,
        hasPassword: false,
      }),
    );
  });

  it('password: listed with a lock only; a wrong or missing password is refused, the right one admits', async () => {
    const list = await viewList('tok-cat');
    const res = await createLobby('amy', {
      format: 'standard',
      visibility: 'public',
      password: 'open sesame',
    });
    const { gameId } = (await res.json()) as { gameId: string };
    const amy = await enter('tok-amy', gameId);
    await until(() => expect(last(list).rooms.map((r) => r.gameId)).toContain(gameId));
    const listing = last(list).rooms.find((r) => r.gameId === gameId)!;
    expect(listing.hasPassword).toBe(true);
    // the password never leaves the server: not in the listing, not in the lobby status
    expect(JSON.stringify(last(list))).not.toContain('open sesame');
    expect(JSON.stringify(last(amy.lobby))).not.toContain('open sesame');
    expect(last(amy.lobby).hasPassword).toBe(true);
    await expect(client.joinById(gameId, { token: 'tok-bob' })).rejects.toMatchObject({
      code: 403,
      message: 'password',
    });
    await expect(
      client.joinById(gameId, { token: 'tok-bob', password: 'Open sesame' }),
    ).rejects.toMatchObject({ code: 403, message: 'password' });
    const bob = await enter('tok-bob', gameId, 'open sesame');
    await until(() => expect(roles(last(bob.lobby))).toEqual(['Amy:player', 'bob:player']));
    // admitted now: back in without the password
    await bob.room.leave();
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player']));
    const again = await enter('tok-bob', gameId);
    await until(() => expect(roles(last(again.lobby))).toEqual(['Amy:player', 'bob:player']));
  });

  it('password: an invited friend skips it', async () => {
    friendPairs.push(['u-amy', 'u-cat']);
    const amyP = await presence('tok-amy');
    await presence('tok-cat');
    const res = await createLobby('amy', {
      format: 'standard',
      visibility: 'private',
      password: 'pw',
    });
    const { gameId } = (await res.json()) as { gameId: string };
    await enter('tok-amy', gameId);
    await until(() => expect(getLobby(gameId)?.leaderPresent).toBe(true));
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-cat' });
    await until(() => expect(amyP.results.at(-1)).toEqual({ userId: 'u-cat', error: null }));
    const cat = await enter('tok-cat', gameId);
    await until(() => expect(roles(last(cat.lobby))).toEqual(['Amy:player', 'Cat:player']));
  });

  it('no spectators: a third user is refused, nobody switches to spectator', async () => {
    const res = await createLobby('amy', {
      format: 'standard',
      visibility: 'public',
      spectatorsAllowed: false,
    });
    const { gameId } = (await res.json()) as { gameId: string };
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player']));
    await expect(client.joinById(gameId, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 409,
      message: 'full',
    });
    bob.send({ kind: 'role', role: 'spectator' });
    amy.send({ kind: 'role', role: 'spectator' });
    await settle();
    expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player']);
    // started: no watchers either
    amy.send({ kind: 'deck', deckKey: 'mine:ready' });
    bob.send({ kind: 'deck', deckKey: 'mine:ready' });
    await until(() => expect(last(amy.lobby).participants[1]!.deck?.eligible).toBe(true));
    amy.send({ kind: 'start' });
    await until(() => expect(last(amy.lobby).started).toBe(true));
    await expect(client.joinById(gameId, { token: 'tok-dan' })).rejects.toMatchObject({
      code: 403,
      message: 'no_spectators',
    });
  });
});

describe('editing the room settings in the lobby (human 2026-11-11)', () => {
  it('visibility, spectators, password: leader only, validated, broadcast and listed at once', async () => {
    const danList = await viewList('tok-dan');
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    bob.send({ kind: 'role', role: 'spectator' });
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:spectator']));
    await until(() =>
      expect(last(danList).rooms).toMatchObject([
        { gameId, hasPassword: false, spectatorsAllowed: true },
      ]),
    );
    const before = last(bob.lobby);
    // Not the leader.
    bob.send({ kind: 'visibility', visibility: 'private' });
    bob.send({ kind: 'spectators', spectatorsAllowed: false });
    bob.send({ kind: 'password', password: 'hijack' });
    // Malformed (same rules as `POST /api/lobbies`).
    const bad: unknown[] = [
      { kind: 'visibility', visibility: 'secret' },
      { kind: 'spectators', spectatorsAllowed: 'no' },
      { kind: 'password', password: 'x'.repeat(65) },
      { kind: 'password', password: 7 },
      { kind: 'password' },
    ];
    for (const request of bad) amy.room.send(GAME_LOBBY, request);
    await settle();
    expect(last(bob.lobby)).toEqual(before);
    expect(getLobby(gameId)).toMatchObject({
      visibility: 'public',
      listing: { hasPassword: false, spectatorsAllowed: true },
    });

    amy.send({ kind: 'spectators', spectatorsAllowed: false });
    amy.send({ kind: 'password', password: ' n3w secret ' });
    await until(() =>
      expect(last(bob.lobby)).toMatchObject({ spectatorsAllowed: false, hasPassword: true }),
    );
    await until(() =>
      expect(last(danList).rooms).toMatchObject([
        { gameId, hasPassword: true, spectatorsAllowed: false },
      ]),
    );
    // The password never leaves the server.
    expect(JSON.stringify(last(bob.lobby))).not.toContain('n3w');
    expect(JSON.stringify(last(danList))).not.toContain('n3w');
    // Spectators off: Bob stays a spectator and may still take the free seat.
    expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:spectator']);
    amy.send({ kind: 'visibility', visibility: 'private' });
    await until(() => expect(last(bob.lobby).visibility).toBe('private'));
    await until(() => expect(last(danList).rooms).toEqual([]));
    expect(getLobby(gameId)?.visibility).toBe('private');
    bob.send({ kind: 'role', role: 'player' });
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player']));

    // Back to public, no password, spectators allowed.
    amy.send({ kind: 'visibility', visibility: 'public' });
    amy.send({ kind: 'password', password: null });
    amy.send({ kind: 'spectators', spectatorsAllowed: true });
    await until(() =>
      expect(last(bob.lobby)).toMatchObject({
        visibility: 'public',
        spectatorsAllowed: true,
        hasPassword: false,
      }),
    );
    expect(getLobby(gameId)).toMatchObject({
      visibility: 'public',
      listing: { hasPassword: false, spectatorsAllowed: true },
    });
  });

  it('join effects: newcomers meet the new settings, everyone admitted before stays admitted', async () => {
    const gameId = await newLobby('amy');
    const amy = await enter('tok-amy', gameId);
    const bob = await enter('tok-bob', gameId);
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player', 'bob:player']));
    amy.send({ kind: 'visibility', visibility: 'private' });
    amy.send({ kind: 'password', password: 'pw' });
    await until(() =>
      expect(last(bob.lobby)).toMatchObject({ visibility: 'private', hasPassword: true }),
    );
    // Private: a newcomer needs an invite, even with the password.
    await expect(
      client.joinById(gameId, { token: 'tok-cat', password: 'pw' }),
    ).rejects.toMatchObject({ code: 403, message: 'private' });
    // Bob was in before: back in without an invite or the password.
    await bob.room.leave();
    await until(() => expect(roles(last(amy.lobby))).toEqual(['Amy:player']));
    const bobAgain = await enter('tok-bob', gameId);
    await until(() => expect(roles(last(bobAgain.lobby))).toEqual(['Amy:player', 'bob:player']));
    // Public again: the password applies to newcomers.
    amy.send({ kind: 'visibility', visibility: 'public' });
    await until(() => expect(last(amy.lobby).visibility).toBe('public'));
    await expect(client.joinById(gameId, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'password',
    });
    // A changed password: the old one no longer admits.
    amy.send({ kind: 'password', password: 'pw2' });
    await settle();
    await expect(
      client.joinById(gameId, { token: 'tok-cat', password: 'pw' }),
    ).rejects.toMatchObject({ code: 403, message: 'password' });
    const cat = await enter('tok-cat', gameId, 'pw2');
    await until(() =>
      expect(roles(last(cat.lobby))).toEqual(['Amy:player', 'bob:player', 'Cat:spectator']),
    );
    // Spectators off: Cat stays; a newcomer is refused while both seats are taken.
    amy.send({ kind: 'password', password: '' });
    amy.send({ kind: 'spectators', spectatorsAllowed: false });
    await until(() =>
      expect(last(cat.lobby)).toMatchObject({ spectatorsAllowed: false, hasPassword: false }),
    );
    expect(roles(last(cat.lobby))).toEqual(['Amy:player', 'bob:player', 'Cat:spectator']);
    await expect(client.joinById(gameId, { token: 'tok-dan' })).rejects.toMatchObject({
      code: 409,
      message: 'full',
    });
    // After the start the settings are fixed.
    amy.send({ kind: 'deck', deckKey: 'mine:ready' });
    bobAgain.send({ kind: 'deck', deckKey: 'mine:ready' });
    await until(() => expect(last(amy.lobby).participants[1]!.deck?.eligible).toBe(true));
    amy.send({ kind: 'start' });
    await until(() => expect(last(amy.lobby).started).toBe(true));
    // Spectators off after the start: an earlier member watches again (a fresh join, not a
    // reconnect), a newcomer is still refused (human 2026-11-11).
    await cat.room.leave();
    await settle();
    const catAgain = await enter('tok-cat', gameId);
    expect(
      (matchMaker.getLocalRoomById(gameId) as GameRoom).seatOf(catAgain.room.sessionId),
    ).toBeNull();
    await expect(client.joinById(gameId, { token: 'tok-dan' })).rejects.toMatchObject({
      code: 403,
      message: 'no_spectators',
    });
    amy.send({ kind: 'spectators', spectatorsAllowed: true });
    amy.send({ kind: 'visibility', visibility: 'private' });
    amy.send({ kind: 'password', password: 'late' });
    await settle();
    const game = matchMaker.getLocalRoomById(gameId) as GameRoom;
    expect(game.lobbyStatus(null)).toMatchObject({
      visibility: 'public',
      spectatorsAllowed: false,
      hasPassword: false,
    });
  });
});

describe('invites through the presence room', () => {
  it('a member invites an online friend; joining uses the invite up', async () => {
    friendPairs.push(['u-amy', 'u-bob']);
    const amyP = await presence('tok-amy');
    const bobP = await presence('tok-bob');
    await until(() => expect(bobP.invites).toHaveLength(1)); // join: none pending
    expect(last(bobP.invites).invites).toEqual([]);
    const gameId = await newLobby('amy', 'starter', 'private');
    await enter('tok-amy', gameId);
    await until(() => expect(getLobby(gameId)?.leaderPresent).toBe(true));
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-bob' });
    await until(() => expect(amyP.results).toEqual([{ userId: 'u-bob', error: null }]));
    await until(() => expect(last(bobP.invites).invites).toHaveLength(1));
    expect(last(bobP.invites).invites[0]).toMatchObject({
      gameId,
      title: "Amy's room",
      format: 'starter',
      fromUserId: 'u-amy',
      fromName: 'Amy',
    });
    const bob = await enter('tok-bob', gameId);
    await until(() => expect(roles(last(bob.lobby))).toEqual(['Amy:player', 'bob:player']));
    await until(() => expect(last(bobP.invites).invites).toEqual([]));
  });

  it('rejects: not a friend, blocked, offline, in a running game, not a member, no lobby', async () => {
    friendPairs.push(['u-amy', 'u-bob'], ['u-amy', 'u-cat'], ['u-amy', 'u-dan']);
    blockPairs.push(['u-dan', 'u-amy']);
    const amyP = await presence('tok-amy');
    const bobP = await presence('tok-bob');
    await presence('tok-dan');
    const gameId = await newLobby('amy', 'standard', 'private');
    await enter('tok-amy', gameId);
    await until(() => expect(getLobby(gameId)?.leaderPresent).toBe(true));
    const invite = (userId: string, id = gameId) =>
      amyP.room.send(LOBBY_INVITE, { gameId: id, userId });
    invite('u-cat'); // offline
    invite('u-dan'); // blocks Amy
    setSeated('other-game', 'u-bob', true);
    invite('u-bob'); // in a running game
    invite('u-bob', 'no-such-room');
    bobP.room.send(LOBBY_INVITE, { gameId, userId: 'u-amy' }); // Bob is not in the lobby
    await until(() => expect(amyP.results).toHaveLength(4));
    // The relation loads asynchronously: answers may come in any order.
    expect(amyP.results).toHaveLength(4);
    expect(amyP.results).toEqual(
      expect.arrayContaining([
        { userId: 'u-cat', error: 'offline' },
        { userId: 'u-dan', error: 'blocked' },
        { userId: 'u-bob', error: 'in_game' },
        { userId: 'u-bob', error: 'no_lobby' },
      ]),
    );
    await until(() => expect(bobP.results).toEqual([{ userId: 'u-amy', error: 'not_member' }]));
    releaseRoom('other-game');
    friendPairs.length = 0;
    invite('u-bob');
    await until(() =>
      expect(amyP.results.at(-1)).toEqual({ userId: 'u-bob', error: 'not_friends' }),
    );
  });

  it('expire after the TTL, on decline and when the lobby starts or closes', async () => {
    friendPairs.push(['u-amy', 'u-bob'], ['u-amy', 'u-cat'], ['u-amy', 'u-dan']);
    LobbyInviteRelay.ttlMs = 150;
    const amyP = await presence('tok-amy');
    const bobP = await presence('tok-bob');
    const catP = await presence('tok-cat');
    const danP = await presence('tok-dan');
    const gameId = await newLobby('amy', 'starter', 'private');
    const amy = await enter('tok-amy', gameId);
    await until(() => expect(getLobby(gameId)?.leaderPresent).toBe(true));
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-bob' });
    await until(() => expect(amyP.results).toEqual([{ userId: 'u-bob', error: null }]));
    await until(() => expect(last(bobP.invites).invites).toHaveLength(1));
    await until(() => expect(last(bobP.invites).invites).toEqual([]), 2000); // TTL
    await expect(client.joinById(gameId, { token: 'tok-bob' })).rejects.toMatchObject({
      code: 403,
    });

    LobbyInviteRelay.ttlMs = 60_000;
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-bob' });
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-cat' });
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-dan' });
    await until(() => expect(last(catP.invites).invites).toHaveLength(1));
    await until(() => expect(last(danP.invites).invites).toHaveLength(1));
    await until(() => expect(last(bobP.invites).invites).toHaveLength(1));
    // Dan declines.
    danP.room.send(LOBBY_INVITE_DECLINE, { inviteId: last(danP.invites).invites[0]!.id });
    await until(() => expect(last(danP.invites).invites).toEqual([]));
    // Bob accepts; the start drops Cat's invite.
    await enter('tok-bob', gameId);
    await until(() => expect(getLobby(gameId)?.listing.players).toBe(2));
    amy.send({ kind: 'start' });
    await until(() => expect(last(catP.invites).invites).toEqual([]));
    // After the start a private room still refuses outsiders.
    await expect(client.joinById(gameId, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'private',
    });
  });

  it('a dissolved lobby takes its invites along', async () => {
    friendPairs.push(['u-amy', 'u-bob']);
    const amyP = await presence('tok-amy');
    const bobP = await presence('tok-bob');
    const gameId = await newLobby('amy', 'standard', 'private');
    const amy = await enter('tok-amy', gameId);
    await until(() => expect(getLobby(gameId)?.leaderPresent).toBe(true));
    amyP.room.send(LOBBY_INVITE, { gameId, userId: 'u-bob' });
    await until(() => expect(last(bobP.invites).invites).toHaveLength(1));
    await amy.room.leave();
    await until(() => expect(last(bobP.invites).invites).toEqual([]));
  });
});
