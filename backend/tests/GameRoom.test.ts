import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  CHAT_MAX_LENGTH,
  CHAT_MESSAGE,
  GAME_ACTION,
  GAME_CHAT_HISTORY,
  GAME_INFO,
  GAME_LOG,
  GAME_LOG_HISTORY,
  GAME_MULLIGAN,
  GAME_RECONNECT_SECONDS,
  GAME_REMATCH,
  GAME_ROOM,
  GAME_RPS,
  GAME_SNAPSHOT,
  type ChatMessage,
  type GameRoomInfo,
  type GameSnapshot,
  type RematchStatus,
  type RoomLogItem,
  type RpsStatus,
  type Seat,
  type ServerAction,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerGameSetup, type GameSetupPlayer } from '../src/rooms/gameSetups';
import { GameRoom } from '../src/rooms/GameRoom';
import { collect, freePort, settle, until } from './roomHarness';

vi.mock('../src/auth/session', async () => {
  const { fakeUsers } = await import('./roomHarness');
  return {
    validateSessionToken: vi.fn(async (token: string) => {
      const user = fakeUsers[token];
      return user ? { session: { id: `s-${token}` }, user } : null;
    }),
  };
});

// Card data "loaded": an empty index, every id resolves to the shared fallback card.
vi.mock('../src/cards/cardIndex', async () => {
  const { indexCards } = await import('@drasil/shared');
  const index = indexCards([]);
  return { getCardIndex: () => index, getStarterDtos: () => null };
});

let server: Server;
let client: Client;
const open: ClientRoom[] = [];

beforeAll(async () => {
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(GAME_ROOM, GameRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

afterEach(async () => {
  GameRoom.reconnectSeconds = GAME_RECONNECT_SECONDS;
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

const deck = (name: string, mainSleeveId: string, eggSleeveId: string) => ({
  kind: 'mine' as const,
  name,
  main: Array<string>(50).fill('ST7-02'),
  egg: Array<string>(4).fill('ST7-01'),
  mainSleeveId,
  eggSleeveId,
});

const amy: GameSetupPlayer = {
  userId: 'u-amy',
  displayName: 'Amy',
  avatarId: 'agumon',
  deck: deck("Amy's deck", 'default-black', 'koromon'),
};
const bob: GameSetupPlayer = {
  userId: 'u-bob',
  displayName: 'bob',
  avatarId: 'gabumon',
  deck: deck("bob's deck", 'default-white', 'tsunomon'),
};

/** A game room as the queue creates it. */
async function createGame() {
  const setupId = registerGameSetup({ format: 'standard', players: [amy, bob] });
  return (await matchMaker.createRoom(GAME_ROOM, { setupId })).roomId;
}

const localRoom = (gameId: string) => matchMaker.getLocalRoomById(gameId) as GameRoom;

interface Joined {
  room: ClientRoom;
  info: GameRoomInfo[];
  snapshots: GameSnapshot[];
  actions: ServerAction[];
  chat: ChatMessage[];
  rps: RpsStatus[];
  rematch: RematchStatus[];
}

async function join(gameId: string, token: string): Promise<Joined> {
  const room = await client.joinById(gameId, { token });
  open.push(room);
  return {
    room,
    info: collect<GameRoomInfo>(room, GAME_INFO),
    snapshots: collect<GameSnapshot>(room, GAME_SNAPSHOT),
    actions: collect<ServerAction>(room, GAME_ACTION),
    chat: collect<ChatMessage>(room, CHAT_MESSAGE),
    rps: collect<RpsStatus>(room, GAME_RPS),
    rematch: collect<RematchStatus>(room, GAME_REMATCH),
  };
}

/** Both players in a fresh game before rock-paper-scissors, plus the seat each one got. */
async function pairUndecided() {
  const gameId = await createGame();
  const a = await join(gameId, 'tok-amy');
  const b = await join(gameId, 'tok-bob');
  await until(() => expect(a.info.at(-1)?.seats.every((s) => s.connected)).toBe(true));
  const info = a.info.at(-1)!;
  const seatA: Seat = info.seats[0].userId === 'u-amy' ? 0 : 1;
  return { gameId, a, b, seatA, seatB: (seatA === 0 ? 1 : 0) as Seat };
}

/**
 * Both players in a running game: Amy wins rock-paper-scissors (stone vs scissors) and starts;
 * the start burst (seq 1–6) has arrived and is cleared from the collected messages.
 */
async function pair() {
  const p = await pairUndecided();
  p.a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
  p.b.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
  await until(() => expect(p.a.actions).toHaveLength(6));
  await until(() => expect(p.b.actions).toHaveLength(6));
  p.a.actions.length = 0;
  p.b.actions.length = 0;
  return p;
}

describe('GameRoom creation and auth', () => {
  it('cannot be created by a client (no matchmaking setup)', async () => {
    await expect(client.create(GAME_ROOM, { token: 'tok-amy' })).rejects.toBeTruthy();
    await expect(
      client.create(GAME_ROOM, { token: 'tok-amy', setupId: 'forged' }),
    ).rejects.toBeTruthy();
  });

  it('rejects a join without a token, with an unknown token and a banned user', async () => {
    const gameId = await createGame();
    await expect(client.joinById(gameId, {})).rejects.toMatchObject({ code: 401 });
    await expect(client.joinById(gameId, { token: 'nope' })).rejects.toMatchObject({ code: 401 });
    await expect(client.joinById(gameId, { token: 'tok-banned' })).rejects.toMatchObject({
      code: 403,
      message: 'banned',
    });
  });

  it('starts empty: no start burst before the rock-paper-scissors result', async () => {
    const gameId = await createGame();
    const { state, seq } = localRoom(gameId).snapshot();
    expect(seq).toBe(0);
    expect(state.bootStage).toBe(0);
    expect(state.players[0].hand).toHaveLength(0);
  });
});

describe('GameRoom seats and spectators', () => {
  it('seats the two matched users (random order) and sends info + snapshot on join', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    const info = a.info.at(-1)!;
    expect(info.gameId).toBe(gameId);
    expect(info.format).toBe('standard');
    expect(info.seats[seatA]).toMatchObject({
      userId: 'u-amy',
      displayName: 'Amy',
      avatarId: 'agumon',
      deckName: "Amy's deck",
      mainSleeveId: 'default-black',
      eggSleeveId: 'koromon',
      mulliganDecided: false,
      connected: true,
    });
    expect(info.seats[seatB]).toMatchObject({
      userId: 'u-bob',
      deckName: "bob's deck",
      mainSleeveId: 'default-white',
      eggSleeveId: 'tsunomon',
      mulliganDecided: false,
    });
    // every client (here the other seat) gets both seats' sleeves
    await until(() => expect(b.info.at(-1)?.seats[seatA].mainSleeveId).toBe('default-black'));
    expect(b.info.at(-1)?.seats[seatB].eggSleeveId).toBe('tsunomon');
    expect(info.spectators).toBe(0);
    const room = localRoom(gameId);
    expect(room.seatOf(a.room.sessionId)).toBe(seatA);
    expect(room.seatOf(b.room.sessionId)).toBe(seatB);
    await until(() => expect(b.snapshots).toHaveLength(1));
    expect(b.snapshots[0]!.seq).toBe(0);
  });

  it('anyone else joins as a spectator; their actions, mulligans and chat are ignored', async () => {
    const { gameId, a, seatA } = await pair();
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(a.info.at(-1)?.spectators).toBe(1));
    expect(localRoom(gameId).seatOf(cat.room.sessionId)).toBeNull();
    await until(() => expect(cat.snapshots).toHaveLength(1));
    cat.room.send(GAME_ACTION, { type: 'setMemory', seat: seatA, value: 3 });
    cat.room.send(GAME_MULLIGAN, { wanted: true });
    cat.room.send(CHAT_MESSAGE, { text: 'hello' });
    await settle();
    expect(a.actions).toHaveLength(0);
    expect(a.chat).toHaveLength(0);
    expect(localRoom(gameId).snapshot().seq).toBe(6);
  });

  it('a second tab of a seated user gets the same seat', async () => {
    const { gameId, a, seatA } = await pair();
    const again = await join(gameId, 'tok-amy');
    expect(localRoom(gameId).seatOf(again.room.sessionId)).toBe(seatA);
    await settle();
    expect(a.info.at(-1)?.spectators).toBe(0);
  });
});

describe('GameRoom rock-paper-scissors (ADR-061)', () => {
  const status = (j: Joined) => j.rps.at(-1);

  it('sends the status on join: round 1, nobody locked, undecided', async () => {
    const { a } = await pairUndecided();
    await until(() =>
      expect(status(a)).toEqual({
        round: 1,
        locked: [false, false],
        own: null,
        last: null,
        startingPlayer: null,
      }),
    );
  });

  it('hides a pick until both picked: the others only learn that the seat locked in', async () => {
    const { gameId, a, b, seatA } = await pairUndecided();
    const cat = await join(gameId, 'tok-cat');
    a.room.send(GAME_RPS, { round: 1, choice: 'paper' });
    const locked: [boolean, boolean] = [false, false];
    locked[seatA] = true;
    await until(() => expect(status(b)?.locked).toEqual(locked));
    await until(() => expect(status(cat)?.locked).toEqual(locked));
    await until(() => expect(status(a)?.own).toBe('paper'));
    for (const j of [b, cat]) {
      expect(JSON.stringify(j.rps)).not.toContain('paper');
      expect(status(j)?.own).toBeNull();
    }
    expect(b.actions).toHaveLength(0);
    // a second tab of the picker sees its own move after a reload
    const again = await join(gameId, 'tok-amy');
    await until(() => expect(status(again)?.own).toBe('paper'));
  });

  it('locked in: a second pick of the same seat is ignored, as are stale rounds and junk', async () => {
    const { a, b, seatA, seatB } = await pairUndecided();
    a.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
    await until(() => expect(status(a)?.own).toBe('scissors'));
    a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    b.room.send(GAME_RPS, { round: 2, choice: 'paper' });
    b.room.send(GAME_RPS, { round: 1, choice: 'rock' });
    b.room.send(GAME_RPS, 'paper');
    await settle();
    expect(status(a)?.own).toBe('scissors');
    expect(status(b)?.locked[seatB]).toBe(false);
    b.room.send(GAME_RPS, { round: 1, choice: 'paper' });
    await until(() => expect(status(b)?.startingPlayer).toBe(seatA));
    const picks: string[] = [];
    picks[seatA] = 'scissors';
    picks[seatB] = 'paper';
    expect(status(b)?.last).toEqual({ round: 1, picks, winner: seatA });
  });

  it('a spectator cannot pick', async () => {
    const { gameId, a } = await pairUndecided();
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.rps).toHaveLength(1));
    cat.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    await settle();
    expect(status(a)?.locked).toEqual([false, false]);
  });

  it('the result sets the starting player and only then runs the start burst', async () => {
    const { gameId, a, b, seatB } = await pairUndecided();
    // nothing of the game runs before the result
    b.room.send(GAME_ACTION, { type: 'setMemory', seat: seatB, value: 3 });
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await settle();
    expect(localRoom(gameId).snapshot().seq).toBe(0);
    a.room.send(GAME_RPS, { round: 1, choice: 'paper' });
    b.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
    await until(() => expect(a.actions).toHaveLength(6));
    expect(status(a)?.startingPlayer).toBe(seatB);
    const { state, seq } = localRoom(gameId).snapshot();
    expect(seq).toBe(6);
    expect(state.startingPlayer).toBe(seatB);
    expect(state.turn).toBe(seatB);
    expect(state.bootStage).toBe(2);
    expect(state.players[0].hand).toHaveLength(5);
    expect(state.players[1].hand).toHaveLength(5);
    expect(state.players[0].eggDeck).toHaveLength(4);
    // the reveal arrives before the burst
    expect(a.rps.at(-1)?.last?.winner).toBe(seatB);
    expect(a.info.at(-1)?.seats.map((s) => s.mulliganDecided)).toEqual([false, false]);
    // further picks change nothing
    a.room.send(GAME_RPS, { round: 2, choice: 'stone' });
    await settle();
    expect(status(a)?.round).toBe(1);
  });

  it('a tie reveals both moves and opens the next round at once', async () => {
    const { gameId, a, b, seatA } = await pairUndecided();
    a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    b.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    await until(() => expect(status(b)?.round).toBe(2));
    expect(status(b)).toEqual({
      round: 2,
      locked: [false, false],
      own: null,
      last: { round: 1, picks: ['stone', 'stone'], winner: null },
      startingPlayer: null,
    });
    expect(localRoom(gameId).snapshot().seq).toBe(0);
    a.room.send(GAME_RPS, { round: 2, choice: 'paper' });
    b.room.send(GAME_RPS, { round: 2, choice: 'stone' });
    await until(() => expect(status(b)?.startingPlayer).toBe(seatA));
    expect(status(b)?.last?.round).toBe(2);
  });

  it('restores the status on rejoin and on reconnect', async () => {
    const { gameId, a, b, seatA, seatB } = await pairUndecided();
    b.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
    await until(() => expect(status(a)?.locked[seatB]).toBe(true));
    await b.room.leave();
    const back = await join(gameId, 'tok-bob');
    await until(() => expect(status(back)?.own).toBe('scissors'));
    // a dropped socket that reconnects gets it too
    a.room.reconnection.enabled = false;
    const token = a.room.reconnectionToken;
    a.room.connection.close(4999);
    await until(() => expect(back.info.at(-1)?.seats[seatA].connected).toBe(false));
    const re = await client.reconnect(token);
    open.push(re);
    const rps = collect<RpsStatus>(re, GAME_RPS);
    await until(() =>
      expect(rps.at(-1)?.locked).toEqual(seatB === 0 ? [true, false] : [false, true]),
    );
    // after the result a fresh join gets the decided status with the reveal
    re.send(GAME_RPS, { round: 1, choice: 'stone' });
    await until(() => expect(status(back)?.startingPlayer).toBe(seatA));
    const late = await join(gameId, 'tok-cat');
    await until(() => expect(status(late)?.startingPlayer).toBe(seatA));
    expect(status(late)?.own).toBeNull();
    expect(status(late)?.last?.picks[seatA]).toBe('stone');
  });
});

describe('GameRoom action relay', () => {
  it('relays an own action with seq to every client', async () => {
    const { gameId, a, b, seatA } = await pair();
    const cat = await join(gameId, 'tok-cat');
    a.room.send(GAME_ACTION, { type: 'setMemory', seat: seatA, value: 2 });
    await until(() => expect(b.actions).toHaveLength(1));
    await until(() => expect(cat.actions).toHaveLength(1));
    expect(b.actions[0]).toEqual({ type: 'setMemory', seat: seatA, value: 2, seq: 7 });
    expect(a.actions).toEqual(b.actions);
    expect(localRoom(gameId).snapshot().state.memory).toBe(seatA === 0 ? 2 : -2);
  });

  it('authority: a seat cannot act for the other seat; relay-only and malformed actions drop', async () => {
    const { gameId, a, b, seatB } = await pair();
    a.room.send(GAME_ACTION, { type: 'draw', seat: seatB });
    a.room.send(GAME_ACTION, { type: 'setup', seat: 0, deck: [], egg: [], uids: [] });
    a.room.send(GAME_ACTION, { type: 'dealSecurity', seat: 0 });
    a.room.send(GAME_ACTION, { type: 'moveCards', seat: 0, uids: 'x', to: null });
    a.room.send(GAME_ACTION, 'draw');
    a.room.send(GAME_ACTION);
    await settle();
    expect(b.actions).toHaveLength(0);
    expect(localRoom(gameId).snapshot().seq).toBe(6);
    // the room still relays afterwards
    b.room.send(GAME_ACTION, { type: 'setMemory', seat: seatB, value: 1 });
    await until(() => expect(a.actions).toHaveLength(1));
    expect(a.actions[0]!.seq).toBe(7);
  });

  it('a seat cannot move an opponent card (the reducer only finds own cards)', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    const theirs = localRoom(gameId).snapshot().state.players[seatB].hand[0]!.uid;
    a.room.send(GAME_ACTION, {
      type: 'moveCard',
      seat: seatA,
      uid: theirs,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
    await settle();
    expect(b.actions).toHaveLength(0);
    expect(localRoom(gameId).snapshot().state.players[seatB].hand[0]!.uid).toBe(theirs);
  });

  it('"Target Card" on an opponent card is relayed (human 2026-11-05); acting for them is not', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    const theirs = localRoom(gameId).snapshot().state.players[seatB].hand[0]!.uid;
    a.room.send(GAME_ACTION, { type: 'addHighlight', seat: seatB, cardId: theirs, kind: 'target' });
    a.room.send(GAME_ACTION, { type: 'addHighlight', seat: seatA, cardId: theirs, kind: 'target' });
    await until(() => expect(b.actions).toHaveLength(1));
    expect(b.actions[0]).toMatchObject({ type: 'addHighlight', seat: seatA, cardId: theirs });
    expect(localRoom(gameId).snapshot().state.highlights).toEqual([
      { cardId: theirs, kind: 'target' },
    ]);
  });

  it('resolves randomness server-side: shuffle order and token uid', async () => {
    const { a, b, seatA } = await pair();
    a.room.send(GAME_ACTION, { type: 'shuffle', seat: seatA, zone: 'deck', order: [0] });
    a.room.send(GAME_ACTION, { type: 'createToken', seat: seatA, tokenId: 'BT14-018-Amon-TOKEN' });
    await until(() => expect(b.actions).toHaveLength(2));
    const [shuffle, token] = b.actions as [
      Extract<ServerAction, { type: 'shuffle' }>,
      Extract<ServerAction, { type: 'createToken' }>,
    ];
    expect([...shuffle.order].sort((x, y) => x - y)).toEqual(
      Array.from({ length: 45 }, (_, i) => i),
    );
    expect(token.uid).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('mulligan: each seat decides once; the second decision starts the game', async () => {
    const { gameId, a, b } = await pair();
    a.room.send(GAME_MULLIGAN, { wanted: true });
    await until(() => expect(b.actions.map((x) => x.type)).toEqual(['mulligan', 'dealSecurity']));
    a.room.send(GAME_MULLIGAN, { wanted: false }); // second decision of the same seat: ignored
    await settle();
    expect(b.actions).toHaveLength(2);
    expect(localRoom(gameId).snapshot().state.bootStage).toBe(2);
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() =>
      expect(a.actions.map((x) => x.type).slice(2)).toEqual(['dealSecurity', 'setBootStage']),
    );
    const { state } = localRoom(gameId).snapshot();
    expect(state.bootStage).toBe(3);
    expect(state.players[0].security).toHaveLength(5);
    expect(state.players[1].security).toHaveLength(5);
  });

  it('mulligan: the decided flag per seat is broadcast and restored for a later join', async () => {
    const { gameId, a, b, seatA } = await pair();
    const flags = (info: GameRoomInfo | undefined) => info?.seats.map((s) => s.mulliganDecided);
    expect(flags(a.info.at(-1))).toEqual([false, false]);
    a.room.send(GAME_MULLIGAN, { wanted: false });
    const afterA: boolean[] = [false, false];
    afterA[seatA] = true;
    await until(() => expect(flags(b.info.at(-1))).toEqual(afterA));
    await until(() => expect(flags(a.info.at(-1))).toEqual(afterA));
    // announced before the seat's security deal
    await until(() => expect(b.actions.map((x) => x.type)).toEqual(['dealSecurity']));
    // a reload (fresh join of the same user) gets the flags with its info
    await a.room.leave();
    const again = await join(gameId, 'tok-amy');
    await until(() => expect(flags(again.info.at(-1))).toEqual(afterA));
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(flags(again.info.at(-1))).toEqual([true, true]));
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(3));
  });

  it('sends a snapshot on request', async () => {
    const { a } = await pair();
    await until(() => expect(a.snapshots).toHaveLength(1));
    a.room.send(GAME_SNAPSHOT);
    await until(() => expect(a.snapshots).toHaveLength(2));
    expect(a.snapshots[1]!.seq).toBe(6);
  });
});

describe('GameRoom chat', () => {
  it('broadcasts a valid message, stamped with the seat, server time and id', async () => {
    const { a, b, seatA } = await pair();
    const before = Date.now();
    a.room.send(CHAT_MESSAGE, { text: '  good game \n' });
    await until(() => expect(b.chat).toHaveLength(1));
    await until(() => expect(a.chat).toHaveLength(1));
    const [message] = b.chat;
    expect(message).toMatchObject({ seat: seatA, text: 'good game' });
    expect(message!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(message!.at).toBeGreaterThanOrEqual(before);
    expect(a.chat[0]).toEqual(message);
  });

  it('drops empty, whitespace-only, too long and malformed messages', async () => {
    const { a, b } = await pair();
    a.room.send(CHAT_MESSAGE, { text: '' });
    a.room.send(CHAT_MESSAGE, { text: '   \n ' });
    a.room.send(CHAT_MESSAGE, { text: 'x'.repeat(CHAT_MAX_LENGTH + 1) });
    a.room.send(CHAT_MESSAGE, { text: 42 });
    a.room.send(CHAT_MESSAGE, 'plain string');
    a.room.send(CHAT_MESSAGE);
    await settle();
    expect(b.chat).toHaveLength(0);
    a.room.send(CHAT_MESSAGE, { text: 'y'.repeat(CHAT_MAX_LENGTH) });
    await until(() => expect(b.chat).toHaveLength(1));
  });
});

describe('GameRoom history (log + chat in every snapshot)', () => {
  it('a rejoin, a reconnect and a late spectator get the full log and chat', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    a.room.send(GAME_ACTION, { type: 'setMemory', seat: seatA, value: 3 });
    a.room.send(CHAT_MESSAGE, { text: 'hi' });
    b.room.send(CHAT_MESSAGE, { text: 'hello' });
    await until(() => expect(b.chat).toHaveLength(2));
    await until(() => expect(b.actions).toHaveLength(1));
    const room = localRoom(gameId);
    const full = room.snapshot();
    // the start burst's lines and the memory change, in seq order, as `describeAction` made them
    expect(full.log.at(-1)).toEqual({
      seq: 7,
      entry: { kind: 'memory', from: 0, to: 3, seat: seatA },
    });
    expect(full.log.map((l) => l.seq)).toEqual(
      [...full.log.map((l) => l.seq)].sort((x, y) => x - y),
    );
    expect(full.chat.map((m) => m.text)).toEqual(['hi', 'hello']);
    expect(full.chat).toEqual(b.chat);
    // a reload (fresh join) of Amy
    await a.room.leave();
    const again = await join(gameId, 'tok-amy');
    await until(() => expect(again.snapshots).toHaveLength(1));
    expect(again.snapshots[0]).toEqual(full);
    // a spectator who comes late sees the same history
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    expect(cat.snapshots[0]!.log).toEqual(full.log);
    expect(cat.snapshots[0]!.chat).toEqual(full.chat);
    // a dropped socket that reconnects
    b.room.reconnection.enabled = false;
    const token = b.room.reconnectionToken;
    b.room.connection.close(4999);
    await until(() => expect(again.info.at(-1)?.seats[seatB].connected).toBe(false));
    const back = await client.reconnect(token);
    open.push(back);
    const snaps = collect<GameSnapshot>(back, GAME_SNAPSHOT);
    back.send(GAME_SNAPSHOT);
    await until(() => expect(snaps.at(-1)?.chat).toHaveLength(2));
    expect(snaps.at(-1)!.log).toEqual(full.log);
  });

  it('a seat\'s mulligan "no" line goes to everyone live and into the history, once', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    const cat = await join(gameId, 'tok-cat');
    const logs = [a, b, cat].map((j) => collect<RoomLogItem>(j.room, GAME_LOG));
    a.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(b.actions.map((x) => x.type)).toEqual(['dealSecurity']));
    const no = { seq: 6, entry: { kind: 'mulligan', taken: false, seat: seatA } };
    // live: both seats and the spectator get it exactly once
    for (const log of logs) await until(() => expect(log).toEqual([no]));
    const room = localRoom(gameId);
    const mulligans = () => room.snapshot().log.filter((l) => l.entry.kind === 'mulligan');
    expect(mulligans()).toEqual([no]);
    // after the security deal it triggered (which logs no line)
    expect(room.snapshot().log.at(-1)).toEqual(no);
    // a rejoin (reload) and a late spectator get it once in the history
    await b.room.leave();
    const again = await join(gameId, 'tok-bob');
    const late = await join(gameId, 'tok-cat');
    for (const j of [again, late]) {
      await until(() => expect(j.snapshots).toHaveLength(1));
      expect(j.snapshots[0]!.log.filter((l) => l.entry.kind === 'mulligan')).toEqual([no]);
    }
    // a "yes" is an action line (describeAction), not a room-made one
    again.room.send(GAME_MULLIGAN, { wanted: true });
    await until(() => expect(mulligans()).toHaveLength(2));
    expect(mulligans()[1]!.entry).toMatchObject({ taken: true, seat: seatB });
    await settle();
    expect(logs[0]).toEqual([no]);
  });

  it(`keeps the newest ${GAME_LOG_HISTORY} log lines and ${GAME_CHAT_HISTORY} chat messages`, async () => {
    const { gameId, a, b, seatA } = await pair();
    const lines = GAME_LOG_HISTORY + 5;
    for (let i = 1; i <= lines; i++)
      a.room.send(GAME_ACTION, { type: 'setMemory', seat: seatA, value: (i % 2) + 1 });
    for (let i = 1; i <= GAME_CHAT_HISTORY + 5; i++) b.room.send(CHAT_MESSAGE, { text: `m${i}` });
    await until(() => expect(a.chat).toHaveLength(GAME_CHAT_HISTORY + 5), 10_000);
    await until(() => expect(a.actions).toHaveLength(lines), 10_000);
    const { log, chat, seq } = localRoom(gameId).snapshot();
    expect(log).toHaveLength(GAME_LOG_HISTORY);
    expect(log.at(-1)!.seq).toBe(seq);
    expect(log[0]!.seq).toBe(seq - GAME_LOG_HISTORY + 1);
    expect(chat).toHaveLength(GAME_CHAT_HISTORY);
    expect(chat[0]!.text).toBe('m6');
    expect(chat.at(-1)!.text).toBe(`m${GAME_CHAT_HISTORY + 5}`);
  }, 20_000);
});

describe('GameRoom reconnection and disposal', () => {
  it('the reconnect window is 120 s', () => {
    expect(GAME_RECONNECT_SECONDS).toBe(120);
    expect(GameRoom.reconnectSeconds).toBe(120);
  });

  it('a dropped seat reconnects within the window and gets a fresh snapshot', async () => {
    const { gameId, a, b, seatA } = await pair();
    a.room.reconnection.enabled = false;
    const token = a.room.reconnectionToken;
    a.room.connection.close(4999); // not consented → onDrop → reconnection allowed
    await until(() => expect(b.info.at(-1)?.seats[seatA].connected).toBe(false));
    b.room.send(GAME_ACTION, {
      type: 'setMemory',
      seat: seatA === 0 ? 1 : 0,
      value: 1,
    });
    await until(() => expect(b.actions).toHaveLength(1));
    const back = await client.reconnect(token);
    open.push(back);
    const snapshots = collect<GameSnapshot>(back, GAME_SNAPSHOT);
    back.send(GAME_SNAPSHOT);
    await until(() => expect(snapshots.at(-1)?.seq).toBe(7));
    expect(localRoom(gameId).seatOf(back.sessionId)).toBe(seatA);
    await until(() => expect(b.info.at(-1)?.seats[seatA].connected).toBe(true));
  });

  it('revisiting as a seated user (fresh join after leaving) rejoins the seat', async () => {
    const { gameId, a, seatA } = await pair();
    await a.room.leave();
    const again = await join(gameId, 'tok-amy');
    expect(localRoom(gameId).seatOf(again.room.sessionId)).toBe(seatA);
  });

  it('disposes once no seated user is connected for the window; spectators are closed', async () => {
    GameRoom.reconnectSeconds = 0.2;
    const { gameId, a, b } = await pair();
    const cat = await join(gameId, 'tok-cat');
    let catLeft = false;
    cat.room.onLeave(() => (catLeft = true));
    await a.room.leave();
    await b.room.leave();
    await until(async () => {
      const rooms = await matchMaker.query({ name: GAME_ROOM });
      expect(rooms.map((r) => r.roomId)).not.toContain(gameId);
    });
    await until(() => expect(catLeft).toBe(true));
  });

  it('stays while one seat is connected', async () => {
    GameRoom.reconnectSeconds = 0.2;
    const { gameId, a } = await pair();
    await a.room.leave();
    await settle(400);
    const rooms = await matchMaker.query({ name: GAME_ROOM });
    expect(rooms.map((r) => r.roomId)).toContain(gameId);
  });
});

describe('GameRoom game end and rematch (ADR-063)', () => {
  it('authority: the end actions are relayed for the sending seat only', async () => {
    const { a, b, seatA, seatB } = await pair();
    a.room.send(GAME_ACTION, { type: 'finishingBlow', seat: seatA });
    await until(() =>
      expect(b.actions.at(-1)).toMatchObject({ type: 'finishingBlow', seat: seatA }),
    );
    // Bob cannot admit (or surrender) for Amy, Amy cannot admit for Bob.
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatA });
    a.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatB });
    // Relay-only: nobody may reset the game by hand.
    a.room.send(GAME_ACTION, { type: 'resetGame', seat: seatA });
    b.room.send(GAME_ACTION, { type: 'objectFinishingBlow', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('objectFinishingBlow'));
    expect(a.actions.map((x) => x.type)).toEqual(['finishingBlow', 'objectFinishingBlow']);
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('admitDefeat'));
    expect(a.actions).toHaveLength(3);
  });

  it('admitDefeat and surrender set the result; it is in every later snapshot', async () => {
    const { gameId, b, seatA, seatB } = await pair();
    b.room.send(GAME_ACTION, { type: 'surrender', seat: seatB });
    await until(() =>
      expect(localRoom(gameId).snapshot().state.result).toEqual({
        winner: seatA,
        reason: 'surrendered',
      }),
    );
    const cat = await join(gameId, 'tok-cat');
    await until(() =>
      expect(cat.snapshots.at(-1)?.state.result).toEqual({ winner: seatA, reason: 'surrendered' }),
    );
  });

  it('sends the votes on join; a spectator cannot vote; votes toggle and broadcast', async () => {
    const { gameId, a, b, seatA } = await pair();
    expect(a.rematch.at(-1)).toEqual({ votes: [false, false] });
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.rematch.at(-1)).toEqual({ votes: [false, false] }));
    cat.room.send(GAME_REMATCH, { vote: true });
    cat.room.send(GAME_REMATCH, 'junk');
    await settle();
    expect(localRoom(gameId).rematchStatus()).toEqual({ votes: [false, false] });
    a.room.send(GAME_REMATCH, { vote: true });
    const voted: [boolean, boolean] = [false, false];
    voted[seatA] = true;
    await until(() => expect(b.rematch.at(-1)).toEqual({ votes: voted }));
    await until(() => expect(cat.rematch.at(-1)).toEqual({ votes: voted }));
    a.room.send(GAME_REMATCH, { vote: false });
    await until(() => expect(b.rematch.at(-1)).toEqual({ votes: [false, false] }));
    expect(b.actions).toHaveLength(0);
  });

  it('no votes before the rock-paper-scissors result', async () => {
    const { gameId, a, b } = await pairUndecided();
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await settle();
    expect(localRoom(gameId).rematchStatus()).toEqual({ votes: [false, false] });
    expect(localRoom(gameId).snapshot().seq).toBe(0);
  });

  it('after a result: the loser starts at once, no rock-paper-scissors; log and chat kept', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    a.room.send(CHAT_MESSAGE, { text: 'gg' });
    // Amy (who started) wins: Bob admits defeat.
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('admitDefeat'));
    const before = localRoom(gameId).snapshot();
    const oldUids = new Set(before.state.players[seatA].hand.map((c) => c.uid));
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(a.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 2 }));
    expect(a.actions.slice(-7).map((x) => x.type)).toEqual([
      'resetGame',
      'setup',
      'setup',
      'setStartingPlayer',
      'dealStartingHand',
      'dealStartingHand',
      'setBootStage',
    ]);
    const after = localRoom(gameId).snapshot();
    expect(after.state.result).toBeNull();
    expect(after.state.startingPlayer).toBe(seatB);
    expect(after.state.turn).toBe(seatB);
    expect(after.state.players[seatA].hand).toHaveLength(5);
    expect(after.state.players[seatA].hand.some((c) => oldUids.has(c.uid))).toBe(false);
    expect(after.seq).toBeGreaterThan(before.seq);
    expect(after.log.some((l) => l.entry.kind === 'admitDefeat')).toBe(true);
    expect(after.log.some((l) => l.entry.kind === 'rematch')).toBe(true);
    expect(after.chat.map((m) => m.text)).toEqual(['gg']);
    await until(() => expect(a.rematch.at(-1)).toEqual({ votes: [false, false] }));
    await until(() => expect(a.rps.at(-1)?.startingPlayer).toBe(seatB));
    expect(a.rps.at(-1)?.last).toBeNull();
    // Mulligan again: the flags were cleared.
    await until(() => expect(a.info.at(-1)?.seats.every((s) => !s.mulliganDecided)).toBe(true));
    a.room.send(GAME_MULLIGAN, { wanted: false });
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(3));
  });

  it('while the game runs: back to rock-paper-scissors (round 1, nobody locked)', async () => {
    const { gameId, a, b, seatA } = await pair();
    a.room.send(GAME_MULLIGAN, { wanted: false });
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(3));
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(a.actions.at(-1)?.type).toBe('resetGame'));
    await settle();
    expect(localRoom(gameId).snapshot().state.bootStage).toBe(0);
    expect(localRoom(gameId).snapshot().state.players[seatA].hand).toHaveLength(0);
    await until(() =>
      expect(a.rps.at(-1)).toMatchObject({
        round: 1,
        locked: [false, false],
        own: null,
        last: null,
        startingPlayer: null,
      }),
    );
    // A new round decides again; the start burst follows the result.
    a.room.send(GAME_RPS, { round: 1, choice: 'paper' });
    b.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    await until(() => expect(localRoom(gameId).snapshot().state.startingPlayer).toBe(seatA));
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(2));
  });
});
