import {
  BROWSE_PAGE_SIZE,
  EMPTY_STATISTICS,
  type DeckBrowsePage,
  type DeckBrowseQuery,
  type DeckDto,
  type PublicDeckDto,
} from '@drasil/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Public decks, Browse and votes (ADR-082). No DB: session validation is mocked (token =
 * `tok-<id>`, `ban` = banned u-ban) and `decks/publicDecks` is an in-memory store with the SQL's
 * semantics (visibility = published + no block either way; filter and order from the shared
 * `matchesBrowseFilter` / `compareBrowseOrder`). The own-deck lookup of `GET /:id` hits a fake db
 * that finds none (own decks are covered in decks.test.ts).
 */

interface FakeDeck {
  id: string;
  ownerId: string;
  name: string;
  isPublic: boolean;
  statistics: typeof EMPTY_STATISTICS;
  traits: string[] | null;
  allowedFormats: string[] | null;
  createdAt: Date;
}

const store = vi.hoisted(() => ({
  decks: [] as FakeDeck[],
  votes: [] as { deckId: string; userId: string }[],
  blocks: [] as { blockerId: string; blockedId: string }[],
  names: { u1: 'Ann', u2: 'Bob', u3: 'Cy' } as Record<string, string>,
}));

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) => {
    if (token === 'ban')
      return {
        session: { id: 's-ban', expiresAt: new Date(Date.now() + 3.6e6) },
        user: { id: 'u-ban', banned: true, banReason: 'spam' },
      };
    if (!token.startsWith('tok-')) return null;
    return {
      session: { id: `s-${token}`, expiresAt: new Date(Date.now() + 3.6e6) },
      user: { id: token.slice(4), banned: false, banReason: null },
    };
  }),
}));

const toRow = (d: FakeDeck) => ({
  ...d,
  main: ['BT1-009'],
  egg: [],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  position: 0,
  voteCount: store.votes.filter((v) => v.deckId === d.id).length,
  updatedAt: d.createdAt,
});

// The own-deck lookup of `GET /:id` (select … where id and owner): no own deck matches here.
vi.mock('../src/db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => [] }),
      }),
    }),
  },
}));

vi.mock('../src/decks/publicDecks', async () => {
  const { compareBrowseOrder: order, matchesBrowseFilter: matches } =
    await import('@drasil/shared');
  const blocked = (a: string, b: string) =>
    store.blocks.some(
      (x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a),
    );
  const visible = (viewer: string, d: FakeDeck) => d.isPublic && !blocked(viewer, d.ownerId);
  const row = (viewer: string, d: FakeDeck) => ({
    deck: toRow(d),
    ownerName: store.names[d.ownerId] ?? '?',
    votedByMe: store.votes.some((v) => v.deckId === d.id && v.userId === viewer),
  });
  return {
    browsePublicDecks: vi.fn(async (viewer: string, query: DeckBrowseQuery) => {
      const hits = store.decks
        .filter((d) => visible(viewer, d) && matches(d, query.filter))
        .map((d) => row(viewer, d))
        .sort((a, b) =>
          order(
            { votes: a.deck.voteCount, createdAt: a.deck.createdAt.toISOString(), id: a.deck.id },
            { votes: b.deck.voteCount, createdAt: b.deck.createdAt.toISOString(), id: b.deck.id },
          ),
        );
      const start = (query.page - 1) * query.pageSize;
      return { rows: hits.slice(start, start + query.pageSize), total: hits.length };
    }),
    findPublicDeck: vi.fn(async (viewer: string, id: string) => {
      const d = store.decks.find((x) => x.id === id && x.ownerId !== viewer);
      return d && visible(viewer, d) ? row(viewer, d) : null;
    }),
    setDeckPublic: vi.fn(async (owner: string, id: string, isPublic: boolean) => {
      const d = store.decks.find((x) => x.id === id && x.ownerId === owner);
      if (!d) return null;
      d.isPublic = isPublic;
      return toRow(d);
    }),
    setDeckVote: vi.fn(async (viewer: string, id: string, up: boolean) => {
      const d = store.decks.find((x) => x.id === id);
      if (!d || !visible(viewer, d)) return { status: 'not_found' };
      if (d.ownerId === viewer) return { status: 'own_deck' };
      const at = store.votes.findIndex((v) => v.deckId === id && v.userId === viewer);
      if (up && at < 0) store.votes.push({ deckId: id, userId: viewer });
      if (!up && at >= 0) store.votes.splice(at, 1);
      return {
        status: 'ok',
        votes: store.votes.filter((v) => v.deckId === id).length,
        votedByMe: up,
      };
    }),
  };
});

const { app } = await import('../src/http/app');

const send = (method: string, path: string, body?: unknown, token = 'tok-u1') =>
  app.request(path, {
    method,
    headers: { Cookie: `drasil_session=${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const browse = async (query = '', token = 'tok-u1') => {
  const res = await send('GET', `/api/decks/browse${query}`, undefined, token);
  expect(res.status).toBe(200);
  return (await res.json()) as DeckBrowsePage;
};
const ids = (page: DeckBrowsePage) => page.items.map((d) => d.id);

let clock = 0;
const deck = (id: string, ownerId: string, over: Partial<FakeDeck> = {}): FakeDeck => ({
  id,
  ownerId,
  name: `Deck ${id}`,
  isPublic: true,
  statistics: { ...EMPTY_STATISTICS, red: 1 },
  traits: [],
  allowedFormats: ['unlimited'],
  // each next deck is one minute newer
  createdAt: new Date(Date.UTC(2026, 10, 1, 0, clock++)),
  ...over,
});

beforeEach(() => {
  clock = 0;
  store.votes = [];
  store.blocks = [];
  store.decks = [];
});

describe('PUT /api/decks/:id/public', () => {
  beforeEach(() => {
    store.decks = [deck('a', 'u1', { isPublic: false }), deck('b', 'u2', { isPublic: false })];
  });

  it('the owner publishes and unpublishes; the DTO carries isPublic', async () => {
    let res = await send('PUT', '/api/decks/a/public', { public: true });
    expect(res.status).toBe(200);
    expect(((await res.json()) as DeckDto).isPublic).toBe(true);
    expect(store.decks[0]!.isPublic).toBe(true);
    res = await send('PUT', '/api/decks/a/public', { public: false });
    expect(((await res.json()) as DeckDto).isPublic).toBe(false);
  });

  it('owner only: a foreign, unknown or starter id is 404', async () => {
    expect((await send('PUT', '/api/decks/b/public', { public: true })).status).toBe(404);
    expect(store.decks[1]!.isPublic).toBe(false);
    expect((await send('PUT', '/api/decks/zzz/public', { public: true })).status).toBe(404);
    expect((await send('PUT', '/api/decks/starter-x/public', { public: true })).status).toBe(404);
  });

  it('400 without a boolean, 401 without a session, 403 when banned', async () => {
    expect((await send('PUT', '/api/decks/a/public', { public: 'yes' })).status).toBe(400);
    expect((await send('PUT', '/api/decks/a/public', { public: true }, 'nope')).status).toBe(401);
    expect((await send('PUT', '/api/decks/a/public', { public: true }, 'ban')).status).toBe(403);
  });
});

describe('GET /api/decks/browse', () => {
  it('401 without a session', async () => {
    expect((await send('GET', '/api/decks/browse', undefined, 'nope')).status).toBe(401);
  });

  it('published decks of every user incl. my own, unpublished hidden, with owner and votes', async () => {
    store.decks = [
      deck('mine', 'u1'),
      deck('hidden', 'u2', { isPublic: false }),
      deck('bob', 'u2'),
    ];
    store.votes = [{ deckId: 'bob', userId: 'u1' }];
    const page = await browse();
    expect(page.total).toBe(2);
    expect(ids(page)).toEqual(['bob', 'mine']);
    const bob = page.items[0] as PublicDeckDto;
    expect(bob).toMatchObject({ ownerId: 'u2', ownerName: 'Bob', votes: 1, votedByMe: true });
    expect(page.items[1]).toMatchObject({ ownerName: 'Ann', votes: 0, votedByMe: false });
  });

  it('order: most votes first, ties newest created first', async () => {
    store.decks = [deck('old', 'u2'), deck('mid', 'u2'), deck('new', 'u3'), deck('top', 'u2')];
    store.votes = [
      { deckId: 'old', userId: 'u1' },
      { deckId: 'old', userId: 'u3' },
      { deckId: 'mid', userId: 'u1' },
      { deckId: 'new', userId: 'u1' },
    ];
    expect(ids(await browse())).toEqual(['old', 'new', 'mid', 'top']);
  });

  it('hides decks of users I block and of users who block me', async () => {
    store.decks = [deck('b', 'u2'), deck('c', 'u3'), deck('mine', 'u1')];
    store.blocks = [
      { blockerId: 'u1', blockedId: 'u2' },
      { blockerId: 'u3', blockedId: 'u1' },
    ];
    expect(ids(await browse())).toEqual(['mine']);
    // u2 does not see u1's deck either (u1 blocks u2)
    expect(ids(await browse('', 'tok-u2'))).toEqual(['c', 'b']);
  });

  it('filters: name, colours (excluding / including), trait, format', async () => {
    store.decks = [
      deck('red', 'u2', {
        name: 'Red Dragons',
        statistics: { ...EMPTY_STATISTICS, red: 30 },
        traits: ['DRAGON'],
        allowedFormats: ['standard', 'unlimited'],
      }),
      deck('rb', 'u2', {
        name: 'Purple Haze',
        statistics: { ...EMPTY_STATISTICS, red: 10, blue: 10 },
        traits: ['DATA'],
        allowedFormats: ['unlimited', 'pauper'],
      }),
      deck('blue', 'u3', {
        name: 'Blue Wave',
        statistics: { ...EMPTY_STATISTICS, blue: 20 },
        traits: null,
        allowedFormats: null,
      }),
    ];
    expect(ids(await browse('?name=DRAG'))).toEqual(['red']);
    expect(ids(await browse('?colors=red&colorMode=exclude'))).toEqual(['blue']);
    // the default mode is excluding
    expect(ids(await browse('?colors=blue'))).toEqual(['red']);
    expect(ids(await browse('?colors=red,blue&colorMode=include'))).toEqual(['rb']);
    expect(ids(await browse('?colors=blue&colorMode=include'))).toEqual(['blue', 'rb']);
    expect(ids(await browse('?trait=dragon'))).toEqual(['red']);
    expect(ids(await browse('?format=pauper'))).toEqual(['rb']);
    expect(ids(await browse('?format=standard&name=purple'))).toEqual([]);
    // unknown values are dropped (no filter)
    expect((await browse('?format=vintage&colors=pink')).total).toBe(3);
  });

  it('paginates with total; pageSize is capped at BROWSE_PAGE_SIZE', async () => {
    store.decks = Array.from({ length: 45 }, (_, i) =>
      deck(`d${String(i).padStart(2, '0')}`, 'u2'),
    );
    const first = await browse();
    expect(first.total).toBe(45);
    expect(first.items).toHaveLength(BROWSE_PAGE_SIZE);
    // newest first: the last created deck leads
    expect(first.items[0]!.id).toBe('d44');
    expect((await browse('?page=3')).items.map((d) => d.id)).toEqual([
      'd04',
      'd03',
      'd02',
      'd01',
      'd00',
    ]);
    expect((await browse('?pageSize=10&page=2')).items[0]!.id).toBe('d34');
    expect((await browse('?pageSize=500')).items).toHaveLength(BROWSE_PAGE_SIZE);
    expect((await browse('?page=9')).items).toEqual([]);
  });
});

describe('GET /api/decks/:id of another user', () => {
  it('a published, visible deck as PublicDeckDto; unpublished and blocked are 404', async () => {
    store.decks = [deck('pub', 'u2'), deck('priv', 'u2', { isPublic: false }), deck('c', 'u3')];
    store.blocks = [{ blockerId: 'u3', blockedId: 'u1' }];
    const res = await send('GET', '/api/decks/pub');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: 'pub',
      ownerId: 'u2',
      ownerName: 'Bob',
      isPublic: true,
      votes: 0,
      votedByMe: false,
    });
    expect((await send('GET', '/api/decks/priv')).status).toBe(404);
    expect((await send('GET', '/api/decks/c')).status).toBe(404);
  });
});

describe('PUT /api/decks/:id/vote', () => {
  beforeEach(() => {
    store.decks = [deck('b', 'u2'), deck('priv', 'u2', { isPublic: false }), deck('mine', 'u1')];
  });

  it('toggles my upvote (idempotent both ways)', async () => {
    let res = await send('PUT', '/api/decks/b/vote', { up: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ votes: 1, votedByMe: true });
    expect(await (await send('PUT', '/api/decks/b/vote', { up: true })).json()).toEqual({
      votes: 1,
      votedByMe: true,
    });
    expect(await (await send('PUT', '/api/decks/b/vote', { up: true }, 'tok-u3')).json()).toEqual({
      votes: 2,
      votedByMe: true,
    });
    res = await send('PUT', '/api/decks/b/vote', { up: false });
    expect(await res.json()).toEqual({ votes: 1, votedByMe: false });
    expect(await (await send('PUT', '/api/decks/b/vote', { up: false })).json()).toEqual({
      votes: 1,
      votedByMe: false,
    });
  });

  it('own deck: 403 own_deck; unpublished, unknown, blocked: 404', async () => {
    const own = await send('PUT', '/api/decks/mine/vote', { up: true });
    expect(own.status).toBe(403);
    expect(await own.json()).toEqual({ error: 'own_deck' });
    expect((await send('PUT', '/api/decks/priv/vote', { up: true })).status).toBe(404);
    expect((await send('PUT', '/api/decks/zzz/vote', { up: true })).status).toBe(404);
    store.blocks = [{ blockerId: 'u2', blockedId: 'u1' }];
    expect((await send('PUT', '/api/decks/b/vote', { up: true })).status).toBe(404);
    expect(store.votes).toEqual([]);
  });

  it('400 without a boolean, 403 when banned', async () => {
    expect((await send('PUT', '/api/decks/b/vote', {})).status).toBe(400);
    expect((await send('PUT', '/api/decks/b/vote', { up: true }, 'ban')).status).toBe(403);
  });
});
