import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room as ClientRoom } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  GAME_INFO,
  GAME_ROOM,
  QUICK_PLAY_MATCHED,
  QUICK_PLAY_QUEUED,
  QUICK_PLAY_REPLACED_CODE,
  QUICK_PLAY_ROOM,
  STARTER_DECKS,
  type GameRoomInfo,
  type QuickPlayMatched,
  type QuickPlayQueued,
} from '@drasil/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GameRoom } from '../src/rooms/GameRoom';
import { QuickPlayRoom } from '../src/rooms/QuickPlayRoom';
import { allGames } from '../src/rooms/lobbyRegistry';
import { loadQuickPlayDeck } from '../src/rooms/quickPlayDecks';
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

let cardsLoaded = true;
vi.mock('../src/cards/cardIndex', async () => {
  const { indexCards } = await import('@drasil/shared');
  const index = indexCards([]);
  return { getCardIndex: () => (cardsLoaded ? index : null), getStarterDtos: () => null };
});

// The deck repository: `mine:*` decks of Amy / Bob / Cat; the real starter registry otherwise.
vi.mock('../src/rooms/quickPlayDecks', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/rooms/quickPlayDecks')>();
  const { allowedFormats, indexCards } = await import('@drasil/shared');
  const own = (main: string[]) => ({
    kind: 'mine' as const,
    name: 'Own',
    main,
    egg: ['ST7-01'],
    mainSleeveId: 'default-black',
    eggSleeveId: 'koromon',
    // As the deck routes store them (ADR-080).
    allowedFormats: allowedFormats({ main, egg: ['ST7-01'] }, indexCards([])),
    hasCustomCards: main.some((id) => id.startsWith('CUSTOM-')),
  });
  const decks: Record<string, ReturnType<typeof own>> = {
    'mine:ready': own(Array<string>(50).fill('ST7-02')),
    'mine:restricted': own([...Array<string>(49).fill('ST7-02'), 'BT5-109']),
    'mine:incomplete': own(Array<string>(12).fill('ST7-02')),
    'mine:custom': own([...Array<string>(49).fill('ST7-02'), 'CUSTOM-001']),
  };
  return {
    loadQuickPlayDeck: vi.fn(async (userId: string, key: string) => {
      if (key.startsWith('starter:')) return real.loadQuickPlayDeck(userId, key);
      return decks[key] ?? null;
    }),
  };
});

// Blocks (ADR-075): pairs `[blocker, blocked]`; `blockedEither` answers both directions.
const blockPairs: [string, string][] = [];
vi.mock('../src/friends/friendStore', () => ({
  blockedEither: vi.fn(async (userId: string) =>
    blockPairs.flatMap(([a, b]) => (a === userId ? [b] : b === userId ? [a] : [])),
  ),
}));

const STARTER_KEY = 'starter:starter-gallantmon';

let server: Server;
let client: Client;
const open: ClientRoom[] = [];

beforeAll(async () => {
  const port = await freePort();
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(QUICK_PLAY_ROOM, QuickPlayRoom).filterBy(['format']);
  server.define(GAME_ROOM, GameRoom);
  await server.listen(port);
  client = new Client(`ws://localhost:${port}`);
});

afterEach(async () => {
  cardsLoaded = true;
  blockPairs.length = 0;
  const stillOpen = open.splice(0).filter((room) => room.connection.isOpen);
  await Promise.all(stillOpen.map((room) => room.leave()));
  await settle(30);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function queue(token: string, format: string, deckKey?: string) {
  const options = deckKey === undefined ? { token, format } : { token, format, deckKey };
  const room = await client.joinOrCreate(QUICK_PLAY_ROOM, options);
  room.reconnection.enabled = false;
  open.push(room);
  const queued = collect<QuickPlayQueued>(room, QUICK_PLAY_QUEUED);
  const matched = collect<QuickPlayMatched>(room, QUICK_PLAY_MATCHED);
  let leftWith: number | null = null;
  room.onLeave((code) => (leftWith = code));
  return { room, queued, matched, leftCode: () => leftWith };
}

const waiting = async (format: string) => {
  const [listing] = await matchMaker.query({ name: QUICK_PLAY_ROOM, format } as never);
  if (!listing) return [];
  return (matchMaker.getLocalRoomById(listing.roomId) as QuickPlayRoom).waitingUserIds();
};

describe('QuickPlayRoom eligibility', () => {
  it('rejects missing / banned sessions', async () => {
    const opts = { format: 'standard', deckKey: 'mine:ready' };
    await expect(client.joinOrCreate(QUICK_PLAY_ROOM, opts)).rejects.toMatchObject({ code: 401 });
    await expect(
      client.joinOrCreate(QUICK_PLAY_ROOM, { ...opts, token: 'tok-banned' }),
    ).rejects.toMatchObject({ code: 403 });
  });

  it('rejects a bad format or deck key and an unknown deck', async () => {
    const join = (format: unknown, deckKey: unknown) =>
      client.joinOrCreate(QUICK_PLAY_ROOM, { token: 'tok-amy', format, deckKey });
    await expect(join('casual', 'mine:ready')).rejects.toMatchObject({ code: 400 });
    await expect(join('standard', 42)).rejects.toMatchObject({ code: 400 });
    await expect(join('standard', 'mine:nope')).rejects.toMatchObject({
      code: 404,
      message: 'deck_not_found',
    });
  });

  it('Standard: a ready own deck or a starter is accepted; restricted / incomplete are rejected', async () => {
    for (const key of ['mine:restricted', 'mine:incomplete']) {
      await expect(
        client.joinOrCreate(QUICK_PLAY_ROOM, {
          token: 'tok-amy',
          format: 'standard',
          deckKey: key,
        }),
      ).rejects.toMatchObject({ code: 422, message: 'deck_not_eligible' });
    }
    const amy = await queue('tok-amy', 'standard', 'mine:ready');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    await amy.room.leave();
    const starter = await queue('tok-bob', 'standard', STARTER_KEY);
    await until(() => expect(starter.queued.at(-1)).toEqual({ count: 1 }));
  });

  it('Starter Deck only: no deck needed, none loaded; a sent deck key is ignored (ADR-066)', async () => {
    const loads = vi.mocked(loadQuickPlayDeck);
    loads.mockClear();
    const amy = await queue('tok-amy', 'starter');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    await amy.room.leave();
    const bob = await queue('tok-bob', 'starter', 'mine:incomplete');
    await until(() => expect(bob.queued.at(-1)).toEqual({ count: 1 }));
    expect(loads).not.toHaveBeenCalled();
  });

  it('every deck format needs the format in the deck’s server-computed allowedFormats (human 2026-11-09)', async () => {
    // `mine:restricted` keeps the base rule but breaks the ban list: Unlimited only.
    for (const format of ['standard', 'highlander', 'pauper']) {
      await expect(
        client.joinOrCreate(QUICK_PLAY_ROOM, {
          token: 'tok-amy',
          format,
          deckKey: 'mine:restricted',
        }),
      ).rejects.toMatchObject({ code: 422, message: 'deck_not_eligible' });
    }
    for (const format of ['unlimited', 'highlander', 'pauper']) {
      await expect(
        client.joinOrCreate(QUICK_PLAY_ROOM, {
          token: 'tok-amy',
          format,
          deckKey: 'mine:incomplete',
        }),
      ).rejects.toMatchObject({ code: 422, message: 'deck_not_eligible' });
    }
    const amy = await queue('tok-amy', 'unlimited', 'mine:restricted');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    expect(await waiting('unlimited')).toEqual(['u-amy']);
  });

  it('"Unlimited + Custom Cards" is no Quick Play format and a custom deck plays in none (ADR-096)', async () => {
    for (const deckKey of ['mine:ready', 'mine:custom'])
      await expect(
        client.joinOrCreate(QUICK_PLAY_ROOM, { token: 'tok-amy', format: 'custom', deckKey }),
      ).rejects.toMatchObject({ code: 400 });
    for (const format of ['standard', 'unlimited', 'highlander', 'pauper'])
      await expect(
        client.joinOrCreate(QUICK_PLAY_ROOM, { token: 'tok-amy', format, deckKey: 'mine:custom' }),
      ).rejects.toMatchObject({ code: 422, message: 'deck_not_eligible' });
  });

  it('a deck format still needs a deck key', async () => {
    await expect(
      client.joinOrCreate(QUICK_PLAY_ROOM, { token: 'tok-amy', format: 'pauper' }),
    ).rejects.toMatchObject({ code: 400 });
  });

  it('Standard still needs a deck key', async () => {
    await expect(
      client.joinOrCreate(QUICK_PLAY_ROOM, { token: 'tok-amy', format: 'standard' }),
    ).rejects.toMatchObject({ code: 400 });
  });

  it('rejects with 503 while the card data is not loaded', async () => {
    cardsLoaded = false;
    await expect(
      client.joinOrCreate(QUICK_PLAY_ROOM, {
        token: 'tok-amy',
        format: 'standard',
        deckKey: 'mine:ready',
      }),
    ).rejects.toMatchObject({ code: 503 });
  });
});

describe('QuickPlayRoom matching', () => {
  it('pairs two users into one game room; both get the same gameId and leave the queue', async () => {
    const amy = await queue('tok-amy', 'standard', 'mine:ready');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    const bob = await queue('tok-bob', 'standard', STARTER_KEY);
    await until(() => expect(amy.matched).toHaveLength(1));
    await until(() => expect(bob.matched).toHaveLength(1));
    const { gameId } = amy.matched[0]!;
    expect(bob.matched[0]).toEqual({ gameId });
    // out of the queue at once (the clients leave the room themselves)
    expect(await waiting('standard')).toEqual([]);

    // the game room exists with exactly these two users seated
    const game = matchMaker.getLocalRoomById(gameId) as GameRoom;
    expect(game).toBeTruthy();
    const seats = game
      .info()
      .seats.map((s) => s.userId)
      .sort();
    expect(seats).toEqual(['u-amy', 'u-bob']);
    const deckNames = game.info().seats.map((s) => s.deckName);
    expect(deckNames).toContain('Own');
    // sleeves come from the server's own deck load: Amy's DB deck, Bob's starter registry entry
    const seatOf = (userId: string) => game.info().seats.find((s) => s.userId === userId)!;
    expect(seatOf('u-amy')).toMatchObject({
      mainSleeveId: 'default-black',
      eggSleeveId: 'koromon',
    });
    const starter = STARTER_DECKS.find((d) => `starter:${d.id}` === STARTER_KEY)!;
    expect(seatOf('u-bob')).toMatchObject({
      mainSleeveId: starter.mainSleeveId,
      eggSleeveId: starter.eggSleeveId,
    });
    // the Discord avatar only for a user who has the option on and unlocked (ADR-065)
    expect(seatOf('u-amy').discordAvatarUrl).toBe(
      'https://cdn.discordapp.com/avatars/d2/amyhash.png?size=128',
    );
    expect(seatOf('u-bob').discordAvatarUrl).toBeNull();
    // and the matched users can join it
    const joined = await client.joinById(gameId, { token: 'tok-bob' });
    open.push(joined);
    const info = collect<GameRoomInfo>(joined, GAME_INFO);
    await until(() => expect(info.length).toBeGreaterThan(0));
  });

  it('Starter: two deckless users are matched; the game room opens the deck-pick stage', async () => {
    const amy = await queue('tok-amy', 'starter');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    const bob = await queue('tok-bob', 'starter');
    await until(() => expect(amy.matched).toHaveLength(1));
    await until(() => expect(bob.matched).toHaveLength(1));
    const game = matchMaker.getLocalRoomById(amy.matched[0]!.gameId) as GameRoom;
    expect(game.info().format).toBe('starter');
    expect(game.info().seats.map((s) => s.deckName)).toEqual(['', '']);
    expect(game.deckPickStatus()).toMatchObject({ chosen: [null, null], resolved: null });
  });

  it('an unlocked user with the Discord avatar option off gets no URL in the seat info', async () => {
    const amy = await queue('tok-amy', 'standard', 'mine:ready');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    await queue('tok-cat', 'standard', 'mine:ready');
    await until(() => expect(amy.matched).toHaveLength(1));
    const game = matchMaker.getLocalRoomById(amy.matched[0]!.gameId) as GameRoom;
    const seatOf = (userId: string) => game.info().seats.find((s) => s.userId === userId)!;
    expect(seatOf('u-cat').discordAvatarUrl).toBeNull();
    expect(seatOf('u-amy').discordAvatarUrl).toMatch(/^https:\/\/cdn\.discordapp\.com\//);
  });

  it('formats are separate queues', async () => {
    await queue('tok-amy', 'standard', STARTER_KEY);
    const bob = await queue('tok-bob', 'starter');
    await settle();
    expect(bob.matched).toHaveLength(0);
    expect(await waiting('standard')).toEqual(['u-amy']);
    expect(await waiting('starter')).toEqual(['u-bob']);
  });

  it('pairs only within one format: Unlimited and Standard users with the same deck wait apart', async () => {
    const amy = await queue('tok-amy', 'standard', 'mine:ready');
    const bob = await queue('tok-bob', 'unlimited', 'mine:ready');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    await until(() => expect(bob.queued.at(-1)).toEqual({ count: 1 }));
    await settle();
    expect(amy.matched).toHaveLength(0);
    expect(bob.matched).toHaveLength(0);
    expect(await waiting('standard')).toEqual(['u-amy']);
    expect(await waiting('unlimited')).toEqual(['u-bob']);
    // A second Unlimited user is paired with Bob; Amy keeps waiting.
    const cat = await queue('tok-cat', 'unlimited', 'mine:ready');
    await until(() => expect(cat.matched).toHaveLength(1));
    expect(bob.matched).toEqual(cat.matched);
    expect(amy.matched).toHaveLength(0);
  });

  for (const format of ['unlimited', 'highlander', 'pauper', 'standard', 'starter'] as const) {
    it(`${format}: the game is set up like a custom room of that format and listed with it`, async () => {
      // The mocked `mine:ready` (50× ST7-02) is Standard / Unlimited only; for Highlander and
      // Pauper both loads answer with a deck whose stored formats hold the queue's format.
      const deckKey = format === 'starter' ? undefined : 'mine:ready';
      if (format === 'highlander' || format === 'pauper') {
        const legal = {
          kind: 'mine' as const,
          name: 'Own',
          main: Array<string>(50).fill('ST7-02'),
          egg: ['ST7-01'],
          mainSleeveId: 'default-black',
          eggSleeveId: 'koromon',
          allowedFormats: [format],
          hasCustomCards: false,
        };
        vi.mocked(loadQuickPlayDeck).mockResolvedValueOnce(legal).mockResolvedValueOnce(legal);
      }
      const amy = await queue('tok-amy', format, deckKey);
      await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
      await queue('tok-bob', format, deckKey);
      await until(() => expect(amy.matched).toHaveLength(1));
      const { gameId } = amy.matched[0]!;
      const game = matchMaker.getLocalRoomById(gameId) as GameRoom;
      // Deck formats play with the own decks (play mode Standard), Starter opens the deck pick.
      expect(game.info().format).toBe(format === 'starter' ? 'starter' : 'standard');
      expect(game.info().seats.map((s) => s.deckName)).toEqual(
        format === 'starter' ? ['', ''] : ['Own', 'Own'],
      );
      // The Spectate list shows the queue's format.
      const listing = allGames().find((g) => g.listing.gameId === gameId);
      expect(listing?.listing).toMatchObject({ format, title: null });
    });
  }

  it('cancel = leaving the queue room', async () => {
    const amy = await queue('tok-amy', 'standard', 'mine:ready');
    await until(async () => expect(await waiting('standard')).toEqual(['u-amy']));
    await amy.room.leave();
    await until(async () => expect(await waiting('standard')).toEqual([]));
    const bob = await queue('tok-bob', 'standard', 'mine:ready');
    await settle();
    expect(bob.matched).toHaveLength(0);
  });

  it('the same user twice: the newer connection replaces the older one, no self-match', async () => {
    const first = await queue('tok-amy', 'standard', 'mine:ready');
    const second = await queue('tok-amy', 'standard', STARTER_KEY);
    await until(() => expect(first.leftCode()).toBe(QUICK_PLAY_REPLACED_CODE));
    expect(second.matched).toHaveLength(0);
    expect(await waiting('standard')).toEqual(['u-amy']);
    await until(() => expect(second.queued.at(-1)).toEqual({ count: 1 }));
  });

  it('broadcasts the queue size to everyone waiting', async () => {
    const amy = await queue('tok-amy', 'starter');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    // a third user arrives after a pair: count drops back after matching
    const bob = await queue('tok-bob', 'starter');
    await until(() => expect(bob.matched).toHaveLength(1));
    const cat = await queue('tok-cat', 'starter');
    await until(() => expect(cat.queued.at(-1)).toEqual({ count: 1 }));
  });

  for (const [format, deck] of [
    ['standard', 'mine:ready'],
    ['starter', undefined],
  ] as const) {
    it(`${format}: never pairs two users when either blocks the other (ADR-075)`, async () => {
      blockPairs.push(['u-bob', 'u-amy']);
      const amy = await queue('tok-amy', format, deck);
      await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
      const bob = await queue('tok-bob', format, deck);
      await until(() => expect(bob.queued.at(-1)).toEqual({ count: 2 }));
      await settle();
      expect(amy.matched).toHaveLength(0);
      expect(bob.matched).toHaveLength(0);
      expect(await waiting(format)).toEqual(['u-amy', 'u-bob']);
      // A third user gets the oldest waiting player; the blocked one keeps waiting.
      const cat = await queue('tok-cat', format, deck);
      await until(() => expect(cat.matched).toHaveLength(1));
      expect(amy.matched).toEqual(cat.matched);
      expect(bob.matched).toHaveLength(0);
      expect(await waiting(format)).toEqual(['u-bob']);
    });
  }

  it('the block direction does not matter: blocked by the newcomer, the oldest is skipped', async () => {
    blockPairs.push(['u-cat', 'u-amy']);
    const amy = await queue('tok-amy', 'starter');
    await until(() => expect(amy.queued.at(-1)).toEqual({ count: 1 }));
    const cat = await queue('tok-cat', 'starter');
    await until(() => expect(cat.queued.at(-1)).toEqual({ count: 2 }));
    const bob = await queue('tok-bob', 'starter');
    await until(() => expect(bob.matched).toHaveLength(1));
    expect(amy.matched).toEqual(bob.matched);
    expect(cat.matched).toHaveLength(0);
  });
});
