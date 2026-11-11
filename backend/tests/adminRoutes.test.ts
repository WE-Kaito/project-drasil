import { ADMIN_PAGE_SIZE, compareReportedUsers, type AdminUserPage } from '@drasil/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * `/api/admin/*` and `requireAdmin` (ADR-083) without a DB: session validation and the report
 * store are mocked (an in-memory fake with the routes' semantics), the live kick is a spy.
 */

// Admins, read once when the app is imported below.
process.env.ADMIN_DISCORD_IDS = '9001,9002';

interface FakeUser {
  id: string;
  displayName: string;
  discordId: string;
  banned: boolean;
}
const db = vi.hoisted(() => ({ users: [] as FakeUser[] }));

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) => {
    const id = token.startsWith('tok-') ? token.slice(4) : null;
    const user = db.users.find((u) => u.id === id);
    return user
      ? {
          session: { id: `s-${id}`, expiresAt: new Date(Date.now() + 3.6e6) },
          user: { ...user, banReason: null },
        }
      : null;
  }),
}));

const admin = (u: FakeUser) => ({
  ...u,
  avatarId: 'agumon',
  discordAvatarUrl: null,
  isAdmin: u.discordId.startsWith('900'),
});

/** Reported users the fake returns (already with stats). */
const reported = vi.hoisted(() => ({
  list: [] as {
    id: string;
    distinctReporters: number;
    activeReports: number;
    latestReportAt: number;
  }[],
}));

vi.mock('../src/reports/reportStore', () => ({
  findUser: vi.fn(async (id: string) => db.users.find((u) => u.id === id) ?? null),
  searchUsers: vi.fn(async (q: string, offset: number, limit: number) =>
    db.users
      .filter((u) => u.displayName.toLowerCase().includes(q.toLowerCase()) || u.discordId === q)
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .slice(offset, offset + limit)
      .map(admin),
  ),
  listBanned: vi.fn(async (offset: number, limit: number) =>
    db.users
      .filter((u) => u.banned)
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .slice(offset, offset + limit)
      .map(admin),
  ),
  setBanned: vi.fn(async (id: string, banned: boolean) => {
    const user = db.users.find((u) => u.id === id);
    if (!user) return false;
    user.banned = banned;
    return true;
  }),
  listReported: vi.fn(async (_now: number, offset: number, limit: number) =>
    [...reported.list]
      .sort(compareReportedUsers)
      .slice(offset, offset + limit)
      .map((r) => ({ ...admin(db.users.find((u) => u.id === r.id)!), ...r })),
  ),
  reportDetails: vi.fn(async () => ({
    reasons: [{ reason: 'Spam', count: 2 }],
    reporters: [{ id: 'amy', displayName: 'Amy' }],
  })),
  countActiveReports: vi.fn(async () => 0),
}));

const kick = vi.hoisted(() => vi.fn(async (_userId: string) => {}));
vi.mock('../src/rooms/banKick', () => ({ kickBannedUser: kick }));

const { app } = await import('../src/http/app');

const get = (path: string, token = 'tok-root') =>
  app.request(`/api/admin${path}`, { headers: { Cookie: `drasil_session=${token}` } });
const call = (method: string, path: string, token = 'tok-root') =>
  app.request(`/api/admin${path}`, { method, headers: { Cookie: `drasil_session=${token}` } });

beforeEach(() => {
  db.users = [
    { id: 'root', displayName: 'Root', discordId: '9001', banned: false },
    { id: 'mod', displayName: 'Mod', discordId: '9002', banned: false },
    { id: 'amy', displayName: 'Amy', discordId: '1001', banned: false },
    { id: 'bob', displayName: 'Bob', discordId: '1002', banned: false },
    { id: 'evil', displayName: 'Evil Admin', discordId: '9001x', banned: true },
  ];
  reported.list = [];
  kick.mockClear();
});

describe('requireAdmin', () => {
  it('401 without a session', async () => {
    expect((await app.request('/api/admin/bans')).status).toBe(401);
  });

  it('403 forbidden for a signed-in non-admin', async () => {
    const res = await get('/bans', 'tok-amy');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'forbidden' });
    for (const [method, path] of [
      ['GET', '/users?q=a'],
      ['POST', '/users/bob/ban'],
      ['DELETE', '/users/bob/ban'],
      ['GET', '/reports'],
      ['GET', '/reports/bob/details'],
    ] as const) {
      expect((await call(method, path, 'tok-amy')).status).toBe(403);
    }
    expect(db.users.find((u) => u.id === 'bob')!.banned).toBe(false);
  });

  it('403 banned for a banned user', async () => {
    const res = await get('/bans', 'tok-evil');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'banned', reason: null });
  });

  it('admins pass', async () => {
    expect((await get('/bans')).status).toBe(200);
    expect((await get('/bans', 'tok-mod')).status).toBe(200);
  });
});

describe('GET /api/admin/users (search)', () => {
  it('name substring (case-insensitive) or exact Discord id', async () => {
    let body = (await (await get('/users?q=O')).json()) as AdminUserPage;
    expect(body.users.map((u) => u.id)).toEqual(['bob', 'mod', 'root']);
    body = (await (await get('/users?q=1002')).json()) as AdminUserPage;
    expect(body.users.map((u) => u.id)).toEqual(['bob']);
    expect(body.users[0]).toMatchObject({ discordId: '1002', isAdmin: false, banned: false });
  });

  it('empty query → empty page; bad cursor → 400', async () => {
    expect(await (await get('/users?q=%20')).json()).toEqual({ users: [], nextCursor: null });
    const bad = await get('/users?q=a&cursor=x');
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_cursor' });
  });

  it(`pages of ${ADMIN_PAGE_SIZE} with a cursor`, async () => {
    for (let i = 0; i < 40; i++) {
      db.users.push({
        id: `p${i}`,
        displayName: `Player ${String(i).padStart(2, '0')}`,
        discordId: `5${i}`,
        banned: false,
      });
    }
    const first = (await (await get('/users?q=player')).json()) as AdminUserPage;
    expect(first.users).toHaveLength(15);
    expect(first.users[0]!.displayName).toBe('Player 00');
    expect(first.nextCursor).toBe('15');
    const second = (await (await get('/users?q=player&cursor=15')).json()) as AdminUserPage;
    expect(second.users[0]!.displayName).toBe('Player 15');
    expect(second.nextCursor).toBe('30');
    const last = (await (await get('/users?q=player&cursor=30')).json()) as AdminUserPage;
    expect(last.users).toHaveLength(10);
    expect(last.nextCursor).toBeNull();
  });
});

describe('bans', () => {
  it('GET /bans lists banned users', async () => {
    const body = (await (await get('/bans')).json()) as AdminUserPage;
    expect(body).toEqual({ users: [admin(db.users[4]!)], nextCursor: null });
  });

  it('POST ban sets the flag and kicks the user live; DELETE unbans', async () => {
    const res = await call('POST', '/users/bob/ban');
    expect(res.status).toBe(204);
    expect(db.users.find((u) => u.id === 'bob')!.banned).toBe(true);
    expect(kick).toHaveBeenCalledWith('bob');
    const unban = await call('DELETE', '/users/bob/ban');
    expect(unban.status).toBe(204);
    expect(db.users.find((u) => u.id === 'bob')!.banned).toBe(false);
    expect(kick).toHaveBeenCalledTimes(1);
  });

  it('no self-ban, no admin ban (400), unknown user 404', async () => {
    const self = await call('POST', '/users/root/ban');
    expect(self.status).toBe(400);
    expect(await self.json()).toEqual({ error: 'self' });
    const other = await call('POST', '/users/mod/ban');
    expect(other.status).toBe(400);
    expect(await other.json()).toEqual({ error: 'admin' });
    expect((await call('POST', '/users/nobody/ban')).status).toBe(404);
    expect((await call('DELETE', '/users/nobody/ban')).status).toBe(404);
    expect(db.users.every((u) => u.id === 'evil' || !u.banned)).toBe(true);
    expect(kick).not.toHaveBeenCalled();
  });
});

describe('reports', () => {
  it('GET /reports: distinct reporters desc, total desc, newest desc; paged', async () => {
    for (let i = 0; i < 20; i++) {
      db.users.push({ id: `r${i}`, displayName: `R${i}`, discordId: `7${i}`, banned: false });
      reported.list.push({
        id: `r${i}`,
        distinctReporters: i % 4,
        activeReports: i % 3,
        latestReportAt: 1000 + i,
      });
    }
    const first = (await (await get('/reports')).json()) as {
      users: { id: string }[];
      nextCursor: string | null;
    };
    expect(first.users).toHaveLength(15);
    expect(first.nextCursor).toBe('15');
    const second = (await (await get('/reports?cursor=15')).json()) as typeof first;
    expect(second.users).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.users, ...second.users].map((u) => u.id);
    expect(ids).toEqual([...reported.list].sort(compareReportedUsers).map((u) => u.id));
    // 3 distinct reporters: r3, r7, r11, r15, r19; the most reports among them: r11 (2), then
    // r19 / r7 (1, r19 newer), then r15 / r3 (0, r15 newer).
    expect(ids.slice(0, 5)).toEqual(['r11', 'r19', 'r7', 'r15', 'r3']);
  });

  it('GET /reports/:userId/details: reasons and reporters; unknown → 404', async () => {
    const res = await get('/reports/bob/details');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      reasons: [{ reason: 'Spam', count: 2 }],
      reporters: [{ id: 'amy', displayName: 'Amy' }],
    });
    expect((await get('/reports/nobody/details')).status).toBe(404);
  });
});
