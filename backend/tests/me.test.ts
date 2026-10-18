import { beforeEach, describe, expect, it, vi } from 'vitest';

// No DB: session validation, the users update and the presence notification are mocked.
const user = {
  id: 'u1',
  discordId: 'd1',
  displayName: 'Tamer',
  username: 'tamer',
  discordAvatar: null,
  avatarId: 'pteromon',
  banned: false,
  banReason: null,
};

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) =>
    token === 'tok'
      ? { session: { id: 's1', expiresAt: new Date(Date.now() + 3.6e6) }, user }
      : null,
  ),
}));

const set = vi.fn();
vi.mock('../src/db/client', () => ({
  db: {
    update: () => ({
      set: (values: object) => {
        set(values);
        return { where: () => ({ returning: async () => [{ ...user, ...values }] }) };
      },
    }),
  },
}));

const notify = vi.fn(async () => {});
vi.mock('../src/rooms/presenceNotify', () => ({ notifyDisplayNameChanged: notify }));

const { app } = await import('../src/http/app');

function patch(body: unknown, cookie = 'drasil_session=tok') {
  return app.request('/api/me', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  set.mockClear();
  notify.mockClear();
});

describe('/api/me', () => {
  it('GET returns avatarId, not the Discord avatar', async () => {
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: 'u1',
      discordId: 'd1',
      displayName: 'Tamer',
      avatarId: 'pteromon',
    });
  });

  it('PATCH without a session → 401', async () => {
    const res = await patch({ displayName: 'Neo' }, '');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthenticated' });
  });

  it.each([
    ['name too short', { displayName: ' a ' }, 'invalid_display_name'],
    ['name too long', { displayName: 'x'.repeat(25) }, 'invalid_display_name'],
    ['name not a string', { displayName: 42 }, 'invalid_display_name'],
    ['unknown avatar', { avatarId: 'not-a-mon' }, 'invalid_avatar'],
    ['placeholder avatar', { avatarId: 'placeholder' }, 'invalid_avatar'],
    ['null avatar', { avatarId: null }, 'invalid_avatar'],
    ['empty body', {}, 'nothing_to_update'],
    ['non-JSON body', 'nope', 'nothing_to_update'],
  ])('PATCH %s → 400', async (_label, body, error) => {
    const res = await patch(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(set).not.toHaveBeenCalled();
  });

  it('PATCH avatarId → 200 full MeUser, no presence notification', async () => {
    const res = await patch({ avatarId: 'guilmon' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: 'u1',
      discordId: 'd1',
      displayName: 'Tamer',
      avatarId: 'guilmon',
    });
    expect(set).toHaveBeenCalledWith({ avatarId: 'guilmon' });
    expect(notify).not.toHaveBeenCalled();
  });

  it('PATCH displayName normalizes, saves and notifies presence', async () => {
    const res = await patch({ displayName: '  Neo   Tamer ' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { displayName: string }).displayName).toBe('Neo Tamer');
    expect(set).toHaveBeenCalledWith({ displayName: 'Neo Tamer' });
    expect(notify).toHaveBeenCalledWith('u1', 'Neo Tamer');
  });

  it('PATCH with the unchanged displayName does not notify presence', async () => {
    const res = await patch({ displayName: 'Tamer' });
    expect(res.status).toBe(200);
    expect(notify).not.toHaveBeenCalled();
  });

  it('CORS preflight allows PATCH from the frontend origin', async () => {
    const res = await app.request('/api/me', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'PATCH',
      },
    });
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH');
  });
});
