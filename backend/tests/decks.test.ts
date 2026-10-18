import { describe, expect, it, vi } from 'vitest';
import type { DeckDto } from '@drasil/shared';

// No DB: session validation is mocked and `db.select()` answers from an in-memory deck list,
// filtered by the owner id the route passes into its where clause.
vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) =>
    token === 'tok'
      ? {
          session: { id: 's1', expiresAt: new Date(Date.now() + 3.6e6) },
          user: { id: 'u1', banned: false },
        }
      : null,
  ),
}));

const row = (id: string, ownerId: string) => ({
  id,
  ownerId,
  name: `Deck ${id}`,
  main: ['BT1-009', 'BT1-009'],
  egg: ['ST7-01'],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  createdAt: new Date('2026-10-18T10:00:00Z'),
  updatedAt: new Date('2026-10-18T11:00:00Z'),
});
const rows = [row('d1', 'u1'), row('d2', 'u2')];

// Reads `eq(column, value)` params out of drizzle's SQL object: the route always filters by owner
// (and by id for /:id), so matching every bound string param against id/ownerId is enough here.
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

vi.mock('../src/db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (where: unknown) => {
          const params = boundParams(where);
          const result = rows.filter(
            (r) => params.includes(r.ownerId) && (params.length === 1 || params.includes(r.id)),
          );
          return Object.assign(Promise.resolve(result), {
            orderBy: async () => result,
            limit: async () => result,
          });
        },
      }),
    }),
  },
}));

const { app } = await import('../src/http/app');
const auth = { Cookie: 'drasil_session=tok' };

describe('GET /api/decks', () => {
  it('401 without a session', async () => {
    expect((await app.request('/api/decks')).status).toBe(401);
    expect((await app.request('/api/decks/d1')).status).toBe(401);
  });

  it('lists only own decks', async () => {
    const res = await app.request('/api/decks', { headers: auth });
    expect(res.status).toBe(200);
    const body = (await res.json()) as DeckDto[];
    expect(body.map((d) => d.id)).toEqual(['d1']);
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
      createdAt: '2026-10-18T10:00:00.000Z',
      updatedAt: '2026-10-18T11:00:00.000Z',
    });
  });

  it('404 for a foreign deck (no 403)', async () => {
    const res = await app.request('/api/decks/d2', { headers: auth });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('404 for an unknown id', async () => {
    const res = await app.request('/api/decks/nope', { headers: auth });
    expect(res.status).toBe(404);
  });

  it('404 for a starter id', async () => {
    const res = await app.request('/api/decks/starter-gallantmon', { headers: auth });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});
