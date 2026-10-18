import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_CARD, type Card } from '@drasil/shared';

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

const { app } = await import('../src/http/app');
const { resetCardStore, setCards } = await import('../src/cards/cardStore');

const auth = { Cookie: 'drasil_session=tok' };
const cards: Card[] = Array.from({ length: 50 }, (_, i) => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: `BT1-${String(i).padStart(3, '0')}`,
}));

beforeEach(() => resetCardStore());

describe('GET /api/cards', () => {
  it('401 without a session', async () => {
    const res = await app.request('/api/cards');
    expect(res.status).toBe(401);
  });

  it('503 before cards are loaded', async () => {
    const res = await app.request('/api/cards', { headers: auth });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'cards_unavailable' });
  });

  it('200 with the full array, ETag and private cache; 304 on If-None-Match', async () => {
    setCards(cards);
    const res = await app.request('/api/cards', { headers: auth });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=3600');
    const etag = res.headers.get('ETag');
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
    const body = (await res.json()) as Card[];
    expect(body).toHaveLength(50);
    expect(body[0]?.uniqueCardNumber).toBe('BT1-000');

    const cached = await app.request('/api/cards', {
      headers: { ...auth, 'If-None-Match': etag! },
    });
    expect(cached.status).toBe(304);
    expect(await cached.text()).toBe('');

    const weak = await app.request('/api/cards', {
      headers: { ...auth, 'If-None-Match': `W/${etag}` },
    });
    expect(weak.status).toBe(304);

    const stale = await app.request('/api/cards', { headers: { ...auth, 'If-None-Match': '"x"' } });
    expect(stale.status).toBe(200);
  });

  it('gzips when accepted (ETag weakened by compression)', async () => {
    setCards(cards);
    const res = await app.request('/api/cards', {
      headers: { ...auth, 'Accept-Encoding': 'gzip' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Encoding')).toBe('gzip');
    expect(res.headers.get('ETag')).toMatch(/^W\/"[0-9a-f]{32}"$/);
    const zipped = Buffer.from(await res.arrayBuffer());
    const plain = gunzipSync(zipped).toString('utf8');
    expect(JSON.parse(plain)).toHaveLength(50);
    expect(zipped.length).toBeLessThan(plain.length);
  });
});
