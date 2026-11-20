import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  CHAT_MESSAGE,
  GAME_ACTION,
  GAME_INFO,
  GAME_LOBBY,
  GAME_MULLIGAN,
  GAME_ROOM,
  GAME_RPS,
  GAME_SNAPSHOT,
  GAME_SPECTATE,
  GAME_SPECTATOR_CHAT,
  ROOM_LIST,
  ROOM_LIST_ROOM,
  applySpectatorPatch,
  type ChatMessage,
  type GameRoomInfo,
  type GameSnapshot,
  type GameState,
  type LobbyRequest,
  type LobbyStatus,
  type RoomListMessage,
  type Seat,
  type ServerAction,
  type SpectatorChatMessage,
  type SpectatorUpdate,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerGameSetup, type GameSetupPlayer } from '../src/rooms/gameSetups';
import { GameRoom } from '../src/rooms/GameRoom';
import { RoomListRoom } from '../src/rooms/RoomListRoom';
import { allGames, allLobbies } from '../src/rooms/lobbyRegistry';
import { addInvite, clearInvites } from '../src/rooms/lobbyInvites';
import { collect, freePort, settle, until } from './roomHarness';

/*
 * Spectators (human 2026-11-09, ADR-081): who may watch, the redacted stream (no hidden card
 * identity on a spectator's wire), the spectators' chat, the ghost list, the Spectate list.
 * Real Server + SDK clients (ADR-020); sessions, decks, blocks and friendships are fakes.
 */

vi.mock('../src/auth/session', async () => {
  const { fakeUsers } = await import('./roomHarness');
  return {
    validateSessionToken: vi.fn(async (token: string) => {
      const dan = {
        id: 'u-dan',
        discordId: 'd6',
        displayName: 'Dan',
        avatarId: 'guilmon',
        banned: false,
        discordAvatar: null,
        useDiscordAvatar: false,
      };
      const user = { ...fakeUsers, 'tok-dan': dan }[token];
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

/** Every main-deck card has its own id, so a leak names a card. */
const SECRET_MAIN = Array.from({ length: 50 }, (_, i) => `SECRET-${String(i).padStart(2, '0')}`);
const SECRET_EGG = ['SECRET-EGG-1', 'SECRET-EGG-2'];

vi.mock('../src/rooms/quickPlayDecks', () => ({
  loadQuickPlayDeck: vi.fn(async () => ({
    kind: 'mine' as const,
    name: 'Own',
    main: Array.from({ length: 50 }, (_, i) => `SECRET-${String(i).padStart(2, '0')}`),
    egg: ['SECRET-EGG-1', 'SECRET-EGG-2'],
    mainSleeveId: 'default',
    eggSleeveId: 'default',
    allowedFormats: ['standard', 'unlimited'],
    hasCustomCards: false,
  })),
}));

vi.mock('../src/db/gameResults', () => ({ recordResult: vi.fn(async () => {}) }));

const rel = vi.hoisted(() => ({
  blockPairs: [] as [string, string][],
  friendPairs: [] as [string, string][],
}));
vi.mock('../src/friends/friendStore', () => {
  const others = (pairs: [string, string][], id: string) =>
    pairs.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
  return {
    blockedEither: vi.fn(async (id: string) => others(rel.blockPairs, id)),
    friendIdsOf: vi.fn(async (id: string) => others(rel.friendPairs, id)),
    loadRelation: vi.fn(async (me: string, other: string) => ({
      friendship: others(rel.friendPairs, me).includes(other)
        ? { requesterId: me, status: 'accepted' }
        : null,
      iBlocked: rel.blockPairs.some(([a, b]) => a === me && b === other),
      blockedMe: rel.blockPairs.some(([a, b]) => a === other && b === me),
    })),
  };
});

const { app } = await import('../src/http/app');

let server: Server;
let client: Client;
const open: ClientRoom[] = [];

beforeAll(async () => {
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(GAME_ROOM, GameRoom);
  server.define(ROOM_LIST_ROOM, RoomListRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

afterEach(async () => {
  rel.blockPairs.length = 0;
  rel.friendPairs.length = 0;
  GameRoom.reconnectSeconds = 120;
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
  await settle(30);
  for (const id of [
    ...allLobbies().map((e) => e.listing.gameId),
    ...allGames().map((g) => g.listing.gameId),
  ])
    await matchMaker.remoteRoomCall(id, 'disconnect').catch(() => undefined);
  clearInvites();
  await settle(30);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

const player = (userId: string, displayName: string): GameSetupPlayer => ({
  userId,
  displayName,
  avatarId: 'agumon',
  discordAvatarUrl: null,
  deck: {
    kind: 'mine',
    name: `${displayName}'s deck`,
    main: SECRET_MAIN,
    egg: SECRET_EGG,
    mainSleeveId: 'default',
    eggSleeveId: 'default',
    allowedFormats: ['standard', 'unlimited'],
    hasCustomCards: false,
  },
});

/** A Quick Play game of Amy and bob (seats in random order). */
async function quickPlayGame() {
  const setupId = registerGameSetup({
    format: 'standard',
    players: [player('u-amy', 'Amy'), player('u-bob', 'bob')],
  });
  return (await matchMaker.createRoom(GAME_ROOM, { setupId })).roomId;
}

const localRoom = (gameId: string) => matchMaker.getLocalRoomById(gameId) as GameRoom;

/** Everything one connection receives, kept raw so the leak checks see the whole wire. */
async function join(gameId: string, token: string, password?: string) {
  const room = await client.joinById(
    gameId,
    password === undefined ? { token } : { token, password },
  );
  open.push(room);
  const wire: unknown[] = [];
  const keep = <T>(type: string) => {
    const list: T[] = [];
    room.onMessage(type, (message: T) => {
      list.push(message);
      wire.push(message);
    });
    return list;
  };
  const j = {
    room,
    wire,
    info: keep<GameRoomInfo>(GAME_INFO),
    snapshots: keep<GameSnapshot>(GAME_SNAPSHOT),
    actions: keep<ServerAction>(GAME_ACTION),
    updates: keep<SpectatorUpdate>(GAME_SPECTATE),
    chat: keep<ChatMessage>(CHAT_MESSAGE),
    spectatorChat: keep<SpectatorChatMessage>(GAME_SPECTATOR_CHAT),
  };
  for (const type of ['rps', 'rematch', 'inactivity', 'log', 'deckPick', 'lobby'])
    room.onMessage(type, (message: unknown) => wire.push(message));
  return j;
}

/** Amy and bob seated and connected; their seats. */
async function seated(gameId: string) {
  const a = await join(gameId, 'tok-amy');
  const b = await join(gameId, 'tok-bob');
  await until(() => expect(a.info.at(-1)?.seats.every((s) => s.connected)).toBe(true));
  const seatA: Seat = a.info.at(-1)!.seats[0].userId === 'u-amy' ? 0 : 1;
  return { a, b, seatA, seatB: (seatA === 0 ? 1 : 0) as Seat };
}

/** Rock-paper-scissors (Amy wins) and both mulligans "no": the game runs, Amy's turn. */
async function start(p: Awaited<ReturnType<typeof seated>>) {
  p.a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
  p.b.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
  await until(() => expect(p.a.actions).toHaveLength(8));
  p.a.room.send(GAME_MULLIGAN, { wanted: false });
  p.b.room.send(GAME_MULLIGAN, { wanted: false });
  await until(() => expect(p.a.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 3 }));
}

/** Secret card ids anywhere on a wire. */
const secrets = (wire: unknown) => JSON.stringify(wire).match(/SECRET-[A-Z0-9-]+/g) ?? [];

/** The spectator's own copy of the game: its last snapshot plus the updates after it. */
function rebuilt(j: Awaited<ReturnType<typeof join>>): GameState {
  const snap = j.snapshots.at(-1)!;
  return j.updates
    .filter((u) => u.seq > snap.seq)
    .reduce((state, u) => applySpectatorPatch(state, u.patch), snap.state);
}

describe('who may spectate (ADR-081)', () => {
  it('Quick Play: anyone else watches; a block with either player refuses the join', async () => {
    const gameId = await quickPlayGame();
    await seated(gameId);
    rel.blockPairs.push(['u-bob', 'u-cat']);
    await expect(client.joinById(gameId, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'blocked',
    });
    rel.blockPairs.length = 0;
    rel.blockPairs.push(['u-cat', 'u-amy']);
    await expect(client.joinById(gameId, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'blocked',
    });
    rel.blockPairs.length = 0;
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    expect(localRoom(gameId).seatOf(cat.room.sessionId)).toBeNull();
  });

  it('custom rooms: no spectators, private and password rooms refuse; friends skip the password', async () => {
    const custom = async (body: Record<string, unknown>) => {
      const res = await app.request('/api/lobbies', {
        method: 'POST',
        headers: { Cookie: 'drasil_session=tok-amy', 'content-type': 'application/json' },
        body: JSON.stringify({ format: 'standard', visibility: 'public', ...body }),
      });
      const { gameId } = (await res.json()) as { gameId: string };
      // bob is invited (private rooms admit invited users only)
      addInvite('u-bob', {
        gameId,
        title: 'room',
        format: 'standard',
        fromUserId: 'u-amy',
        fromName: 'Amy',
        fromAvatarId: 'agumon',
        fromDiscordAvatarUrl: null,
        expiresAt: Date.now() + 60_000,
      });
      const a = await join(gameId, 'tok-amy', body.password as string | undefined);
      const b = await join(gameId, 'tok-bob', body.password as string | undefined);
      const lobby = collect<LobbyStatus>(a.room, GAME_LOBBY);
      for (const j of [a, b])
        j.room.send(GAME_LOBBY, { kind: 'deck', deckKey: 'mine:x' } satisfies LobbyRequest);
      await until(() => expect(lobby.at(-1)?.participants.every((p) => p.deck)).toBe(true));
      a.room.send(GAME_LOBBY, { kind: 'start' } satisfies LobbyRequest);
      await until(() => expect(a.info.length).toBeGreaterThan(0));
      return gameId;
    };
    const closed = await custom({ spectatorsAllowed: false });
    await expect(client.joinById(closed, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'no_spectators',
    });
    const hidden = await custom({ visibility: 'private' });
    await expect(client.joinById(hidden, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'private',
    });
    const locked = await custom({ password: 'pw' });
    await expect(client.joinById(locked, { token: 'tok-cat' })).rejects.toMatchObject({
      code: 403,
      message: 'password',
    });
    await expect(
      client.joinById(locked, { token: 'tok-cat', password: 'nope' }),
    ).rejects.toMatchObject({ code: 403, message: 'password' });
    const withPassword = await join(locked, 'tok-cat', 'pw');
    await until(() => expect(withPassword.snapshots).toHaveLength(1));
    // a friend of a player needs none
    const lockedAgain = await custom({ password: 'pw2' });
    rel.friendPairs.push(['u-cat', 'u-bob']);
    const friend = await join(lockedAgain, 'tok-cat');
    await until(() => expect(friend.snapshots).toHaveLength(1));
  });
});

describe('redacted stream (ADR-081)', () => {
  it('no hidden card id reaches a spectator in snapshots or updates; a card played face up does', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    // watching from before the start burst: the setup action must not leak the deck lists
    const cat = await join(gameId, 'tok-cat');
    await start(p);
    await until(() => expect(cat.updates.at(-1)?.action).toMatchObject({ type: 'setBootStage' }));
    expect(cat.actions).toHaveLength(0);
    expect(secrets(cat.wire)).toEqual([]);
    // the players get everything (unchanged)
    expect(secrets(p.a.wire).length).toBeGreaterThan(0);

    // a late spectator: the redacted snapshot names nothing either
    const dan = await join(gameId, 'tok-dan');
    await until(() => expect(dan.snapshots).toHaveLength(1));
    expect(secrets(dan.wire)).toEqual([]);
    expect(dan.snapshots[0]!.state.players[p.seatA].hand).toHaveLength(5);
    expect(dan.snapshots[0]!.state.players[p.seatA].hand.every((c) => c.cardId === 'HIDDEN')).toBe(
      true,
    );

    // Amy plays a hand card face up: exactly that card becomes visible to spectators
    const full = localRoom(gameId).snapshot().state;
    const played = full.players[p.seatA].hand[0]!;
    p.a.room.send(GAME_ACTION, {
      type: 'moveCard',
      seat: p.seatA,
      uid: played.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    // and draws one (face down: stays hidden)
    p.a.room.send(GAME_ACTION, { type: 'draw', seat: p.seatA });
    await until(() => expect(cat.updates.at(-1)?.action.type).toBe('draw'));
    await until(() => expect(dan.updates.at(-1)?.action.type).toBe('draw'));
    expect([...new Set(secrets(cat.wire))]).toEqual([played.cardId]);
    expect([...new Set(secrets(dan.wire))]).toEqual([played.cardId]);
    // the spectator's copy matches a fresh redacted snapshot
    expect(rebuilt(dan)).toEqual(localRoom(gameId).spectatorSnapshot().state);
    expect(rebuilt(dan).players[p.seatA].battleArea[0]!.cards[0]!.cardId).toBe(played.cardId);
  });

  it('a shuffle renews the spectators’ deck uids; the players keep theirs', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    await start(p);
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    const before = cat.snapshots[0]!.state.players[p.seatA].deck.map((c) => c.uid);
    p.a.room.send(GAME_ACTION, { type: 'shuffle', seat: p.seatA, zone: 'deck' });
    await until(() => expect(cat.updates.at(-1)?.action.type).toBe('shuffle'));
    const update = cat.updates.at(-1)!;
    expect(update.action).toMatchObject({ order: [] });
    const after = rebuilt(cat).players[p.seatA].deck.map((c) => c.uid);
    expect(after).toHaveLength(before.length);
    expect(after.filter((uid) => before.includes(uid))).toEqual([]);
    const real = localRoom(gameId)
      .snapshot()
      .state.players[p.seatA].deck.map((c) => c.uid);
    expect(after.filter((uid) => real.includes(uid))).toEqual([]);
    expect(secrets(cat.wire)).toEqual([]);
  });

  it('a spectator reconnects and gets a fresh redacted snapshot', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    await start(p);
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    cat.room.reconnection.enabled = false;
    const token = cat.room.reconnectionToken;
    cat.room.connection.close(4999);
    await settle();
    const back = await client.reconnect(token);
    open.push(back);
    const snaps = collect<GameSnapshot>(back, GAME_SNAPSHOT);
    back.send(GAME_SNAPSHOT);
    await until(() => expect(snaps.length).toBeGreaterThan(0));
    expect(localRoom(gameId).seatOf(back.sessionId)).toBeNull();
    expect(secrets(snaps)).toEqual([]);
    expect(snaps.at(-1)!.seq).toBe(localRoom(gameId).snapshot().seq);
  });
});

describe('spectators’ chat, ghost list, game logic (ADR-081)', () => {
  it('spectator chat goes to spectators only; players’ chat reaches spectators, who cannot post there', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    const cat = await join(gameId, 'tok-cat');
    const dan = await join(gameId, 'tok-dan');
    await until(() => expect(dan.snapshots).toHaveLength(1));
    cat.room.send(GAME_SPECTATOR_CHAT, { text: 'go Amy' });
    p.a.room.send(GAME_SPECTATOR_CHAT, { text: 'players cannot' });
    cat.room.send(CHAT_MESSAGE, { text: 'not here' });
    p.b.room.send(CHAT_MESSAGE, { text: 'gl hf' });
    await until(() => expect(dan.spectatorChat).toHaveLength(1));
    await until(() => expect(cat.chat).toHaveLength(1));
    await settle();
    expect(dan.spectatorChat[0]).toMatchObject({
      userId: 'u-cat',
      displayName: 'Cat',
      text: 'go Amy',
    });
    expect(cat.spectatorChat.map((m) => m.text)).toEqual(['go Amy']);
    expect(p.a.spectatorChat).toEqual([]);
    expect(p.b.spectatorChat).toEqual([]);
    expect(p.a.chat.map((m) => m.text)).toEqual(['gl hf']);
    expect(cat.chat.map((m) => m.text)).toEqual(['gl hf']);
    // history: spectators get it in their snapshot, players never
    const snapCat = localRoom(gameId).spectatorSnapshot();
    expect(snapCat.spectatorChat?.map((m) => m.text)).toEqual(['go Amy']);
    p.a.room.send(GAME_SNAPSHOT);
    await until(() => expect(p.a.snapshots.length).toBeGreaterThan(1));
    expect(p.a.snapshots.at(-1)!.spectatorChat).toBeUndefined();
    expect(JSON.stringify(p.a.wire)).not.toContain('go Amy');
  });

  it('the ghost count and list follow joins and leaves (one entry per user)', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    const cat = await join(gameId, 'tok-cat');
    const catAgain = await join(gameId, 'tok-cat');
    const dan = await join(gameId, 'tok-dan');
    await until(() => expect(p.a.info.at(-1)?.spectators).toBe(2));
    expect(p.a.info.at(-1)!.spectatorList).toEqual([
      { userId: 'u-cat', displayName: 'Cat', avatarId: 'patamon', discordAvatarUrl: null },
      expect.objectContaining({ userId: 'u-dan', displayName: 'Dan' }),
    ]);
    await dan.room.leave();
    await cat.room.leave();
    await until(() =>
      expect(p.b.info.at(-1)?.spectatorList.map((s) => s.userId)).toEqual(['u-cat']),
    );
    await catAgain.room.leave();
    await until(() => expect(p.b.info.at(-1)?.spectators).toBe(0));
  });

  it('spectators count for nothing: their leave forfeits nothing, their actions are dropped', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    await start(p);
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    const seq = localRoom(gameId).snapshot().seq;
    cat.room.send(GAME_ACTION, { type: 'surrender', seat: p.seatA });
    cat.room.send(GAME_ACTION, { type: 'setMemory', seat: p.seatB, value: 5 });
    await cat.room.leave();
    await settle();
    const state = localRoom(gameId).snapshot();
    expect(state.seq).toBe(seq);
    expect(state.state.result).toBeNull();
  });
});

describe('log timestamps and report transcripts (ADR-084)', () => {
  type Transcript = Awaited<ReturnType<GameRoom['reportTranscript']>>;
  const transcript = (gameId: string, userId: string, kind: 'game' | 'spectatorChat') =>
    matchMaker.remoteRoomCall(gameId, 'reportTranscript', [userId, kind]) as Promise<Transcript>;

  it('every committed action and log line carries the room time (players, spectators, history)', async () => {
    const now = vi.spyOn(GameRoom, 'now').mockReturnValue(Date.UTC(2026, 10, 11, 12, 0, 0));
    try {
      const gameId = await quickPlayGame();
      const p = await seated(gameId);
      const cat = await join(gameId, 'tok-cat');
      await start(p);
      now.mockReturnValue(Date.UTC(2026, 10, 11, 12, 5, 0));
      p.a.room.send(GAME_ACTION, { type: 'setMemory', seat: p.seatA, value: 2 });
      await until(() => expect(p.a.actions.at(-1)).toMatchObject({ type: 'setMemory' }));
      await until(() => expect(cat.updates.at(-1)?.entry).toMatchObject({ kind: 'memory' }));
      expect(p.a.actions.at(-1)!.at).toBe(Date.UTC(2026, 10, 11, 12, 5, 0));
      expect(cat.updates.at(-1)!.at).toBe(Date.UTC(2026, 10, 11, 12, 5, 0));
      const log = localRoom(gameId).snapshot().log;
      // starting player, boot stages, both mulligans "no", memory (setup and the deals are
      // silent, revision 2026-11-11)
      expect(log.map((l) => l.entry.kind)).toContain('startingPlayer');
      expect(log.map((l) => l.entry.kind)).not.toContain('deckReady');
      expect(log.every((l) => typeof l.at === 'number')).toBe(true);
      expect(log.at(-1)).toMatchObject({
        entry: { kind: 'memory' },
        at: Date.UTC(2026, 10, 11, 12, 5, 0),
      });
      expect(localRoom(gameId).spectatorSnapshot().log.at(-1)!.at).toBe(
        Date.UTC(2026, 10, 11, 12, 5, 0),
      );
    } finally {
      now.mockRestore();
    }
  });

  it('game transcript: seats only, players chat + full unredacted log, never the spectator chat', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    const cat = await join(gameId, 'tok-cat');
    await start(p);
    // a hidden move: hand → deck bottom (the other seat and spectators see "❔")
    const uid = localRoom(gameId).snapshot().state.players[p.seatA].hand[0]!.uid;
    p.a.room.send(GAME_ACTION, {
      type: 'moveCard',
      seat: p.seatA,
      uid,
      to: { kind: 'pile', zone: 'deck', position: 'bottom' },
    });
    await until(() => expect(cat.updates.at(-1)?.entry).toMatchObject({ kind: 'move' }));
    expect(JSON.stringify(cat.updates.at(-1))).not.toMatch(/SECRET-/);
    p.b.room.send(CHAT_MESSAGE, { text: 'gl hf' });
    cat.room.send(GAME_SPECTATOR_CHAT, { text: 'spectator words' });
    await until(() => expect(cat.spectatorChat).toHaveLength(1));
    await until(() => expect(p.a.chat).toHaveLength(1));
    const t = await transcript(gameId, 'u-amy', 'game');
    expect(t.ok).toBe(true);
    if (!t.ok || t.data.kind !== 'game') throw new Error('no game transcript');
    expect(t.data.chat.map((m) => m.text)).toEqual(['gl hf']);
    expect(t.data.log.length).toBeGreaterThan(5);
    // unredacted: the hidden starting hand is named (admins only)
    expect(JSON.stringify(t.data.log)).toMatch(/SECRET-/);
    expect(JSON.stringify(t.data)).not.toContain('spectator words');
    expect(await transcript(gameId, 'u-cat', 'game')).toEqual({ ok: false, reason: 'not_member' });
    expect(await transcript(gameId, 'u-nobody', 'game')).toEqual({
      ok: false,
      reason: 'not_member',
    });
  });

  it('spectator chat transcript: spectators (also after leaving) only, the spectator chat only', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    p.a.room.send(CHAT_MESSAGE, { text: 'players words' });
    cat.room.send(GAME_SPECTATOR_CHAT, { text: 'hello watchers' });
    await until(() => expect(cat.spectatorChat).toHaveLength(1));
    const t = await transcript(gameId, 'u-cat', 'spectatorChat');
    if (!t.ok || t.data.kind !== 'spectatorChat') throw new Error('no spectator transcript');
    expect(t.data.messages.map((m) => m.text)).toEqual(['hello watchers']);
    expect(JSON.stringify(t.data)).not.toContain('players words');
    expect('log' in t.data).toBe(false);
    // a seat is no spectator; a stranger never was one
    expect(await transcript(gameId, 'u-amy', 'spectatorChat')).toEqual({
      ok: false,
      reason: 'not_member',
    });
    expect(await transcript(gameId, 'u-nobody', 'spectatorChat')).toMatchObject({ ok: false });
    // still a spectator of this game after leaving
    await cat.room.leave();
    await settle();
    expect(await transcript(gameId, 'u-cat', 'spectatorChat')).toMatchObject({ ok: true });
  });
});

describe('Spectate list (ADR-081)', () => {
  it('lists running Quick Play games with both players; blocks hide them; seats and counts live', async () => {
    const gameId = await quickPlayGame();
    const p = await seated(gameId);
    const room = await client.joinOrCreate(ROOM_LIST_ROOM, { token: 'tok-cat' });
    open.push(room);
    const lists = collect<RoomListMessage>(room, ROOM_LIST);
    await until(() => expect(lists.at(-1)?.games.map((g) => g.gameId)).toContain(gameId));
    const listing = lists.at(-1)!.games.find((g) => g.gameId === gameId)!;
    expect(listing).toMatchObject({
      title: null,
      format: 'standard',
      hasPassword: false,
      spectators: 0,
    });
    expect(listing.players.map((x) => x.userId).sort()).toEqual(['u-amy', 'u-bob']);
    // a spectator joins: the count follows
    await join(gameId, 'tok-dan');
    await until(() =>
      expect(lists.at(-1)?.games.find((g) => g.gameId === gameId)?.spectators).toBe(1),
    );
    // a player's own list does not offer their game; a blocked viewer does not see it
    const amyList = collect<RoomListMessage>(
      await client
        .joinOrCreate(ROOM_LIST_ROOM, { token: 'tok-amy' })
        .then((r) => (open.push(r), r)),
      ROOM_LIST,
    );
    rel.blockPairs.push(['u-bob', 'u-dan']);
    const danList = collect<RoomListMessage>(
      await client
        .joinOrCreate(ROOM_LIST_ROOM, { token: 'tok-dan' })
        .then((r) => (open.push(r), r)),
      ROOM_LIST,
    );
    await until(() => expect(amyList.length).toBeGreaterThan(0));
    await until(() => expect(danList.length).toBeGreaterThan(0));
    expect(amyList.at(-1)!.games.map((g) => g.gameId)).not.toContain(gameId);
    expect(danList.at(-1)!.games.map((g) => g.gameId)).not.toContain(gameId);
    // both seats gone: no longer listed
    await p.a.room.leave();
    await p.b.room.leave();
    await until(() => expect(lists.at(-1)?.games.map((g) => g.gameId)).not.toContain(gameId));
  });
});
