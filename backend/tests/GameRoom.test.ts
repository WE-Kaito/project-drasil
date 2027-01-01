import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  BANNED_CLOSE_CODE,
  CHAT_MAX_LENGTH,
  CHAT_MESSAGE,
  EARLY_EXIT_GRACE_MS,
  GAME_ACTION,
  GAME_CHAT_HISTORY,
  GAME_DECK_PICK,
  GAME_INACTIVITY,
  GAME_INFO,
  GAME_LOG,
  GAME_LOG_HISTORY,
  GAME_MULLIGAN,
  GAME_PILE_PEEK,
  GAME_RECONNECT_SECONDS,
  GAME_REMATCH,
  GAME_ROOM,
  GAME_RPS,
  GAME_SNAPSHOT,
  GAME_SPECTATE,
  INACTIVITY_CLAIMS_BEFORE_LOSS,
  INACTIVITY_COUNTDOWN_MS,
  INACTIVITY_NOTICE_MS,
  STARTER_DECKS,
  STARTER_MATCHUPS,
  memoryOf,
  type ChatMessage,
  type DeckPickStatus,
  type GameRoomInfo,
  type GameSnapshot,
  type InactivityStatus,
  type PilePeekStatus,
  type QuickPlayFormat,
  type RematchStatus,
  type RoomLogItem,
  type RpsStatus,
  type Seat,
  type ServerAction,
  type SpectatorUpdate,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { recordResult } from '../src/db/gameResults';
import { kickBannedUser } from '../src/rooms/banKick';
import { registerGameSetup, type GameSetupPlayer } from '../src/rooms/gameSetups';
import { GameRoom } from '../src/rooms/GameRoom';
import { isSeatedIn } from '../src/rooms/inGame';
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

// Spectator joins (ADR-081) load the relations to both players: nobody blocks or befriends here.
vi.mock('../src/friends/friendStore', () => ({
  blockedEither: vi.fn(async () => []),
  friendIdsOf: vi.fn(async () => []),
  loadRelation: vi.fn(async () => ({ friendship: null, iBlocked: false, blockedMe: false })),
}));

// Win counters (ADR-064): the DB write is stubbed; the tests check who gets counted.
vi.mock('../src/db/gameResults', () => ({
  recordResult: vi.fn(async () => {}),
}));
const recordResultMock = vi.mocked(recordResult);

/** The room's clock runs `offset` ms ahead of the real one (grace window tests, #105). */
let offset = 0;
GameRoom.now = () => Date.now() + offset;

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
  GameRoom.inactivityNoticeMs = INACTIVITY_NOTICE_MS;
  GameRoom.inactivityCountdownMs = INACTIVITY_COUNTDOWN_MS;
  GameRoom.inactivityClaimsBeforeLoss = INACTIVITY_CLAIMS_BEFORE_LOSS;
  offset = 0;
  recordResultMock.mockReset();
  recordResultMock.mockImplementation(async () => {});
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
  allowedFormats: ['standard' as const, 'unlimited' as const],
  hasCustomCards: false,
});

const amy: GameSetupPlayer = {
  userId: 'u-amy',
  displayName: 'Amy',
  avatarId: 'agumon',
  discordAvatarUrl: 'https://cdn.discordapp.com/avatars/d2/amyhash.png?size=128',
  deck: deck("Amy's deck", 'default-black', 'koromon'),
};
const bob: GameSetupPlayer = {
  userId: 'u-bob',
  displayName: 'bob',
  avatarId: 'gabumon',
  discordAvatarUrl: null,
  deck: deck("bob's deck", 'default-white', 'tsunomon'),
};

/** A game room as the queue creates it (Starter: no lobby decks, ADR-066). */
async function createGame(format: QuickPlayFormat = 'standard') {
  const players: [GameSetupPlayer, GameSetupPlayer] =
    format === 'starter'
      ? [
          { ...amy, deck: null },
          { ...bob, deck: null },
        ]
      : [amy, bob];
  const setupId = registerGameSetup({ format, players });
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
  pick: DeckPickStatus[];
  inactivity: InactivityStatus[];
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
    pick: collect<DeckPickStatus>(room, GAME_DECK_PICK),
    inactivity: collect<InactivityStatus>(room, GAME_INACTIVITY),
  };
}

/** Both players in a fresh game (Starter: still in the deck-pick stage), plus their seats. */
async function pairPicking(format: QuickPlayFormat = 'standard') {
  const gameId = await createGame(format);
  const a = await join(gameId, 'tok-amy');
  const b = await join(gameId, 'tok-bob');
  await until(() => expect(a.info.at(-1)?.seats.every((s) => s.connected)).toBe(true));
  const info = a.info.at(-1)!;
  const seatA: Seat = info.seats[0].userId === 'u-amy' ? 0 : 1;
  return { gameId, a, b, seatA, seatB: (seatA === 0 ? 1 : 0) as Seat };
}

/**
 * Both players in a fresh game before rock-paper-scissors, plus the seat each one got. Starter:
 * the deck-pick stage is resolved first (Amy the left deck, Bob the right one).
 */
async function pairUndecided(format: QuickPlayFormat = 'standard') {
  const p = await pairPicking(format);
  if (format === 'starter') {
    await until(() => expect(p.a.pick.length).toBeGreaterThan(0));
    const [left, right] = p.a.pick.at(-1)!.matchup;
    p.a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: left });
    p.b.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: right });
    p.a.room.send(GAME_DECK_PICK, { kind: 'ready' });
    p.b.room.send(GAME_DECK_PICK, { kind: 'ready' });
    await until(() => expect(p.a.pick.at(-1)?.resolved).not.toBeNull());
  }
  return p;
}

/**
 * Both players in a running game: Amy wins rock-paper-scissors (stone vs scissors) and starts;
 * the start burst (seq 1–8) has arrived and is cleared from the collected messages.
 */
async function pair(format: QuickPlayFormat = 'standard') {
  const p = await pairUndecided(format);
  p.a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
  p.b.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
  await until(() => expect(p.a.actions).toHaveLength(8));
  await until(() => expect(p.b.actions).toHaveLength(8));
  p.a.actions.length = 0;
  p.b.actions.length = 0;
  return p;
}

/**
 * Both players in a running game (boot stage GAME_IN_PROGRESS, Amy's turn): `pair` plus both
 * mulligans "no"; the collected actions are cleared.
 */
async function playing(format: QuickPlayFormat = 'standard') {
  const p = await pair(format);
  p.a.room.send(GAME_MULLIGAN, { wanted: false });
  p.b.room.send(GAME_MULLIGAN, { wanted: false });
  await until(() => expect(p.a.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 3 }));
  await until(() => expect(p.b.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 3 }));
  p.a.actions.length = 0;
  p.b.actions.length = 0;
  return p;
}

/** Moves the room's clock past the early-exit grace window (#105). */
const pastGrace = () => (offset = EARLY_EXIT_GRACE_MS + 1000);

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
      discordAvatarUrl: 'https://cdn.discordapp.com/avatars/d2/amyhash.png?size=128',
      deckName: "Amy's deck",
      mainSleeveId: 'default-black',
      eggSleeveId: 'koromon',
      mulliganDecided: false,
      connected: true,
    });
    expect(info.seats[seatB]).toMatchObject({
      userId: 'u-bob',
      discordAvatarUrl: null,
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
    expect(localRoom(gameId).snapshot().seq).toBe(8);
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
    await until(() => expect(a.actions).toHaveLength(8));
    expect(status(a)?.startingPlayer).toBe(seatB);
    const { state, seq } = localRoom(gameId).snapshot();
    expect(seq).toBe(8);
    expect(state.startingPlayer).toBe(seatB);
    expect(state.turn).toBe(seatB);
    expect(state.bootStage).toBe(2);
    expect(state.players[0].hand).toHaveLength(5);
    expect(state.players[1].hand).toHaveLength(5);
    // security first, before the hands and the mulligan (divergence #124)
    expect(state.players[0].security).toHaveLength(5);
    expect(state.players[1].security).toHaveLength(5);
    expect(a.actions.map((x) => x.type)).toEqual([
      'setup',
      'setup',
      'dealSecurity',
      'dealSecurity',
      'setStartingPlayer',
      'dealStartingHand',
      'dealStartingHand',
      'setBootStage',
    ]);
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
  it('relays an own action with seq to both seats; spectators get the redacted update (ADR-081)', async () => {
    const { gameId, a, b, seatA } = await pair();
    const cat = await join(gameId, 'tok-cat');
    const watched = collect<SpectatorUpdate>(cat.room, GAME_SPECTATE);
    a.room.send(GAME_ACTION, { type: 'setMemory', seat: seatA, value: 2 });
    await until(() => expect(b.actions).toHaveLength(1));
    await until(() => expect(watched).toHaveLength(1));
    expect(cat.actions).toHaveLength(0);
    expect(watched[0]).toMatchObject({
      seq: 9,
      action: { type: 'setMemory', seat: seatA, value: 2 },
      patch: { rest: { memory: seatA === 0 ? 2 : -2 } },
    });
    // `at`: the room's commit time (ADR-084)
    expect(b.actions[0]).toEqual({
      type: 'setMemory',
      seat: seatA,
      value: 2,
      seq: 9,
      at: expect.any(Number),
    });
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
    expect(localRoom(gameId).snapshot().seq).toBe(8);
    // the room still relays afterwards
    b.room.send(GAME_ACTION, { type: 'setMemory', seat: seatB, value: 1 });
    await until(() => expect(a.actions).toHaveLength(1));
    expect(a.actions[0]!.seq).toBe(9);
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
      Array.from({ length: 40 }, (_, i) => i),
    );
    expect(token.uid).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('mulligan: each seat decides once; the second decision starts the game', async () => {
    const { gameId, a, b, seatA } = await pair();
    const dealt = localRoom(gameId).snapshot().state;
    a.room.send(GAME_MULLIGAN, { wanted: true });
    await until(() => expect(b.actions.map((x) => x.type)).toEqual(['mulligan']));
    a.room.send(GAME_MULLIGAN, { wanted: false }); // second decision of the same seat: ignored
    await settle();
    expect(b.actions).toHaveLength(1);
    expect(localRoom(gameId).snapshot().state.bootStage).toBe(2);
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(a.actions.map((x) => x.type).slice(1)).toEqual(['setBootStage']));
    const { state } = localRoom(gameId).snapshot();
    expect(state.bootStage).toBe(3);
    // the security stacks of the start burst, untouched by the mulligan (divergence #124)
    for (const seat of [0, 1] as const)
      expect(state.players[seat].security.map((c) => c.uid)).toEqual(
        dealt.players[seat].security.map((c) => c.uid),
      );
    expect(state.players[seatA].hand).toHaveLength(5);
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
    // a "no" sends no action (security was dealt in the start burst, divergence #124)
    await settle();
    expect(b.actions).toEqual([]);
    // a reload (fresh join of the same user) gets the flags with its info
    await a.room.leave();
    const again = await join(gameId, 'tok-amy');
    await until(() => expect(flags(again.info.at(-1))).toEqual(afterA));
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(flags(again.info.at(-1))).toEqual([true, true]));
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(3));
  });

  it('PASS TURN (#126): only the turn seat; relayed; the opponent gets 3 memory', async () => {
    const { gameId, a, b, seatA, seatB } = await playing();
    expect(localRoom(gameId).snapshot().state.turn).toBe(seatA);
    b.room.send(GAME_ACTION, { type: 'passTurn', seat: seatB }); // not Bob's turn: rejected
    a.room.send(GAME_ACTION, { type: 'passTurn', seat: seatB }); // acting for Bob: dropped
    await settle();
    expect(a.actions).toHaveLength(0);
    a.room.send(GAME_ACTION, { type: 'passTurn', seat: seatA });
    // (Bob has nothing suspended: the UNSUSPEND → DRAW automation follows as a nextPhase)
    await until(() => expect(b.actions[0]).toMatchObject({ type: 'passTurn', seat: seatA }));
    await until(() => expect(a.actions[0]).toEqual(b.actions[0]));
    const { state } = localRoom(gameId).snapshot();
    expect(state.turn).toBe(seatB);
    expect(memoryOf(state, seatB)).toBe(3);
  });

  it('sends a snapshot on request', async () => {
    const { a } = await pair();
    await until(() => expect(a.snapshots).toHaveLength(1));
    a.room.send(GAME_SNAPSHOT);
    await until(() => expect(a.snapshots).toHaveLength(2));
    expect(a.snapshots[1]!.seq).toBe(8);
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
      seq: 9,
      entry: { kind: 'memory', from: 0, to: 3, seat: seatA },
      at: expect.any(Number),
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
    const no = {
      seq: 8,
      entry: { kind: 'mulligan', taken: false, seat: seatA },
      at: expect.any(Number),
    };
    // live: both seats and the spectator get it exactly once
    for (const log of logs) await until(() => expect(log).toEqual([no]));
    const room = localRoom(gameId);
    const mulligans = () => room.snapshot().log.filter((l) => l.entry.kind === 'mulligan');
    expect(mulligans()).toEqual([no]);
    // the newest line: a "no" triggers no action (security came with the start burst, #124)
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
    await until(() => expect(snapshots.at(-1)?.seq).toBe(9));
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

  it("presence inGame (ADR-076): seated from the join until the seat's last tab left; spectators never", async () => {
    const gameId = await createGame();
    expect(isSeatedIn(gameId, 'u-amy')).toBe(false);
    const a1 = await join(gameId, 'tok-amy');
    const a2 = await join(gameId, 'tok-amy');
    await join(gameId, 'tok-cat');
    await until(() => expect(isSeatedIn(gameId, 'u-amy')).toBe(true));
    expect(isSeatedIn(gameId, 'u-bob')).toBe(false);
    expect(isSeatedIn(gameId, 'u-cat')).toBe(false);
    await a1.room.leave();
    await settle();
    expect(isSeatedIn(gameId, 'u-amy')).toBe(true);
    await a2.room.leave();
    await until(() => expect(isSeatedIn(gameId, 'u-amy')).toBe(false));
  });

  it("presence inGame: the room's dispose releases its seats", async () => {
    GameRoom.reconnectSeconds = 0.2;
    const { gameId } = await pair();
    expect(isSeatedIn(gameId, 'u-amy')).toBe(true);
    await localRoom(gameId).disconnect();
    await until(() => expect(isSeatedIn(gameId, 'u-amy')).toBe(false));
    expect(isSeatedIn(gameId, 'u-bob')).toBe(false);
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
    expect(a.actions.slice(-9).map((x) => x.type)).toEqual([
      'resetGame',
      'setup',
      'setup',
      'dealSecurity',
      'dealSecurity',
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

describe('GameRoom win counters (ADR-064)', () => {
  it("admitDefeat: the other seat's user gets the win, both users a game played", async () => {
    const { gameId, b, seatB } = await pair();
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(localRoom(gameId).snapshot().state.result).not.toBeNull());
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-amy',
      loserUserId: 'u-bob',
      format: 'standard',
    });
  });

  it("surrender: the other seat's user gets the win, both users a game played", async () => {
    const { gameId, a, seatA } = await playing();
    pastGrace();
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    await until(() => expect(localRoom(gameId).snapshot().state.result).not.toBeNull());
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-bob',
      loserUserId: 'u-amy',
      format: 'standard',
    });
  });

  it('a starter-deck-pairs room counts the win in the starter column', async () => {
    const { b, seatB } = await playing('starter');
    pastGrace();
    b.room.send(GAME_ACTION, { type: 'surrender', seat: seatB });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-amy',
      loserUserId: 'u-bob',
      format: 'starter',
    });
  });

  for (const format of ['unlimited', 'highlander', 'pauper'] as const) {
    it(`a Quick Play ${format} room counts the win in the standard column (as custom rooms)`, async () => {
      const { b, seatB } = await playing(format);
      pastGrace();
      b.room.send(GAME_ACTION, { type: 'surrender', seat: seatB });
      await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
      expect(recordResultMock).toHaveBeenCalledWith({
        winnerUserId: 'u-amy',
        loserUserId: 'u-bob',
        format: 'standard',
      });
    });
  }

  it('a second result action while a result exists counts nothing', async () => {
    const { a, b, seatA, seatB } = await pair();
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('admitDefeat'));
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    b.room.send(GAME_ACTION, { type: 'surrender', seat: seatB });
    await until(() => expect(a.actions.filter((x) => x.type === 'surrender')).toHaveLength(2));
    await settle();
    expect(recordResultMock).toHaveBeenCalledTimes(1);
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-amy',
      loserUserId: 'u-bob',
      format: 'standard',
    });
  });

  it('after a rematch the next result counts again', async () => {
    const { gameId, a, b, seatA, seatB } = await pair();
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(a.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 2 }));
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
    expect(recordResultMock).toHaveBeenCalledTimes(1);
    a.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatA });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(2));
    expect(recordResultMock).toHaveBeenLastCalledWith({
      winnerUserId: 'u-bob',
      loserUserId: 'u-amy',
      format: 'standard',
    });
  });

  it('a failing count is only logged: the broadcast happens and the room keeps running', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    recordResultMock.mockImplementation(async () => {
      throw new Error('db down');
    });
    try {
      const { gameId, a, b, seatA, seatB } = await pair();
      b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
      await until(() => expect(a.actions.at(-1)?.type).toBe('admitDefeat'));
      await until(() =>
        expect(errors).toHaveBeenCalledWith('[game] counting the result failed', expect.any(Error)),
      );
      // The room still relays.
      a.room.send(GAME_ACTION, { type: 'finishingBlow', seat: seatA });
      await until(() => expect(b.actions.at(-1)?.type).toBe('finishingBlow'));
      expect(localRoom(gameId).snapshot().state.result).toEqual({
        winner: seatA,
        reason: 'admitted',
      });
    } finally {
      errors.mockRestore();
    }
  });

  it('a spectator cannot cause a count', async () => {
    const { gameId, seatA, seatB } = await pair();
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots.length).toBeGreaterThan(0));
    cat.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatA });
    cat.room.send(GAME_ACTION, { type: 'surrender', seat: seatB });
    await settle();
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
    expect(recordResultMock).not.toHaveBeenCalled();
  });
});

describe('GameRoom deck-pick stage (Starter, ADR-066)', () => {
  const last = (j: Joined) => j.pick.at(-1)!;
  const isMatchup = (m: readonly string[]) =>
    STARTER_MATCHUPS.some(([l, r]) => l === m[0] && r === m[1]);
  const starter = (id: string) => STARTER_DECKS.find((d) => d.id === id)!;

  it('a Standard game has no deck-pick stage', async () => {
    const { gameId, a } = await pairPicking();
    await until(() => expect(a.rps.length).toBeGreaterThan(0));
    expect(a.pick).toHaveLength(0);
    expect(localRoom(gameId).deckPickStatus()).toBeNull();
  });

  it('starts with a random fixed matchup, nothing chosen, the same for both seats', async () => {
    const { a, b } = await pairPicking('starter');
    await until(() => expect(b.pick.length).toBeGreaterThan(0));
    expect(isMatchup(last(a).matchup)).toBe(true);
    expect(last(a)).toEqual({
      matchup: last(b).matchup,
      chosen: [null, null],
      ready: [false, false],
      reroll: [false, false],
      rerolled: false,
      resolved: null,
    });
    // seat info carries no deck yet
    expect(a.info.at(-1)!.seats.map((s) => s.deckName)).toEqual(['', '']);
  });

  it('draws the matchups at random (several rooms do not all get the same one)', async () => {
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const gameId = await createGame('starter');
      const m = localRoom(gameId).deckPickStatus()!.matchup;
      seen.add(STARTER_MATCHUPS.findIndex(([l, r]) => l === m[0] && r === m[1]));
      await localRoom(gameId).disconnect();
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(seen.has(-1)).toBe(false);
  });

  it('choose / switch: the opponent sees the current choice live; rock-paper-scissors waits', async () => {
    const { a, b, seatA, seatB } = await pairPicking('starter');
    await until(() => expect(a.pick.length).toBeGreaterThan(0));
    const [left, right] = last(a).matchup;
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: left });
    await until(() => expect(last(b).chosen[seatA]).toBe(left));
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: right });
    await until(() => expect(last(b).chosen[seatA]).toBe(right));
    expect(last(b).chosen[seatB]).toBeNull();
    // no rock-paper-scissors before the decks are settled
    a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    await settle();
    expect(b.rps.at(-1)?.locked).toEqual([false, false]);
  });

  it('drops a deck outside the matchup, junk, ready without a choice and spectator messages', async () => {
    const { gameId, a, b, seatA } = await pairPicking('starter');
    await until(() => expect(b.pick.length).toBeGreaterThan(0));
    const m = last(a).matchup;
    const outside = STARTER_DECKS.find((d) => !m.includes(d.id))!.id;
    const count = b.pick.length;
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: outside });
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: 'starter-nope' });
    a.room.send(GAME_DECK_PICK, { kind: 'ready' });
    a.room.send(GAME_DECK_PICK, { kind: 'shout' });
    a.room.send(GAME_DECK_PICK, 'ready');
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.pick.length).toBeGreaterThan(0));
    cat.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: m[0] });
    cat.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    await settle();
    expect(b.pick).toHaveLength(count);
    expect(last(b).chosen[seatA]).toBeNull();
    expect(last(b).reroll).toEqual([false, false]);
  });

  it('ready locks the choice; different decks: each seat its own; seat info and RPS follow', async () => {
    const { gameId, a, b, seatA, seatB } = await pairPicking('starter');
    await until(() => expect(a.pick.length).toBeGreaterThan(0));
    const [left, right] = last(a).matchup;
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: left });
    a.room.send(GAME_DECK_PICK, { kind: 'ready' });
    await until(() => expect(last(b).ready[seatA]).toBe(true));
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: right }); // locked: dropped
    b.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: right });
    await until(() => expect(last(a).chosen[seatB]).toBe(right));
    expect(last(a).chosen[seatA]).toBe(left);
    b.room.send(GAME_DECK_PICK, { kind: 'ready' });
    await until(() => expect(last(a).resolved).not.toBeNull());
    const decks: [string, string] = seatA === 0 ? [left, right] : [right, left];
    expect(last(a).resolved).toEqual({ decks, forced: false });
    expect(last(b).resolved).toEqual(last(a).resolved);
    const seats = a.info.at(-1)!.seats;
    for (const seat of [0, 1] as const) {
      const d = starter(decks[seat]);
      expect(seats[seat]).toMatchObject({
        deckName: d.name,
        mainSleeveId: d.mainSleeveId,
        eggSleeveId: d.eggSleeveId,
      });
    }
    // nothing after the resolution
    const count = a.pick.length;
    a.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    b.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    await settle();
    expect(a.pick).toHaveLength(count);
    // rock-paper-scissors runs; the start burst sets up the picked decks
    a.room.send(GAME_RPS, { round: 1, choice: 'stone' });
    b.room.send(GAME_RPS, { round: 1, choice: 'scissors' });
    await until(() => expect(a.actions).toHaveLength(8));
    const setups = a.actions.filter((x) => x.type === 'setup') as Extract<
      ServerAction,
      { type: 'setup' }
    >[];
    for (const seat of [0, 1] as const) {
      const setup = setups.find((x) => x.seat === seat)!;
      expect([...setup.deck].sort()).toEqual(
        starter(decks[seat])
          .main.flatMap((c) => Array<string>(c.count).fill(c.card))
          .sort(),
      );
    }
    expect(localRoom(gameId).snapshot().state.startingPlayer).toBe(seatA);
  });

  it('the same deck: both decks are assigned at random, forced', async () => {
    const { a, b } = await pairPicking('starter');
    await until(() => expect(a.pick.length).toBeGreaterThan(0));
    const m = last(a).matchup;
    for (const j of [a, b]) {
      j.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: m[1] });
      j.room.send(GAME_DECK_PICK, { kind: 'ready' });
    }
    await until(() => expect(last(a).resolved).not.toBeNull());
    const { decks, forced } = last(a).resolved!;
    expect(forced).toBe(true);
    expect([...decks].sort()).toEqual([...m].sort());
    expect(
      a.info
        .at(-1)!
        .seats.map((s) => s.deckName)
        .sort(),
    ).toEqual(m.map((id) => starter(id).name).sort());
  });

  it('reroll needs both votes (toggle), draws another matchup and resets; only once per stage', async () => {
    const { a, b, seatA, seatB } = await pairPicking('starter');
    await until(() => expect(a.pick.length).toBeGreaterThan(0));
    const first = last(a).matchup;
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: first[0] });
    a.room.send(GAME_DECK_PICK, { kind: 'ready' });
    a.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    await until(() => expect(last(b).reroll[seatA]).toBe(true));
    a.room.send(GAME_DECK_PICK, { kind: 'reroll' }); // toggles back
    await until(() => expect(last(b).reroll[seatA]).toBe(false));
    a.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    b.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    await until(() => expect(last(a).rerolled).toBe(true));
    expect(last(a).matchup).not.toEqual(first);
    expect(isMatchup(last(a).matchup)).toBe(true);
    expect(last(a)).toMatchObject({
      chosen: [null, null],
      ready: [false, false],
      reroll: [false, false],
      resolved: null,
    });
    // a second reroll attempt is dropped
    const second = last(a).matchup;
    const count = a.pick.length;
    a.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    b.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    await settle();
    expect(a.pick).toHaveLength(count);
    expect(last(b).matchup).toEqual(second);
    expect(last(b).reroll[seatB]).toBe(false);
  });

  it('a reconnect, a rejoin and a late spectator get the stage state', async () => {
    const { gameId, a, b, seatA } = await pairPicking('starter');
    await until(() => expect(a.pick.length).toBeGreaterThan(0));
    const m = last(a).matchup;
    a.room.send(GAME_DECK_PICK, { kind: 'choose', deckId: m[1] });
    a.room.send(GAME_DECK_PICK, { kind: 'reroll' });
    await until(() => expect(last(b).reroll[seatA]).toBe(true));
    await a.room.leave();
    const back = await join(gameId, 'tok-amy');
    await until(() => expect(back.pick.length).toBeGreaterThan(0));
    expect(last(back).chosen[seatA]).toBe(m[1]);
    expect(last(back).reroll[seatA]).toBe(true);
    // a dropped socket that reconnects
    back.room.reconnection.enabled = false;
    const token = back.room.reconnectionToken;
    back.room.connection.close(4999);
    await until(() => expect(b.info.at(-1)?.seats[seatA].connected).toBe(false));
    const re = await client.reconnect(token);
    open.push(re);
    const picks = collect<DeckPickStatus>(re, GAME_DECK_PICK);
    await until(() => expect(picks.at(-1)?.chosen[seatA]).toBe(m[1]));
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(last(cat).chosen[seatA]).toBe(m[1]));
  });

  it('a rematch keeps the picked decks: no new stage', async () => {
    const { gameId, a, b, seatA, seatB } = await pair('starter');
    const resolved = last(a).resolved!;
    const count = a.pick.length;
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('admitDefeat'));
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(a.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 2 }));
    expect(a.pick).toHaveLength(count);
    expect(localRoom(gameId).deckPickStatus()!.resolved).toEqual(resolved);
    const setup = a.actions.find((x) => x.type === 'setup' && x.seat === seatA) as Extract<
      ServerAction,
      { type: 'setup' }
    >;
    expect([...setup.deck].sort()).toEqual(
      starter(resolved.decks[seatA])
        .main.flatMap((c) => Array<string>(c.count).fill(c.card))
        .sort(),
    );
    expect(a.info.at(-1)!.seats[seatA].deckName).toBe(starter(resolved.decks[seatA]).name);
  });
});

describe('GameRoom early exits (#105, ADR-064 revision)', () => {
  it('the start time is set at boot stage GAME_IN_PROGRESS: a surrender at 1:59 counts nothing', async () => {
    const { gameId, a, seatA, seatB } = await playing();
    offset = 119_000;
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    await until(() =>
      expect(localRoom(gameId).snapshot().state.result).toEqual({
        winner: seatB,
        reason: 'surrendered',
      }),
    );
    await settle();
    expect(recordResultMock).not.toHaveBeenCalled();
  });

  it('a surrender at 2:01 counts', async () => {
    const { a, seatA } = await playing();
    offset = 121_000;
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-bob',
      loserUserId: 'u-amy',
      format: 'standard',
    });
  });

  it('an admitted finishing blow inside the window counts', async () => {
    const { b, seatB } = await playing();
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-amy',
      loserUserId: 'u-bob',
      format: 'standard',
    });
  });

  it('a surrender before the game really started (mulligan) counts nothing', async () => {
    const { gameId, a, seatA } = await pair();
    offset = 10 * EARLY_EXIT_GRACE_MS;
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    await until(() => expect(localRoom(gameId).snapshot().state.result).not.toBeNull());
    await settle();
    expect(recordResultMock).not.toHaveBeenCalled();
  });

  it('a rematch resets the start time: an early surrender in the new game counts nothing', async () => {
    const { gameId, a, b, seatA, seatB } = await playing();
    pastGrace();
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(2));
    a.room.send(GAME_MULLIGAN, { wanted: false });
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(localRoom(gameId).snapshot().state.bootStage).toBe(3));
    offset += 60_000;
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    await until(() => expect(localRoom(gameId).snapshot().state.result).not.toBeNull());
    await settle();
    expect(recordResultMock).toHaveBeenCalledTimes(1);
  });
});

describe('GameRoom leaving the running game (#105)', () => {
  it('a consented leave: the other seat wins (left), logged, counted after the grace window', async () => {
    const { gameId, a, b, seatA, seatB } = await playing();
    pastGrace();
    await a.room.leave();
    await until(() =>
      expect(b.actions.at(-1)).toMatchObject({ type: 'forfeit', seat: seatA, reason: 'left' }),
    );
    const snap = localRoom(gameId).snapshot();
    expect(snap.state.result).toEqual({ winner: seatB, reason: 'left' });
    expect(snap.log.at(-1)?.entry).toEqual({ kind: 'forfeit', reason: 'left', seat: seatA });
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-bob',
      loserUserId: 'u-amy',
      format: 'standard',
    });
  });

  it('a leave inside the grace window: the result, but no count', async () => {
    const { gameId, b, seatA, seatB } = await playing();
    await b.room.leave();
    await until(() =>
      expect(localRoom(gameId).snapshot().state.result).toEqual({ winner: seatA, reason: 'left' }),
    );
    expect(seatB).not.toBe(seatA);
    await settle();
    expect(recordResultMock).not.toHaveBeenCalled();
  });

  it('a drop not reconnected within the window forfeits', async () => {
    GameRoom.reconnectSeconds = 0.3;
    const { gameId, a, b, seatA, seatB } = await playing();
    pastGrace();
    a.room.reconnection.enabled = false;
    a.room.connection.close(4999); // not consented → onDrop
    await until(() => expect(b.info.at(-1)?.seats[seatA].connected).toBe(false));
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
    await until(() =>
      expect(localRoom(gameId).snapshot().state.result).toEqual({ winner: seatB, reason: 'left' }),
    );
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
  });

  it('a reconnect within the window: no forfeit', async () => {
    const { gameId, a, b, seatA } = await playing();
    a.room.reconnection.enabled = false;
    const token = a.room.reconnectionToken;
    a.room.connection.close(4999);
    await until(() => expect(b.info.at(-1)?.seats[seatA].connected).toBe(false));
    const back = await client.reconnect(token);
    open.push(back);
    await until(() => expect(b.info.at(-1)?.seats[seatA].connected).toBe(true));
    await settle();
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
    expect(b.actions.some((x) => x.type === 'forfeit')).toBe(false);
  });

  it('another tab of the seat still connected: no forfeit', async () => {
    const { gameId, a } = await playing();
    const second = await join(gameId, 'tok-amy');
    await until(() => expect(second.snapshots.length).toBeGreaterThan(0));
    await a.room.leave();
    await settle();
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
  });

  it('a leave before boot stage GAME_IN_PROGRESS (mulligan, rock-paper-scissors) has no result', async () => {
    const mull = await pair();
    await mull.a.room.leave();
    await settle();
    expect(localRoom(mull.gameId).snapshot().state.result).toBeNull();
    const rps = await pairUndecided();
    await rps.b.room.leave();
    await settle();
    expect(localRoom(rps.gameId).snapshot().state.result).toBeNull();
    expect(localRoom(rps.gameId).snapshot().seq).toBe(0);
    expect(recordResultMock).not.toHaveBeenCalled();
  });

  it('a leave after the result changes nothing', async () => {
    const { gameId, a, b, seatA, seatB } = await playing();
    b.room.send(GAME_ACTION, { type: 'admitDefeat', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('admitDefeat'));
    const seq = localRoom(gameId).snapshot().seq;
    await a.room.leave();
    await b.room.leave();
    await settle();
    expect(localRoom(gameId).snapshot().state.result).toEqual({
      winner: seatA,
      reason: 'admitted',
    });
    expect(localRoom(gameId).snapshot().seq).toBe(seq);
    expect(recordResultMock).toHaveBeenCalledTimes(1);
  });
});

describe('GameRoom inactivity timer (ADR-067)', () => {
  const NONE = { inactiveSeat: null, noticeAvailable: false, deadline: null };

  /** A running game with a short notice / countdown; Amy's turn (she won rock-paper-scissors). */
  async function idle(noticeMs = 250, countdownMs = 400) {
    GameRoom.inactivityNoticeMs = noticeMs;
    GameRoom.inactivityCountdownMs = countdownMs;
    return playing();
  }

  const otherSeat = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

  it('the constants: 2 min notice, 60 s countdown', () => {
    expect(INACTIVITY_NOTICE_MS).toBe(120_000);
    expect(INACTIVITY_COUNTDOWN_MS).toBe(60_000);
  });

  it('notice after the window, only for the turn seat; everyone gets the status', async () => {
    const { gameId, a, b, seatA } = await idle();
    const cat = await join(gameId, 'tok-cat');
    expect(localRoom(gameId).inactivityMeasure()?.seat).toBe(seatA);
    await until(() =>
      expect(b.inactivity.at(-1)).toMatchObject({
        inactiveSeat: seatA,
        noticeAvailable: true,
        deadline: null,
      }),
    );
    expect(a.inactivity.at(-1)).toMatchObject({ inactiveSeat: seatA, noticeAvailable: true });
    await until(() => expect(cat.inactivity.at(-1)).toMatchObject({ inactiveSeat: seatA }));
    expect(typeof b.inactivity.at(-1)?.serverNow).toBe('number');
  });

  it('nothing before the game runs (mulligan)', async () => {
    GameRoom.inactivityNoticeMs = 100;
    const { gameId, b } = await pair();
    await settle(300);
    expect(localRoom(gameId).inactivityMeasure()).toBeNull();
    expect(b.inactivity.every((x) => x.inactiveSeat === null)).toBe(true);
  });

  it('chat and the other seat do not reset the measurement; an action of the turn seat does', async () => {
    const { gameId, a, b, seatA, seatB } = await idle(5_000);
    const room = localRoom(gameId);
    const since = room.inactivityMeasure()!.since;
    await settle(30);
    a.room.send(CHAT_MESSAGE, { text: 'hi' });
    await until(() => expect(b.chat).toHaveLength(1));
    b.room.send(GAME_ACTION, { type: 'draw', seat: seatB });
    await until(() => expect(a.actions.at(-1)?.type).toBe('draw'));
    expect(room.inactivityMeasure()).toEqual({ seat: seatA, since });
    // a rejected action of the turn seat is no activity either
    a.room.send(GAME_ACTION, { type: 'clearIndicator', seat: seatA, id: 'nope' });
    await settle(30);
    expect(room.inactivityMeasure()).toEqual({ seat: seatA, since });
    a.room.send(GAME_ACTION, { type: 'draw', seat: seatA });
    await until(() => expect(room.inactivityMeasure()!.since).toBeGreaterThan(since));
  });

  it('an action of the turn seat clears a shown notice', async () => {
    const { a, b, seatA } = await idle();
    await until(() => expect(b.inactivity.at(-1)?.inactiveSeat).toBe(seatA));
    a.room.send(GAME_ACTION, { type: 'draw', seat: seatA });
    await until(() => expect(b.inactivity.at(-1)).toMatchObject(NONE));
  });

  it('only the opponent starts the countdown, once; the inactive seat and spectators cannot', async () => {
    const { gameId, a, b, seatA } = await idle(200, 5_000);
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    cat.room.send(GAME_INACTIVITY);
    a.room.send(GAME_INACTIVITY);
    await settle();
    expect(localRoom(gameId).inactivityStatus()).toMatchObject({
      inactiveSeat: seatA,
      noticeAvailable: true,
      deadline: null,
    });
    const before = Date.now() + offset;
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(a.inactivity.at(-1)?.deadline).not.toBeNull());
    const status = a.inactivity.at(-1)!;
    expect(status).toMatchObject({ inactiveSeat: seatA, noticeAvailable: false });
    expect(status.deadline! - before).toBeGreaterThanOrEqual(5_000 - 50);
    expect(status.deadline! - status.serverNow).toBeLessThanOrEqual(5_000);
    await until(() => expect(cat.inactivity.at(-1)?.deadline).toBe(status.deadline));
    // a second start is ignored
    const count = a.inactivity.length;
    b.room.send(GAME_INACTIVITY);
    await settle();
    expect(a.inactivity).toHaveLength(count);
  });

  it('an action of the inactive seat during the countdown cancels it: no result', async () => {
    const { gameId, a, b, seatA } = await idle(200, 300);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(b.inactivity.at(-1)?.deadline).not.toBeNull());
    a.room.send(GAME_ACTION, { type: 'draw', seat: seatA });
    await until(() => expect(b.inactivity.at(-1)).toMatchObject(NONE));
    await settle(150);
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
    // Measurement restarted: the next episode can come (notice again later).
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
  });

  it('expiry: the opponent takes over the turn; the game goes on (human 2026-12-31)', async () => {
    expect(INACTIVITY_CLAIMS_BEFORE_LOSS).toBe(2);
    const { gameId, a, b, seatA, seatB } = await idle(200, 300);
    const claims = (n: number) => (seatA === 0 ? [n, 0] : [0, n]);
    expect(localRoom(gameId).inactivityStatus().claims).toEqual([0, 0]);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(b.inactivity.at(-1)?.deadline).not.toBeNull());
    await until(() =>
      expect(a.actions.some((x) => x.type === 'claimTurn' && x.seat === seatA)).toBe(true),
    );
    const snap = localRoom(gameId).snapshot();
    expect(snap.state.result).toBeNull();
    expect(snap.state.turn).toBe(seatB);
    // memory was 0: the claiming seat gets 3, like a passed turn
    expect(seatB === 0 ? snap.state.memory : -snap.state.memory).toBe(3);
    expect(snap.log.find((l) => l.entry.kind === 'turnClaimed')?.entry).toMatchObject({
      kind: 'turnClaimed',
      seat: seatA,
    });
    // the status is reset and carries the count; the claiming seat is measured now
    await until(() => expect(b.inactivity.at(-1)).toMatchObject({ ...NONE, claims: claims(1) }));
    expect(localRoom(gameId).inactivityMeasure()?.seat).toBe(seatB);
    expect(recordResultMock).not.toHaveBeenCalled();
  });

  it('once the turn was claimed as often as allowed, the next expiry is the loss; a rematch resets the count', async () => {
    GameRoom.inactivityClaimsBeforeLoss = 1;
    const { gameId, a, b, seatA, seatB } = await idle(150, 200);
    // 1st expiry: claimed
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(localRoom(gameId).snapshot().state.turn).toBe(seatB));
    // Bob passes the turn back (his UNSUSPEND was left automatically: nothing suspended)
    await until(() => expect(localRoom(gameId).snapshot().state.phase).not.toBe('UNSUSPEND'));
    b.room.send(GAME_ACTION, { type: 'passTurn', seat: seatB });
    await until(() => expect(localRoom(gameId).snapshot().state.turn).toBe(seatA));
    // 2nd expiry: Amy's turn was claimed once already → she loses
    await until(() =>
      expect(b.inactivity.at(-1)).toMatchObject({ inactiveSeat: seatA, noticeAvailable: true }),
    );
    b.room.send(GAME_INACTIVITY);
    await until(() =>
      expect(a.actions.at(-1)).toMatchObject({ type: 'forfeit', seat: seatA, reason: 'timeout' }),
    );
    expect(localRoom(gameId).snapshot().state.result).toEqual({ winner: seatB, reason: 'timeout' });
    expect(a.actions.filter((x) => x.type === 'claimTurn')).toHaveLength(1);
    // a rematch starts the count anew
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(a.actions.some((x) => x.type === 'resetGame')).toBe(true));
    expect(localRoom(gameId).inactivityStatus().claims).toEqual([0, 0]);
  });

  it('no claim left: the inactive seat loses (timeout), logged, counted after the grace window', async () => {
    GameRoom.inactivityClaimsBeforeLoss = 0;
    const { gameId, a, b, seatA, seatB } = await idle(200, 300);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(b.inactivity.at(-1)?.deadline).not.toBeNull());
    pastGrace();
    await until(() =>
      expect(a.actions.at(-1)).toMatchObject({ type: 'forfeit', seat: seatA, reason: 'timeout' }),
    );
    const snap = localRoom(gameId).snapshot();
    expect(snap.state.result).toEqual({ winner: seatB, reason: 'timeout' });
    expect(snap.log.at(-1)?.entry).toEqual({ kind: 'forfeit', reason: 'timeout', seat: seatA });
    await until(() => expect(b.inactivity.at(-1)).toMatchObject(NONE));
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-bob',
      loserUserId: 'u-amy',
      format: 'standard',
    });
    expect(localRoom(gameId).inactivityMeasure()).toBeNull();
  });

  it('a timeout inside the grace window is not counted', async () => {
    GameRoom.inactivityClaimsBeforeLoss = 0;
    const { gameId, b } = await idle(100, 100);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(localRoom(gameId).snapshot().state.result?.reason).toBe('timeout'));
    await settle();
    expect(recordResultMock).not.toHaveBeenCalled();
  });

  it('a turn change resets: the other seat is measured, notice and countdown cleared', async () => {
    const { gameId, a, b, seatA, seatB } = await idle(300, 5_000);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(b.inactivity.at(-1)?.deadline).not.toBeNull());
    // Amy sets her memory below 0 and passes: BREEDING → MAIN → the turn goes to Bob.
    a.room.send(GAME_ACTION, { type: 'setMemory', seat: seatA, value: -1 });
    a.room.send(GAME_ACTION, { type: 'nextPhase', seat: seatA });
    a.room.send(GAME_ACTION, { type: 'nextPhase', seat: seatA });
    await until(() => expect(localRoom(gameId).snapshot().state.turn).toBe(seatB));
    await until(() => expect(localRoom(gameId).inactivityMeasure()?.seat).toBe(seatB));
    expect(b.inactivity.at(-1)).toMatchObject(NONE);
    // Bob's notice now goes to Amy.
    await until(() =>
      expect(a.inactivity.at(-1)).toMatchObject({ inactiveSeat: seatB, noticeAvailable: true }),
    );
    expect(otherSeat(seatB)).toBe(seatA);
  });

  it('a rematch clears everything', async () => {
    const { gameId, a, b } = await idle(200, 5_000);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(b.inactivity.at(-1)?.deadline).not.toBeNull());
    a.room.send(GAME_REMATCH, { vote: true });
    b.room.send(GAME_REMATCH, { vote: true });
    await until(() => expect(a.actions.at(-1)?.type).toBe('resetGame'));
    await until(() => expect(b.inactivity.at(-1)).toMatchObject(NONE));
    expect(localRoom(gameId).inactivityMeasure()).toBeNull();
    expect(localRoom(gameId).inactivityStatus()).toMatchObject(NONE);
  });

  it('a reconnect, a late join and a snapshot request restore the status', async () => {
    const { gameId, a, b, seatA } = await idle(200, 5_000);
    await until(() => expect(b.inactivity.at(-1)?.noticeAvailable).toBe(true));
    b.room.send(GAME_INACTIVITY);
    await until(() => expect(b.inactivity.at(-1)?.deadline).not.toBeNull());
    const deadline = b.inactivity.at(-1)!.deadline;
    const cat = await join(gameId, 'tok-cat');
    await until(() =>
      expect(cat.inactivity.at(-1)).toMatchObject({ inactiveSeat: seatA, deadline }),
    );
    b.room.reconnection.enabled = false;
    const token = b.room.reconnectionToken;
    b.room.connection.close(4999);
    const back = await client.reconnect(token);
    open.push(back);
    const restored = collect<InactivityStatus>(back, GAME_INACTIVITY);
    back.send(GAME_SNAPSHOT);
    await until(() =>
      expect(restored.at(-1)).toMatchObject({
        inactiveSeat: seatA,
        noticeAvailable: false,
        deadline,
      }),
    );
    expect(a.inactivity.at(-1)?.deadline).toBe(deadline);
  });
});

describe('GameRoom live ban (ADR-083)', () => {
  it('a seated player banned mid-game: log line for everyone, forfeit (left), kicked for good', async () => {
    const { gameId, a, b, seatA, seatB } = await playing();
    pastGrace();
    const logB = collect<RoomLogItem>(b.room, GAME_LOG);
    const codes: number[] = [];
    a.room.onLeave((code: number) => codes.push(code));
    await kickBannedUser('u-amy');
    await until(() => expect(codes).toEqual([BANNED_CLOSE_CODE]));
    await until(() =>
      expect(b.actions.at(-1)).toMatchObject({ type: 'forfeit', seat: seatA, reason: 'left' }),
    );
    expect(logB).toEqual([
      { seq: expect.any(Number), entry: { kind: 'banned', seat: seatA }, at: expect.any(Number) },
    ]);
    const snap = localRoom(gameId).snapshot();
    expect(snap.state.result).toEqual({ winner: seatB, reason: 'left' });
    // The history keeps the notice right before the forfeit line.
    expect(snap.log.slice(-2).map((item) => item.entry.kind)).toEqual(['banned', 'forfeit']);
    await until(() => expect(recordResultMock).toHaveBeenCalledTimes(1));
    expect(recordResultMock).toHaveBeenCalledWith({
      winnerUserId: 'u-bob',
      loserUserId: 'u-amy',
      format: 'standard',
    });
    expect(b.room.connection.isOpen).toBe(true);
    await until(() => expect(isSeatedIn(gameId, 'u-amy')).toBe(false));
  });

  it('banned before the game runs: the notice only, no result', async () => {
    const { gameId, b, seatB } = await pair();
    const logB = collect<RoomLogItem>(b.room, GAME_LOG);
    await kickBannedUser('u-bob');
    await until(() => expect(logB).toHaveLength(1));
    expect(logB[0]!.entry).toEqual({ kind: 'banned', seat: seatB });
    await settle();
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
  });

  it('a banned user who is not in the room changes nothing', async () => {
    const { gameId, a, b } = await playing();
    await kickBannedUser('u-cat');
    await settle();
    expect(localRoom(gameId).snapshot().state.result).toBeNull();
    expect(a.room.connection.isOpen && b.room.connection.isOpen).toBe(true);
  });
});

describe('GameRoom "Look at top card" (ADR-085, divergence #125)', () => {
  const closed = { deck: false, eggDeck: false };
  const peekOf = (room: ClientRoom) => collect<PilePeekStatus>(room, GAME_PILE_PEEK);

  it('the owner opens and closes its look; everyone gets the pile flags, never the card', async () => {
    const { gameId, a, b, seatA, seatB } = await playing();
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    const [pa, pb, pc] = [peekOf(a.room), peekOf(b.room), peekOf(cat.room)];
    const top = localRoom(gameId).snapshot().state.players[seatA].deck[0]!;
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: top.uid });
    for (const p of [pa, pb, pc]) await until(() => expect(p).toHaveLength(1));
    expect(pb[0]!.seats[seatA]).toEqual({ deck: true, eggDeck: false });
    expect(pb[0]!.seats[seatB]).toEqual(closed);
    expect(JSON.stringify(pc[0])).not.toContain(top.uid);
    expect(JSON.stringify(pc[0])).not.toContain(top.cardId);
    // the same request again changes nothing: no broadcast
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: top.uid });
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: false });
    await until(() => expect(pb).toHaveLength(2));
    expect(pb[1]!.seats[seatA]).toEqual(closed);
    await settle();
    expect(pb).toHaveLength(2);
  });

  it('authority: spectators, stale top cards, junk and looks before the game runs are dropped', async () => {
    const { gameId, a, b, seatA } = await pair();
    const pb = peekOf(b.room);
    const top = () => localRoom(gameId).snapshot().state.players[seatA].deck[0]!;
    // mulligan stage (boot stage 2): not running yet
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: top().uid });
    await settle();
    expect(pb).toHaveLength(0);
    a.room.send(GAME_MULLIGAN, { wanted: false });
    b.room.send(GAME_MULLIGAN, { wanted: false });
    await until(() => expect(b.actions.at(-1)).toMatchObject({ type: 'setBootStage', stage: 3 }));
    const cat = await join(gameId, 'tok-cat');
    await until(() => expect(cat.snapshots).toHaveLength(1));
    cat.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: top().uid });
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: 'not-the-top' });
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true });
    a.room.send(GAME_PILE_PEEK, { pile: 'trash', open: true, uid: top().uid });
    a.room.send(GAME_PILE_PEEK, 'junk');
    // the opponent's top card is not the own pile's
    const theirs = localRoom(gameId).snapshot().state.players[seatA === 0 ? 1 : 0].deck[0]!;
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: theirs.uid });
    await settle();
    expect(pb).toHaveLength(0);
    expect(localRoom(gameId).pilePeekStatus().seats).toEqual([closed, closed]);
  });

  it('ends when its top card leaves the pile (after the action) or the game has a result', async () => {
    const { gameId, a, b, seatA } = await playing();
    const pb = peekOf(b.room);
    const order: string[] = [];
    b.room.onMessage(GAME_ACTION, () => order.push('action'));
    b.room.onMessage(GAME_PILE_PEEK, () => order.push('peek'));
    const state = () => localRoom(gameId).snapshot().state.players[seatA];
    a.room.send(GAME_PILE_PEEK, { pile: 'deck', open: true, uid: state().deck[0]!.uid });
    a.room.send(GAME_PILE_PEEK, { pile: 'eggDeck', open: true, uid: state().eggDeck[0]!.uid });
    await until(() => expect(pb.at(-1)?.seats[seatA]).toEqual({ deck: true, eggDeck: true }));
    // a card put under the deck keeps it open
    const hand = state().hand[0]!;
    a.room.send(GAME_ACTION, {
      type: 'moveCard',
      seat: seatA,
      uid: hand.uid,
      to: { kind: 'pile', zone: 'deck', position: 'bottom' },
    });
    await until(() => expect(b.actions).toHaveLength(1));
    // the peeked card dragged into the hand: the deck look ends, the egg look stays
    order.length = 0;
    a.room.send(GAME_ACTION, {
      type: 'moveCard',
      seat: seatA,
      uid: state().deck[0]!.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
    await until(() => expect(pb.at(-1)?.seats[seatA]).toEqual({ deck: false, eggDeck: true }));
    expect(order).toEqual(['action', 'peek']);
    a.room.send(GAME_ACTION, { type: 'surrender', seat: seatA });
    await until(() => expect(pb.at(-1)?.seats[seatA]).toEqual(closed));
  });

  it("sends the status on join and snapshot request; the seat's last connection leaving ends it", async () => {
    const { gameId, a, b, seatA } = await playing();
    const top = localRoom(gameId).snapshot().state.players[seatA].eggDeck[0]!;
    a.room.send(GAME_PILE_PEEK, { pile: 'eggDeck', open: true, uid: top.uid });
    await until(() => expect(localRoom(gameId).pilePeekStatus().seats[seatA].eggDeck).toBe(true));
    const cat = await join(gameId, 'tok-cat');
    const pc = peekOf(cat.room);
    cat.room.send(GAME_SNAPSHOT);
    await until(() => expect(pc.at(-1)?.seats[seatA]).toEqual({ deck: false, eggDeck: true }));
    const pb = peekOf(b.room);
    await a.room.leave();
    await until(() => expect(pb.at(-1)?.seats[seatA]).toEqual(closed));
  });
});
