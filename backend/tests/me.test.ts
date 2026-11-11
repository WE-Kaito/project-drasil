import { beforeEach, describe, expect, it, vi } from 'vitest';

// No DB: session validation, the users update and the presence notification are mocked.
const baseUser = {
  id: 'u1',
  discordId: '80351110224678912',
  displayName: 'Tamer',
  username: 'tamer',
  discordAvatar: null as string | null,
  avatarId: 'pteromon',
  banned: false,
  banReason: null,
  winsStandard: 3,
  winsStarter: 2,
  gamesPlayed: 9,
  useDiscordAvatar: false,
};
const user = { ...baseUser };

// Admins (ADR-065), read once when the app is imported below.
process.env.ADMIN_DISCORD_IDS = ' 111 , ,222222 ';

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) =>
    token === 'tok'
      ? { session: { id: 's1', expiresAt: new Date(Date.now() + 3.6e6) }, user }
      : null,
  ),
}));

const set = vi.fn();
/**
 * Names other users hold: the fake update throws the unique violation the case-insensitive index
 * (`users_display_name_lower_idx`, ADR-075) raises, wrapped like drizzle wraps driver errors.
 */
const otherNames: string[] = [];
const uniqueViolation = () =>
  Object.assign(new Error('Failed query'), {
    cause: Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'users_display_name_lower_idx',
    }),
  });
vi.mock('../src/db/client', () => ({
  db: {
    update: () => ({
      set: (values: { displayName?: string }) => {
        set(values);
        return {
          where: () => ({
            returning: async () => {
              const name = values.displayName?.toLowerCase();
              if (name !== undefined && otherNames.some((n) => n.toLowerCase() === name))
                throw uniqueViolation();
              return [{ ...user, ...values }];
            },
          }),
        };
      },
    }),
  },
}));

const notify = vi.fn(async () => {});
vi.mock('../src/rooms/presenceNotify', () => ({ notifyDisplayNameChanged: notify }));

// Active reports (ADR-083): the count query is mocked; the route passes its clock's now.
const activeReports = vi.hoisted(() => ({ n: 0 }));
const countActiveReports = vi.hoisted(() =>
  vi.fn(async (_id: string, _now: number) => activeReports.n),
);
vi.mock('../src/reports/reportStore', () => ({ countActiveReports }));

const { app } = await import('../src/http/app');

function patch(body: unknown, cookie = 'drasil_session=tok') {
  return app.request('/api/me', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const DEFAULT_URL = 'https://cdn.discordapp.com/embed/avatars/5.png';

const me = (overrides: Record<string, unknown> = {}) => ({
  id: 'u1',
  discordId: '80351110224678912',
  displayName: 'Tamer',
  avatarId: 'pteromon',
  winsStandard: 3,
  winsStarter: 2,
  winsTotal: 5,
  gamesPlayed: 9,
  useDiscordAvatar: false,
  discordAvatarUnlocked: false,
  discordAvatarUrl: DEFAULT_URL,
  isAdmin: false,
  activeReports: 0,
  ...overrides,
});

beforeEach(() => {
  activeReports.n = 0;
  countActiveReports.mockClear();
  otherNames.length = 0;
  Object.assign(user, baseUser);
  set.mockClear();
  notify.mockClear();
});

describe('/api/me', () => {
  it('GET returns the profile, counters and the Discord avatar option', async () => {
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(me());
  });

  it('GET winsTotal is the sum of both formats (no column)', async () => {
    Object.assign(user, { winsStandard: 41, winsStarter: 17 });
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(await res.json()).toMatchObject({ winsStandard: 41, winsStarter: 17, winsTotal: 58 });
  });

  it('GET builds the Discord avatar URL from the stored hash', async () => {
    user.discordAvatar = 'abc123';
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(((await res.json()) as { discordAvatarUrl: string }).discordAvatarUrl).toBe(
      'https://cdn.discordapp.com/avatars/80351110224678912/abc123.png?size=128',
    );
  });

  it.each([
    ['99 wins: locked', { winsStandard: 60, winsStarter: 39 }, false],
    ['100 wins across both formats: unlocked', { winsStandard: 60, winsStarter: 40 }, true],
    ['100 standard wins: unlocked', { winsStandard: 100, winsStarter: 0 }, true],
    [
      'an admin with no wins: unlocked',
      { discordId: '222222', winsStandard: 0, winsStarter: 0 },
      true,
    ],
    ['neither: locked', { discordId: '333', winsStandard: 0, winsStarter: 0 }, false],
  ])('GET discordAvatarUnlocked, %s', async (_label, overrides, unlocked) => {
    Object.assign(user, overrides);
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(((await res.json()) as { discordAvatarUnlocked: boolean }).discordAvatarUnlocked).toBe(
      unlocked,
    );
  });

  it('GET isAdmin from ADMIN_DISCORD_IDS (ADR-083)', async () => {
    Object.assign(user, { discordId: '222222' });
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(((await res.json()) as { isAdmin: boolean }).isAdmin).toBe(true);
  });

  it('GET activeReports: the active (non-expired) count of the user (ADR-083)', async () => {
    activeReports.n = 4;
    const { meClock } = await import('../src/http/me');
    const before = meClock.now;
    meClock.now = () => 1_800_000_000_000;
    try {
      const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
      expect(((await res.json()) as { activeReports: number }).activeReports).toBe(4);
      expect(countActiveReports).toHaveBeenCalledWith('u1', 1_800_000_000_000);
    } finally {
      meClock.now = before;
    }
  });

  it('PATCH answers the same fields (activeReports included)', async () => {
    activeReports.n = 2;
    const res = await patch({ avatarId: 'pteromon' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ activeReports: 2, isAdmin: false });
  });

  it('GET reports a stored option without the unlock as off', async () => {
    Object.assign(user, { useDiscordAvatar: true });
    const res = await app.request('/api/me', { headers: { Cookie: 'drasil_session=tok' } });
    expect(((await res.json()) as { useDiscordAvatar: boolean }).useDiscordAvatar).toBe(false);
  });

  it('PATCH useDiscordAvatar: true while locked → 400 discord_avatar_locked, nothing saved', async () => {
    const res = await patch({ useDiscordAvatar: true });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'discord_avatar_locked' });
    expect(set).not.toHaveBeenCalled();
  });

  it('PATCH useDiscordAvatar: true with 100 wins → 200 and saved', async () => {
    Object.assign(user, { winsStandard: 100 });
    const res = await patch({ useDiscordAvatar: true });
    expect(res.status).toBe(200);
    expect(set).toHaveBeenCalledWith({ useDiscordAvatar: true });
    expect(await res.json()).toEqual(
      me({
        winsStandard: 100,
        winsTotal: 102,
        useDiscordAvatar: true,
        discordAvatarUnlocked: true,
      }),
    );
  });

  it('PATCH useDiscordAvatar: true as an admin → 200 and saved', async () => {
    Object.assign(user, { discordId: '111' });
    const res = await patch({ useDiscordAvatar: true });
    expect(res.status).toBe(200);
    expect(set).toHaveBeenCalledWith({ useDiscordAvatar: true });
  });

  it('PATCH useDiscordAvatar: false is always allowed, also while locked', async () => {
    const res = await patch({ useDiscordAvatar: false });
    expect(res.status).toBe(200);
    expect(set).toHaveBeenCalledWith({ useDiscordAvatar: false });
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
    ['useDiscordAvatar not a boolean', { useDiscordAvatar: 'yes' }, 'invalid_discord_avatar'],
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
    expect(await res.json()).toEqual(me({ avatarId: 'guilmon' }));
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

  it('PATCH displayName taken by another user → 409 name_taken, case-insensitive, no notify', async () => {
    otherNames.push('Kaito');
    for (const name of ['Kaito', 'kaito', 'KAITO']) {
      const res = await patch({ displayName: name });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'name_taken' });
    }
    expect(notify).not.toHaveBeenCalled();
    // A free name still saves.
    const ok = await patch({ displayName: 'Kaito1' });
    expect(ok.status).toBe(200);
    expect(notify).toHaveBeenCalledWith('u1', 'Kaito1');
  });

  it('PATCH: another unique violation (not the name index) is a 500, not name_taken', async () => {
    const { isUniqueViolation } = await import('../src/db/errors');
    expect(
      isUniqueViolation({ code: '23505', constraint: 'other_idx' }, 'users_display_name_lower_idx'),
    ).toBe(false);
    expect(isUniqueViolation(uniqueViolation(), 'users_display_name_lower_idx')).toBe(true);
    expect(isUniqueViolation(new Error('x'))).toBe(false);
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
