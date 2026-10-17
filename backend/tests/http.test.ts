import { describe, expect, it } from 'vitest';
import { app } from '../src/http/app';

describe('http app', () => {
  it('GET /health → 200 { ok: true }', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('GET /api/me without a session → 401 unauthenticated', async () => {
    const res = await app.request('/api/me');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthenticated' });
  });

  it('CORS on /api/* allows only FRONTEND_ORIGIN, with credentials', async () => {
    const ok = await app.request('/api/me', { headers: { Origin: 'http://localhost:5173' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    const evil = await app.request('/api/me', { headers: { Origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('mounts Better Auth under /api/auth', async () => {
    const res = await app.request('/api/auth/ok');
    expect(res.status).toBe(200);
  });
});
