import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_STATISTICS,
  FALLBACK_CARD,
  MAX_DECKS,
  STARTER_DECKS,
  type Card,
  type DeckDto,
  type StarterDeckDto,
} from '@drasil/shared';

// No DB: session validation is mocked ('tok' = u1, 'ban' = banned u3) and `db` is an in-memory
// fake over `rows`, filtered by the string params of the route's where clause (owner, id).
vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) =>
    token === 'tok' || token === 'ban'
      ? {
          session: { id: 's1', expiresAt: new Date(Date.now() + 3.6e6) },
          user:
            token === 'tok'
              ? { id: 'u1', banned: false, banReason: null }
              : { id: 'u3', banned: true, banReason: 'x' },
        }
      : null,
  ),
}));

type Row = Record<string, unknown> & { id: string; ownerId: string };

const STATS = { ...EMPTY_STATISTICS, main: 2, egg: 1, digimon: 2, lv3: 2, red: 3 };
const row = (id: string, ownerId: string, over: Partial<Row> = {}): Row => ({
  id,
  ownerId,
  name: `Deck ${id}`,
  main: ['BT1-009', 'BT1-009'],
  egg: ['ST7-01'],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: STATS,
  allowedFormats: ['unlimited'],
  isPublic: false,
  traits: [],
  voteCount: 0,
  position: 0,
  createdAt: new Date('2026-10-18T10:00:00Z'),
  updatedAt: new Date('2026-10-18T11:00:00Z'),
  ...over,
});
let rows: Row[] = [];

// Reads `eq(column, value)` params out of drizzle's SQL object: the routes filter by owner (and by
// id for one deck), so matching every bound string param against id/ownerId is enough here.
function boundParams(where: unknown): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as { queryChunks?: unknown[]; value?: unknown; constructor: { name: string } };
    if (n.constructor.name === 'Param' && typeof n.value === 'string') out.push(n.value);
    n.queryChunks?.forEach(walk);
  };
  walk(where);
  return out;
}
const matching = (where: unknown) => {
  const params = boundParams(where);
  return rows.filter(
    (r) => params.includes(r.ownerId) && (params.length === 1 || params.includes(r.id)),
  );
};

// Every bound param of a drizzle SQL object in order (strings and numbers).
function allParams(node: unknown, out: unknown[] = []): unknown[] {
  // `sql` template values that are not SQL / columns stay raw (string, number) in queryChunks.
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(node);
    return out;
  }
  if (!node || typeof node !== 'object') return out;
  const n = node as { queryChunks?: unknown[]; value?: unknown; constructor: { name: string } };
  if (n.constructor.name === 'Param') out.push(n.value);
  n.queryChunks?.forEach((chunk) => allParams(chunk, out));
  return out;
}

/** The display order the list route asks for: position, creation, id. */
const byDisplayOrder = (a: Row, b: Row) =>
  (a.position as number) - (b.position as number) ||
  (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime() ||
  a.id.localeCompare(b.id);

// Other users' published decks (ADR-082) are covered in publicDecks.test.ts; here none is visible.
vi.mock('../src/decks/publicDecks', () => ({ findPublicDeck: vi.fn(async () => null) }));

let transactions = 0;
let lockedSelects = 0;

vi.mock('../src/db/client', () => {
  const fake = {
    select: () => ({
      from: () => ({
        where: (where: unknown) => {
          const result = matching(where);
          return Object.assign(Promise.resolve(result), {
            orderBy: async () => [...result].sort(byDisplayOrder),
            limit: async () => result,
            for: async () => {
              lockedSelects++;
              return result;
            },
          });
        },
      }),
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        returning: async () => {
          const created = {
            id: `new${rows.length}`,
            createdAt: new Date('2026-10-20T10:00:00Z'),
            updatedAt: new Date('2026-10-20T10:00:00Z'),
            ...values,
          } as unknown as Row;
          rows.push(created);
          return [created];
        },
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        // `position: case id when $id then $i … end` (the order route): evaluated per row.
        const caseParams = typeof values.position === 'object' ? allParams(values.position) : null;
        const apply = (r: Row) => {
          if (!caseParams) return Object.assign(r, values);
          const at = caseParams.indexOf(r.id);
          Object.assign(r, { position: at < 0 ? null : caseParams[at + 1] });
        };
        const run = (where: unknown) => {
          const hit = matching(where);
          hit.forEach(apply);
          return hit;
        };
        return {
          where: (where: unknown) =>
            Object.assign(
              Promise.resolve().then(() => run(where)),
              {
                returning: async () => run(where),
              },
            ),
        };
      },
    }),
    delete: () => ({
      where: (where: unknown) => ({
        returning: async () => {
          const hit = matching(where);
          rows = rows.filter((r) => !hit.includes(r));
          return hit.map((r) => ({ id: r.id }));
        },
      }),
    }),
    transaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      transactions++;
      return fn(fake);
    },
  };
  return { db: fake };
});

const { app } = await import('../src/http/app');
const { resetCardStore, setCards } = await import('../src/cards/cardStore');
const auth = { Cookie: 'drasil_session=tok' };

const RARITY: Record<string, Card['rarity']> = {
  'BT1-009': 'C',
  'ST7-09': 'SR',
  'ST1-16': 'U',
  'ST7-01': 'U',
};
const card = (id: string, cardType: string, level: number | null, color = ['Red']): Card => ({
  ...FALLBACK_CARD,
  rarity: RARITY[id] ?? null,
  uniqueCardNumber: id,
  cardNumber: id,
  name: id,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType,
  level,
  color,
});
const CARDS = [
  card('BT1-009', 'Digimon', 3),
  card('ST7-09', 'Digimon', 6, ['Red', 'Blue']),
  card('ST1-16', 'Option', null),
  card('ST7-01', 'Digi-Egg', 2),
];

const send = (method: string, path: string, body?: unknown, cookie = 'tok') =>
  app.request(path, {
    method,
    headers: { Cookie: `drasil_session=${cookie}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const valid = { name: 'My Deck', main: ['ST1-16', 'BT1-009', 'ST7-09'], egg: ['ST7-01'] };

beforeEach(() => {
  rows = [row('d1', 'u1'), row('d2', 'u2')];
  transactions = 0;
  lockedSelects = 0;
  resetCardStore();
  setCards(CARDS);
});

describe('GET /api/decks', () => {
  it('401 without a session', async () => {
    expect((await app.request('/api/decks')).status).toBe(401);
    expect((await app.request('/api/decks/d1')).status).toBe(401);
    expect((await app.request('/api/decks/quota')).status).toBe(401);
    expect((await app.request('/api/decks/starters')).status).toBe(401);
    expect((await send('POST', '/api/decks', valid, 'nope')).status).toBe(401);
  });

  it('lists only own decks, with statistics', async () => {
    const res = await app.request('/api/decks', { headers: auth });
    expect(res.status).toBe(200);
    const body = (await res.json()) as DeckDto[];
    expect(body.map((d) => d.id)).toEqual(['d1']);
    expect(body[0]!.statistics).toEqual(STATS);
  });

  it('200 for an own deck as DeckDto', async () => {
    const res = await app.request('/api/decks/d1', { headers: auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: 'd1',
      ownerId: 'u1',
      name: 'Deck d1',
      main: ['BT1-009', 'BT1-009'],
      egg: ['ST7-01'],
      coverCardNumber: 'BT1-009',
      mainSleeveId: 'default',
      eggSleeveId: 'default',
      statistics: STATS,
      allowedFormats: ['unlimited'],
      isPublic: false,
      createdAt: '2026-10-18T10:00:00.000Z',
      updatedAt: '2026-10-18T11:00:00.000Z',
    });
  });

  it('a row from before 0012 (no formats yet) is computed on read (ADR-080)', async () => {
    rows[0]!.allowedFormats = null;
    rows[0]!.main = Array<string>(50).fill('BT1-009');
    const body = (await (await app.request('/api/decks/d1', { headers: auth })).json()) as DeckDto;
    expect(body.allowedFormats).toEqual(['standard', 'unlimited', 'pauper']);
  });

  it('a row from before 0005 ({} statistics) is computed on read', async () => {
    rows[0]!.statistics = {};
    const body = (await (await app.request('/api/decks/d1', { headers: auth })).json()) as DeckDto;
    expect(body.statistics).toMatchObject({ main: 2, egg: 1, digimon: 2, lv3: 2, red: 3 });
  });

  it('404 for a foreign deck (no 403)', async () => {
    const res = await app.request('/api/decks/d2', { headers: auth });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('404 for an unknown id', async () => {
    expect((await app.request('/api/decks/nope', { headers: auth })).status).toBe(404);
  });

  it('404 for a starter id', async () => {
    const res = await app.request('/api/decks/starter-gallantmon', { headers: auth });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});

describe('GET /api/decks/quota', () => {
  it('own deck count and the limit', async () => {
    const res = await app.request('/api/decks/quota', { headers: auth });
    expect(await res.json()).toEqual({ count: 1, max: MAX_DECKS });
  });
});

describe('GET /api/decks/starters', () => {
  it('every starter deck with statistics from the card set', async () => {
    const res = await app.request('/api/decks/starters', { headers: auth });
    expect(res.status).toBe(200);
    const body = (await res.json()) as StarterDeckDto[];
    expect(body).toHaveLength(STARTER_DECKS.length);
    expect(body.map((d) => d.id)).toEqual(STARTER_DECKS.map((d) => d.id));
    // the four legacy starters keep their ids
    for (const id of [
      'starter-gallantmon',
      'starter-beelzemon',
      'starter-dragon-of-courage',
      'starter-vortex-warriors',
    ])
      expect(body.map((d) => d.id)).toContain(id);
    const gallantmon = body.find((d) => d.id === 'starter-gallantmon')!;
    expect(gallantmon).toMatchObject({
      ownerId: null,
      name: STARTER_DECKS.find((d) => d.id === 'starter-gallantmon')!.name,
      coverCardNumber: 'ST7-09',
    });
    expect(gallantmon.main).toHaveLength(50);
    // ADR-080: computed per card set; this test set has no rarities for ST-7, so no Pauper
    expect(gallantmon.allowedFormats).toEqual(['standard', 'unlimited']);
    expect(gallantmon.statistics.main).toBe(50);
    expect(gallantmon.statistics.egg).toBe(gallantmon.egg.length);
  });

  it('recomputed when the card set changes', async () => {
    const before = (await (
      await app.request('/api/decks/starters', { headers: auth })
    ).json()) as StarterDeckDto[];
    setCards([...CARDS, card('ST7-02', 'Digimon', 3, ['Blue'])]);
    const after = (await (
      await app.request('/api/decks/starters', { headers: auth })
    ).json()) as StarterDeckDto[];
    // ST7-02 is in Gallantmon (ST-7), the last deck since the list runs newest first
    const gallantmon = (list: StarterDeckDto[]) => list.find((d) => d.id === 'starter-gallantmon')!;
    expect(gallantmon(after).statistics).not.toEqual(gallantmon(before).statistics);
  });

  it('503 before the card set is loaded', async () => {
    resetCardStore();
    const res = await app.request('/api/decks/starters', { headers: auth });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'cards_unavailable' });
  });
});

describe('POST /api/decks', () => {
  it('201 with default cover and sleeves, server-side statistics', async () => {
    const res = await send('POST', '/api/decks', valid);
    expect(res.status).toBe(201);
    const body = (await res.json()) as DeckDto;
    expect(body).toMatchObject({
      ownerId: 'u1',
      name: 'My Deck',
      main: valid.main,
      egg: valid.egg,
      coverCardNumber: 'ST7-09',
      mainSleeveId: 'default',
      eggSleeveId: 'default',
    });
    expect(body.statistics).toEqual({
      ...EMPTY_STATISTICS,
      main: 3,
      egg: 1,
      digimon: 2,
      option: 1,
      lv3: 1,
      lv6: 1,
      red: 4,
      blue: 1,
    });
    expect(rows).toHaveLength(3);
  });

  it('allowed formats are computed server-side; a client value is ignored (ADR-080)', async () => {
    const commons = { name: 'Commons', main: Array<string>(50).fill('BT1-009'), egg: ['ST7-01'] };
    const res = await send('POST', '/api/decks', { ...commons, allowedFormats: ['highlander'] });
    expect(res.status).toBe(201);
    const body = (await res.json()) as DeckDto;
    expect(body.allowedFormats).toEqual(['standard', 'unlimited', 'pauper']);
    expect(rows.at(-1)!.allowedFormats).toEqual(['standard', 'unlimited', 'pauper']);
    // an SR card: no Pauper; only 3 cards: nothing
    const rare = { ...commons, main: [...commons.main.slice(1), 'ST7-09'] };
    expect(
      ((await (await send('POST', '/api/decks', rare)).json()) as DeckDto).allowedFormats,
    ).toEqual(['standard', 'unlimited']);
    expect(
      ((await (await send('POST', '/api/decks', valid)).json()) as DeckDto).allowedFormats,
    ).toEqual([]);
  });

  it('stores the trait keys on POST and PUT (ADR-082); unknown cards add none', async () => {
    setCards(
      CARDS.map((c) => ({
        ...c,
        digiType: c.uniqueCardNumber === 'BT1-009' ? ['Dragon', 'Vaccine'] : ['Rookie '],
      })),
    );
    expect((await send('POST', '/api/decks', valid)).status).toBe(201);
    expect(rows.at(-1)!.traits).toEqual(['DRAGON', 'ROOKIE', 'VACCINE']);
    await send('PUT', '/api/decks/d1', { ...valid, main: ['BT1-009', 'XX-404'], egg: [] });
    expect(rows[0]!.traits).toEqual(['DRAGON', 'VACCINE']);
  });

  it('keeps a given cover and sleeves', async () => {
    const res = await send('POST', '/api/decks', {
      ...valid,
      coverCardNumber: 'P-038_P4-J',
      mainSleeveId: 'guilmon',
      eggSleeveId: 'koromon',
    });
    expect(await res.json()).toMatchObject({
      coverCardNumber: 'P-038_P4-J',
      mainSleeveId: 'guilmon',
      eggSleeveId: 'koromon',
    });
  });

  it('unknown ids count as fallback cards in the statistics', async () => {
    const res = await send('POST', '/api/decks', { ...valid, main: ['NOPE-1'], egg: [] });
    const body = (await res.json()) as DeckDto;
    expect(body.statistics).toMatchObject({ main: 1, digimon: 1, red: 0 });
  });

  it.each([
    ['no body', undefined, ['body']],
    ['lists not arrays', { name: 'x', main: 'BT1-009', egg: [] }, ['body']],
    ['non-string id', { name: 'x', main: [1], egg: [] }, ['body']],
    ['blank name', { ...valid, name: '   ' }, ['name']],
    ['name over 35', { ...valid, name: 'x'.repeat(36) }, ['name']],
    ['empty main deck', { ...valid, main: [] }, ['main_size']],
    ['51 main cards', { ...valid, main: Array(51).fill('BT1-009') }, ['main_size']],
    ['6 eggs', { ...valid, egg: Array(6).fill('ST7-01') }, ['egg_size']],
    ['bad cover', { ...valid, coverCardNumber: '../x' }, ['cover']],
    ['unknown sleeve', { ...valid, mainSleeveId: 'nope' }, ['main_sleeve']],
    ['main sleeve as egg sleeve', { ...valid, eggSleeveId: 'guilmon' }, ['egg_sleeve']],
  ])('400 for %s', async (_, body, issues) => {
    const res = await send('POST', '/api/decks', body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_deck', issues });
    expect(rows).toHaveLength(2);
  });

  it(`409 at ${MAX_DECKS} decks`, async () => {
    rows = Array.from({ length: MAX_DECKS }, (_, i) => row(`d${i}`, 'u1'));
    const res = await send('POST', '/api/decks', valid);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'deck_limit' });
    expect(rows).toHaveLength(MAX_DECKS);
  });

  it('31 decks still allow one more', async () => {
    rows = Array.from({ length: MAX_DECKS - 1 }, (_, i) => row(`d${i}`, 'u1'));
    expect((await send('POST', '/api/decks', valid)).status).toBe(201);
  });

  it('503 while the card set is not loaded', async () => {
    resetCardStore();
    expect((await send('POST', '/api/decks', valid)).status).toBe(503);
  });

  it('403 for a banned user', async () => {
    expect((await send('POST', '/api/decks', valid, 'ban')).status).toBe(403);
  });
});

describe('PUT /api/decks/:id', () => {
  it('replaces name, lists, cover and sleeves; recomputes statistics', async () => {
    const res = await send('PUT', '/api/decks/d1', {
      ...valid,
      coverCardNumber: 'ST1-16',
      mainSleeveId: 'agumon',
      eggSleeveId: 'tanemon',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as DeckDto;
    expect(body).toMatchObject({
      id: 'd1',
      name: 'My Deck',
      main: valid.main,
      coverCardNumber: 'ST1-16',
      mainSleeveId: 'agumon',
      eggSleeveId: 'tanemon',
    });
    expect(body.statistics.main).toBe(3);
    expect(body.updatedAt).not.toBe('2026-10-18T11:00:00.000Z');
    // ADR-080: recomputed from the new lists (3 cards: no format), the stored value replaced
    expect(body.allowedFormats).toEqual([]);
    expect(rows[0]!.allowedFormats).toEqual([]);
  });

  it('PUT recomputes the formats; a client value is ignored (ADR-080)', async () => {
    const highlander = Array.from({ length: 50 }, (_, i) => `BT1-${100 + i}`);
    const res = await send('PUT', '/api/decks/d1', {
      name: 'HL',
      main: highlander,
      egg: ['ST7-01'],
      allowedFormats: ['pauper'],
    });
    // unknown cards: no rarity → no Pauper, but every number once → Highlander
    expect(((await res.json()) as DeckDto).allowedFormats).toEqual([
      'standard',
      'unlimited',
      'highlander',
    ]);
  });

  it('keeps cover and sleeves when omitted', async () => {
    const body = (await (await send('PUT', '/api/decks/d1', valid)).json()) as DeckDto;
    expect(body).toMatchObject({ coverCardNumber: 'BT1-009', mainSleeveId: 'default' });
  });

  it('404 for a foreign deck, unchanged', async () => {
    const res = await send('PUT', '/api/decks/d2', valid);
    expect(res.status).toBe(404);
    expect(rows[1]!.name).toBe('Deck d2');
  });

  it('404 for a starter id', async () => {
    expect((await send('PUT', '/api/decks/starter-gallantmon', valid)).status).toBe(404);
  });

  it('400 for an invalid deck', async () => {
    const res = await send('PUT', '/api/decks/d1', { ...valid, main: [] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_deck', issues: ['main_size'] });
  });
});

describe('DELETE /api/decks/:id', () => {
  it('204 for an own deck', async () => {
    const res = await send('DELETE', '/api/decks/d1');
    expect(res.status).toBe(204);
    expect(rows.map((r) => r.id)).toEqual(['d2']);
  });

  it('404 for a foreign deck, kept', async () => {
    expect((await send('DELETE', '/api/decks/d2')).status).toBe(404);
    expect(rows).toHaveLength(2);
  });

  it('404 for an unknown id', async () => {
    expect((await send('DELETE', '/api/decks/nope')).status).toBe(404);
  });

  it('403 for a banned user', async () => {
    expect((await send('DELETE', '/api/decks/d1', undefined, 'ban')).status).toBe(403);
  });
});

describe('deck order (ADR-074)', () => {
  const ids = async (cookie = 'tok') =>
    ((await (await send('GET', '/api/decks', undefined, cookie)).json()) as DeckDto[]).map(
      (d) => d.id,
    );
  const own = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      row(`o${i}`, 'u1', { position: i, createdAt: new Date(Date.UTC(2026, 9, 1 + i)) }),
    );

  it('GET lists by position, ties by creation then id', async () => {
    rows = [
      row('c', 'u1', { position: 1, createdAt: new Date('2026-10-02') }),
      row('b', 'u1', { position: 0, createdAt: new Date('2026-10-05') }),
      row('a', 'u1', { position: 1, createdAt: new Date('2026-10-02') }),
      row('z', 'u1', { position: 1, createdAt: new Date('2026-10-01') }),
    ];
    expect(await ids()).toEqual(['b', 'z', 'a', 'c']);
  });

  it('PUT /order rewrites positions 0..n-1 in one locked transaction; GET follows', async () => {
    rows = [...own(3), row('f', 'u2', { position: 7 })];
    const res = await send('PUT', '/api/decks/order', { deckIds: ['o2', 'o0', 'o1'] });
    expect(res.status).toBe(204);
    expect(transactions).toBe(1);
    expect(lockedSelects).toBe(1);
    expect(await ids()).toEqual(['o2', 'o0', 'o1']);
    expect(rows.map((r) => [r.id, r.position])).toEqual([
      ['o0', 1],
      ['o1', 2],
      ['o2', 0],
      ['f', 7],
    ]);
  });

  it('does not touch updatedAt (order is not deck content)', async () => {
    rows = own(2);
    await send('PUT', '/api/decks/order', { deckIds: ['o1', 'o0'] });
    expect(
      rows.every((r) => (r.updatedAt as Date).toISOString() === '2026-10-18T11:00:00.000Z'),
    ).toBe(true);
  });

  it.each([
    ['a missing id', ['o0', 'o1']],
    ['a foreign id', ['o0', 'o1', 'o2', 'f']],
    ['a foreign id in place of an own one', ['o0', 'o1', 'f']],
    ['an unknown id', ['o0', 'o1', 'nope']],
    ['a duplicate id', ['o0', 'o1', 'o1']],
    ['a non-string id', ['o0', 'o1', 2]],
    ['no list', undefined],
    ['a string', 'o0,o1,o2'],
  ])('400 invalid_order for %s, nothing changed', async (_, deckIds) => {
    rows = [...own(3), row('f', 'u2', { position: 7 })];
    const res = await send('PUT', '/api/decks/order', { deckIds });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_order' });
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2, 7]);
  });

  it('400 for a missing or non-JSON body', async () => {
    expect((await send('PUT', '/api/decks/order')).status).toBe(400);
    expect((await send('PUT', '/api/decks/order', ['o0'])).status).toBe(400);
  });

  it('400 for a list over the deck limit, without opening a transaction', async () => {
    const res = await send('PUT', '/api/decks/order', {
      deckIds: Array.from({ length: MAX_DECKS + 1 }, (_, i) => `x${i}`),
    });
    expect(res.status).toBe(400);
    expect(transactions).toBe(0);
  });

  it('204 for an empty list when the user has no decks', async () => {
    rows = [row('f', 'u2')];
    expect((await send('PUT', '/api/decks/order', { deckIds: [] })).status).toBe(204);
  });

  it('401 without a session, 403 for a banned user', async () => {
    rows = own(2);
    expect((await send('PUT', '/api/decks/order', { deckIds: ['o1', 'o0'] }, 'nope')).status).toBe(
      401,
    );
    expect((await send('PUT', '/api/decks/order', { deckIds: [] }, 'ban')).status).toBe(403);
    expect(rows.map((r) => r.position)).toEqual([0, 1]);
  });

  it('a new deck is appended after the highest position (gaps from deletes kept)', async () => {
    rows = [
      row('a', 'u1', { position: 4 }),
      row('b', 'u1', { position: 1 }),
      row('f', 'u2', { position: 9 }),
    ];
    const res = await send('POST', '/api/decks', valid);
    const created = (await res.json()) as DeckDto;
    expect(rows.find((r) => r.id === created.id)!.position).toBe(5);
    expect(await ids()).toEqual(['b', 'a', created.id]);
  });

  it('the first deck gets position 0', async () => {
    rows = [row('f', 'u2', { position: 9 })];
    await send('POST', '/api/decks', valid);
    expect(rows.find((r) => r.ownerId === 'u1')!.position).toBe(0);
  });

  it('delete leaves a gap; the order stays; the next reorder renumbers 0..n-1', async () => {
    rows = own(4);
    await send('PUT', '/api/decks/order', { deckIds: ['o3', 'o1', 'o2', 'o0'] });
    expect((await send('DELETE', '/api/decks/o1')).status).toBe(204);
    expect(await ids()).toEqual(['o3', 'o2', 'o0']);
    // the deleted id is no longer accepted, the remaining ones are
    expect(
      (await send('PUT', '/api/decks/order', { deckIds: ['o3', 'o1', 'o2', 'o0'] })).status,
    ).toBe(400);
    expect((await send('PUT', '/api/decks/order', { deckIds: ['o0', 'o2', 'o3'] })).status).toBe(
      204,
    );
    expect(rows.map((r) => [r.id, r.position])).toEqual([
      ['o0', 0],
      ['o2', 1],
      ['o3', 2],
    ]);
  });

  it('PUT /order is not taken for a deck id', async () => {
    rows = [row('order', 'u1')];
    const res = await send('PUT', '/api/decks/order', valid);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_order' });
    expect(rows[0]!.name).toBe('Deck order');
  });
});
