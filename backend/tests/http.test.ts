import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/client';
import { app } from '../src/http/app';

const FRONTEND = 'http://localhost:5173';

describe('http app', () => {
  // Hono freezes its router on the first request, so the throwing route is added up front.
  beforeAll(() => {
    app.get('/__throw', () => {
      throw new Error('boom');
    });
  });

  it('GET /health → 200 { ok: true }', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('GET /api/me without a session cookie → 401 unauthenticated', async () => {
    const res = await app.request('/api/me');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthenticated' });
  });

  it('GET /api/auth/token without a session cookie → 401', async () => {
    const res = await app.request('/api/auth/token');
    expect(res.status).toBe(401);
  });

  it('CORS on /api/* allows only FRONTEND_ORIGIN, with credentials', async () => {
    const ok = await app.request('/api/me', { headers: { Origin: FRONTEND } });
    expect(ok.headers.get('access-control-allow-origin')).toBe(FRONTEND);
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    const evil = await app.request('/api/me', { headers: { Origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('GET /api/auth/discord → 302 to Discord with identify scope + transient cookies', async () => {
    const res = await app.request('/api/auth/discord');
    expect(res.status).toBe(302);
    const location = res.headers.get('location') ?? '';
    expect(location.startsWith('https://discord.com/')).toBe(true);
    expect(location).toContain('scope=identify');
    expect(location).toContain('client_id=');
    expect(location).toContain(
      'redirect_uri=' + encodeURIComponent('http://localhost:3000/api/auth/callback/discord'),
    );
    expect(location).toContain('code_challenge_method=S256');
    const cookies = res.headers.getSetCookie();
    const state = cookies.find((c) => c.startsWith('drasil_oauth_state='));
    expect(state).toBeDefined();
    expect(state).toMatch(/HttpOnly/);
    expect(state).toMatch(/SameSite=Lax/);
    expect(state).toMatch(/Max-Age=600/);
    expect(cookies.some((c) => c.startsWith('drasil_oauth_verifier='))).toBe(true);
  });

  it('callback without matching state cookie → 302 to /login?error=oauth, no DB call', async () => {
    const query = vi.spyOn(pool, 'query');
    const connect = vi.spyOn(pool, 'connect');
    const res = await app.request('/api/auth/callback/discord?code=x&state=y');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`${FRONTEND}/login?error=oauth`);
    expect(query).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    query.mockRestore();
    connect.mockRestore();
  });

  it('callback with mismatching state cookie → 302 to /login?error=oauth', async () => {
    const res = await app.request('/api/auth/callback/discord?code=x&state=y', {
      headers: { Cookie: 'drasil_oauth_state=other; drasil_oauth_verifier=v' },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`${FRONTEND}/login?error=oauth`);
  });

  it('callback with Discord error param → 302 to /login?error=oauth', async () => {
    const res = await app.request('/api/auth/callback/discord?error=access_denied&state=s', {
      headers: { Cookie: 'drasil_oauth_state=s; drasil_oauth_verifier=v' },
    });
    expect(res.headers.get('location')).toBe(`${FRONTEND}/login?error=oauth`);
  });

  it('POST /api/auth/logout without a cookie → 204', async () => {
    const res = await app.request('/api/auth/logout', { method: 'POST' });
    expect(res.status).toBe(204);
  });

  it('an exception in a handler → 500 { error: internal }, logged', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await app.request('/__throw');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'internal' });
    expect(log).toHaveBeenCalledWith('http', 'GET', '/__throw', expect.any(Error));
    log.mockRestore();
  });

  it('unknown path → 404 JSON', async () => {
    const res = await app.request('/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});
