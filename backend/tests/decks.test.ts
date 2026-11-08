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

vi.mock('../src/db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (where: unknown) => {
          const result = matching(where);
          return Object.assign(Promise.resolve(result), {
            orderBy: async () => result,
            limit: async () => result,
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
      set: (values: Record<string, unknown>) => ({
        where: (where: unknown) => ({
          returning: async () => {
            const hit = matching(where);
            hit.forEach((r) => Object.assign(r, values));
            return hit;
          },
        }),
      }),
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
  },
}));

const { app } = await import('../src/http/app');
const { resetCardStore, setCards } = await import('../src/cards/cardStore');
const auth = { Cookie: 'drasil_session=tok' };

const card = (id: string, cardType: string, level: number | null, color = ['Red']): Card => ({
  ...FALLBACK_CARD,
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
      createdAt: '2026-10-18T10:00:00.000Z',
      updatedAt: '2026-10-18T11:00:00.000Z',
    });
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
