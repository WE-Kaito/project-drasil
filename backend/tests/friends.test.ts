import {
  FRIEND_REQUESTS_PER_HOUR,
  FRIEND_REQUEST_WINDOW_MS,
  FRIENDS_MAX,
  type FriendRelation,
  type FriendsList,
} from '@drasil/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * No DB: session validation is mocked (token = `tok-<id>`, `ban` = banned u-ban) and the friend
 * store is an in-memory fake with the same semantics as the SQL (one friendship row per pair,
 * blocks per direction). The routes' decisions come from the real shared helpers.
 */

interface FakeUser {
  id: string;
  displayName: string;
  avatarId: string;
  discordAvatarUrl: string | null;
  banned: boolean;
}
const mk = (id: string, displayName: string, banned = false): FakeUser => ({
  id,
  displayName,
  avatarId: 'agumon',
  discordAvatarUrl: null,
  banned,
});
const db = vi.hoisted(() => ({
  users: [] as FakeUser[],
  friendships: [] as { requesterId: string; addresseeId: string; status: 'pending' | 'accepted' }[],
  blocks: [] as { blockerId: string; blockedId: string }[],
  /** Simulates a concurrent insert of the other side's request right before ours. */
  raceOnCreate: null as null | { requesterId: string; addresseeId: string },
}));

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) => {
    if (token === 'ban')
      return {
        session: { id: 's-ban', expiresAt: new Date(Date.now() + 3.6e6) },
        user: { id: 'u-ban', banned: true, banReason: 'spam' },
      };
    const id = token.startsWith('tok-') ? token.slice(4) : null;
    const user = db.users.find((u) => u.id === id && !u.banned);
    return user
      ? {
          session: { id: `s-${id}`, expiresAt: new Date(Date.now() + 3.6e6) },
          user: { id: user.id, banned: false, banReason: null },
        }
      : null;
  }),
}));

const notify = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../src/rooms/presenceNotify', () => ({
  notifyFriendsEvent: notify,
  notifyDisplayNameChanged: vi.fn(async () => {}),
}));

vi.mock('../src/friends/friendStore', () => {
  const pairOf = (a: string, b: string) =>
    db.friendships.find(
      (f) =>
        (f.requesterId === a && f.addresseeId === b) ||
        (f.requesterId === b && f.addresseeId === a),
    );
  const publicUser = (u: FakeUser) => ({
    id: u.id,
    displayName: u.displayName,
    avatarId: u.avatarId,
    discordAvatarUrl: u.discordAvatarUrl,
  });
  const byName = (a: { displayName: string }, b: { displayName: string }) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
  return {
    toFriendUser: ({ banned: _b, ...u }: FakeUser) => u,
    findUserByName: vi.fn(
      async (name: string) =>
        db.users.find((u) => u.displayName.toLowerCase() === name.toLowerCase()) ?? null,
    ),
    findUserById: vi.fn(async (id: string) => db.users.find((u) => u.id === id) ?? null),
    loadRelation: vi.fn(async (me: string, other: string): Promise<FriendRelation> => {
      const f = pairOf(me, other);
      return {
        friendship: f ? { requesterId: f.requesterId, status: f.status } : null,
        iBlocked: db.blocks.some((b) => b.blockerId === me && b.blockedId === other),
        blockedMe: db.blocks.some((b) => b.blockerId === other && b.blockedId === me),
      };
    }),
    countFriends: vi.fn(
      async (id: string) =>
        db.friendships.filter(
          (f) => f.status === 'accepted' && (f.requesterId === id || f.addresseeId === id),
        ).length,
    ),
    createRequest: vi.fn(async (requesterId: string, addresseeId: string) => {
      if (db.raceOnCreate) {
        db.friendships.push({ ...db.raceOnCreate, status: 'pending' });
        db.raceOnCreate = null;
      }
      if (pairOf(requesterId, addresseeId)) return false;
      db.friendships.push({ requesterId, addresseeId, status: 'pending' });
      return true;
    }),
    acceptRequest: vi.fn(async (requesterId: string, addresseeId: string) => {
      const f = db.friendships.find(
        (f) =>
          f.requesterId === requesterId && f.addresseeId === addresseeId && f.status === 'pending',
      );
      if (!f) return false;
      f.status = 'accepted';
      return true;
    }),
    deleteRequest: vi.fn(async (requesterId: string, addresseeId: string) => {
      const at = db.friendships.findIndex(
        (f) =>
          f.requesterId === requesterId && f.addresseeId === addresseeId && f.status === 'pending',
      );
      if (at < 0) return false;
      db.friendships.splice(at, 1);
      return true;
    }),
    deleteFriendship: vi.fn(async (a: string, b: string) => {
      const f = pairOf(a, b);
      if (!f || f.status !== 'accepted') return false;
      db.friendships.splice(db.friendships.indexOf(f), 1);
      return true;
    }),
    blockUser: vi.fn(async (blocker: string, blocked: string) => {
      const f = pairOf(blocker, blocked);
      if (f) db.friendships.splice(db.friendships.indexOf(f), 1);
      if (!db.blocks.some((b) => b.blockerId === blocker && b.blockedId === blocked))
        db.blocks.push({ blockerId: blocker, blockedId: blocked });
      return f !== undefined;
    }),
    unblockUser: vi.fn(async (blocker: string, blocked: string) => {
      const at = db.blocks.findIndex((b) => b.blockerId === blocker && b.blockedId === blocked);
      if (at < 0) return false;
      db.blocks.splice(at, 1);
      return true;
    }),
    listFriends: vi.fn(async (me: string): Promise<FriendsList> => {
      const user = (id: string) => publicUser(db.users.find((u) => u.id === id)!);
      const other = (f: (typeof db.friendships)[number]) =>
        f.requesterId === me ? f.addresseeId : f.requesterId;
      const mine = db.friendships.filter((f) => f.requesterId === me || f.addresseeId === me);
      return {
        friends: mine
          .filter((f) => f.status === 'accepted')
          .map((f) => user(other(f)))
          .sort(byName),
        incoming: mine
          .filter((f) => f.status === 'pending' && f.addresseeId === me)
          .map((f) => user(f.requesterId))
          .sort(byName),
        outgoing: mine
          .filter((f) => f.status === 'pending' && f.requesterId === me)
          .map((f) => user(f.addresseeId))
          .sort(byName),
        blocked: db.blocks
          .filter((b) => b.blockerId === me)
          .map((b) => user(b.blockedId))
          .sort(byName),
      };
    }),
    blockedEither: vi.fn(async () => []),
  };
});

const { app } = await import('../src/http/app');
const { friendsClock, resetFriendRequestLimiter } = await import('../src/http/friends');

let now = 1_800_000_000_000;
friendsClock.now = () => now;

const as = (id: string) => ({ Cookie: `drasil_session=tok-${id}` });
const json = { 'content-type': 'application/json' };

function call(method: string, path: string, who: string, body?: unknown) {
  return app.request(`/api/friends${path}`, {
    method,
    headers: { ...as(who), ...(body === undefined ? {} : json) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
const request = (who: string, body: unknown) => call('POST', '/requests', who, body);
const list = async (who: string) => (await (await call('GET', '', who)).json()) as FriendsList;
const ids = (users: { id: string }[]) => users.map((u) => u.id);

beforeEach(() => {
  db.users = [
    mk('amy', 'Amy'),
    mk('bob', 'bob'),
    mk('cat', 'Cat'),
    mk('dan', 'Dan'),
    mk('banned', 'Villain', true),
  ];
  db.friendships = [];
  db.blocks = [];
  db.raceOnCreate = null;
  notify.mockClear();
  resetFriendRequestLimiter();
  now = 1_800_000_000_000;
});

describe('/api/friends auth', () => {
  it('needs a session (401); banned users get 403', async () => {
    expect((await app.request('/api/friends')).status).toBe(401);
    const res = await app.request('/api/friends', { headers: { Cookie: 'drasil_session=ban' } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'banned', reason: 'spam' });
  });
});

describe('GET /api/friends', () => {
  it('lists friends, incoming, outgoing and blocked (not who blocks me)', async () => {
    db.friendships.push(
      { requesterId: 'amy', addresseeId: 'bob', status: 'accepted' },
      { requesterId: 'cat', addresseeId: 'amy', status: 'pending' },
      { requesterId: 'amy', addresseeId: 'dan', status: 'pending' },
    );
    db.blocks.push(
      { blockerId: 'amy', blockedId: 'banned' },
      { blockerId: 'cat', blockedId: 'amy' },
    );
    const res = await call('GET', '', 'amy');
    expect(res.status).toBe(200);
    const body = (await res.json()) as FriendsList;
    expect(ids(body.friends)).toEqual(['bob']);
    expect(ids(body.incoming)).toEqual(['cat']);
    expect(ids(body.outgoing)).toEqual(['dan']);
    expect(ids(body.blocked)).toEqual(['banned']);
    expect(body.friends[0]).toEqual({
      id: 'bob',
      displayName: 'bob',
      avatarId: 'agumon',
      discordAvatarUrl: null,
    });
  });
});

describe('POST /api/friends/requests', () => {
  it('by exact name, case-insensitive → 201 pending; both sides notified', async () => {
    const res = await request('amy', { name: '  BOB ' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      status: 'pending',
      user: { id: 'bob', displayName: 'bob', avatarId: 'agumon', discordAvatarUrl: null },
    });
    expect(db.friendships).toEqual([{ requesterId: 'amy', addresseeId: 'bob', status: 'pending' }]);
    expect(notify).toHaveBeenCalledWith('bob', { kind: 'request', userId: 'amy' });
    expect(notify).toHaveBeenCalledWith('amy', { kind: 'sync', userId: 'bob' });
    expect(ids((await list('bob')).incoming)).toEqual(['amy']);
    expect(ids((await list('amy')).outgoing)).toEqual(['bob']);
  });

  it('by user id works too', async () => {
    expect((await request('amy', { userId: 'cat' })).status).toBe(201);
  });

  it('rejects a bad body (400 invalid_target)', async () => {
    for (const body of [
      {},
      { name: '' },
      { name: '   ' },
      { name: 5 },
      'nope',
      { name: 'a', userId: 'b' },
    ]) {
      const res = await request('amy', body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_target' });
    }
  });

  it('unknown or banned → 404 not_found; self → 400 self', async () => {
    expect(await (await request('amy', { name: 'Nobody' })).json()).toEqual({ error: 'not_found' });
    const banned = await request('amy', { name: 'villain' });
    expect(banned.status).toBe(404);
    const self = await request('amy', { name: 'amy' });
    expect(self.status).toBe(400);
    expect(await self.json()).toEqual({ error: 'self' });
  });

  it('already friends / already requested → 409', async () => {
    db.friendships.push({ requesterId: 'bob', addresseeId: 'amy', status: 'accepted' });
    const friends = await request('amy', { name: 'bob' });
    expect(friends.status).toBe(409);
    expect(await friends.json()).toEqual({ error: 'already_friends' });
    expect((await request('amy', { name: 'Cat' })).status).toBe(201);
    const again = await request('amy', { name: 'Cat' });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'already_requested' });
  });

  it('blocked either way → 403 blocked, nothing stored', async () => {
    db.blocks.push({ blockerId: 'amy', blockedId: 'bob' }, { blockerId: 'cat', blockedId: 'amy' });
    for (const name of ['bob', 'cat']) {
      const res = await request('amy', { name });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'blocked' });
    }
    // The blocked side cannot ask either.
    expect((await request('bob', { name: 'amy' })).status).toBe(403);
    expect(db.friendships).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('both asked: the second request accepts the first (200 accepted)', async () => {
    expect((await request('bob', { name: 'amy' })).status).toBe(201);
    notify.mockClear();
    const res = await request('amy', { name: 'bob' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('accepted');
    expect(db.friendships).toEqual([
      { requesterId: 'bob', addresseeId: 'amy', status: 'accepted' },
    ]);
    expect(notify).toHaveBeenCalledWith('bob', { kind: 'accepted', userId: 'amy' });
  });

  it('race: their request lands while ours is inserted → ours becomes an accept', async () => {
    db.raceOnCreate = { requesterId: 'bob', addresseeId: 'amy' };
    const res = await request('amy', { name: 'bob' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('accepted');
    expect(db.friendships).toEqual([
      { requesterId: 'bob', addresseeId: 'amy', status: 'accepted' },
    ]);
  });

  it(`at most ${FRIEND_REQUESTS_PER_HOUR} sends per hour (429), sliding window`, async () => {
    for (let i = 0; i < FRIEND_REQUESTS_PER_HOUR; i++) {
      db.users.push(mk(`x${i}`, `X${i}`));
      expect((await request('amy', { userId: `x${i}` })).status).toBe(201);
      // Cancelled requests still count.
      db.friendships = [];
    }
    const over = await request('amy', { name: 'bob' });
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: 'rate_limited' });
    // Another user is not affected.
    expect((await request('cat', { name: 'bob' })).status).toBe(201);
    now += FRIEND_REQUEST_WINDOW_MS;
    expect((await request('amy', { name: 'bob' })).status).toBe(201);
  });

  it(`friend limit ${FRIENDS_MAX}: mine → friend_limit, theirs on auto-accept → friend_limit_other`, async () => {
    for (let i = 0; i < FRIENDS_MAX; i++) {
      db.users.push(mk(`f${i}`, `F${i}`));
      db.friendships.push({ requesterId: 'amy', addresseeId: `f${i}`, status: 'accepted' });
    }
    const mine = await request('amy', { name: 'bob' });
    expect(mine.status).toBe(409);
    expect(await mine.json()).toEqual({ error: 'friend_limit' });
    // Bob can still send Amy a request (pending does not count), but accepting it fails for Amy.
    expect((await request('bob', { name: 'amy' })).status).toBe(201);
    const accept = await call('POST', '/requests/bob/accept', 'amy');
    expect(accept.status).toBe(409);
    expect(await accept.json()).toEqual({ error: 'friend_limit' });
    // Cat's own request to Amy cannot auto-accept either: Amy is full.
    db.friendships.push({ requesterId: 'amy', addresseeId: 'cat', status: 'pending' });
    const other = await request('cat', { name: 'amy' });
    expect(other.status).toBe(409);
    expect(await other.json()).toEqual({ error: 'friend_limit_other' });
  });
});

describe('accept / decline / cancel / unfriend', () => {
  beforeEach(() => {
    db.friendships.push({ requesterId: 'bob', addresseeId: 'amy', status: 'pending' });
  });

  it('accept → 204, friends on both sides, requester notified', async () => {
    const res = await call('POST', '/requests/bob/accept', 'amy');
    expect(res.status).toBe(204);
    expect(ids((await list('amy')).friends)).toEqual(['bob']);
    expect(ids((await list('bob')).friends)).toEqual(['amy']);
    expect(notify).toHaveBeenCalledWith('bob', { kind: 'accepted', userId: 'amy' });
    expect(notify).toHaveBeenCalledWith('amy', { kind: 'sync', userId: 'bob' });
  });

  it('accepting a missing or own request → 404 no_request', async () => {
    expect((await call('POST', '/requests/cat/accept', 'amy')).status).toBe(404);
    const own = await call('POST', '/requests/amy/accept', 'bob');
    expect(own.status).toBe(404);
    expect(await own.json()).toEqual({ error: 'no_request' });
  });

  it('decline → 204, row gone, requester notified (removed); twice → 404', async () => {
    expect((await call('POST', '/requests/bob/decline', 'amy')).status).toBe(204);
    expect(db.friendships).toEqual([]);
    expect(notify).toHaveBeenCalledWith('bob', { kind: 'removed', userId: 'amy' });
    expect((await call('POST', '/requests/bob/decline', 'amy')).status).toBe(404);
  });

  it('cancel outgoing → 204; the addressee cannot cancel it (404)', async () => {
    expect((await call('DELETE', '/requests/bob', 'amy')).status).toBe(404);
    expect((await call('DELETE', '/requests/amy', 'bob')).status).toBe(204);
    expect(db.friendships).toEqual([]);
    expect(notify).toHaveBeenCalledWith('amy', { kind: 'removed', userId: 'bob' });
  });

  it('unfriend → 204 from either side; not friends → 404 not_friends', async () => {
    const pending = await call('DELETE', '/bob', 'amy');
    expect(pending.status).toBe(404);
    expect(await pending.json()).toEqual({ error: 'not_friends' });
    await call('POST', '/requests/bob/accept', 'amy');
    notify.mockClear();
    expect((await call('DELETE', '/amy', 'bob')).status).toBe(204);
    expect(db.friendships).toEqual([]);
    expect(notify).toHaveBeenCalledWith('amy', { kind: 'removed', userId: 'bob' });
  });
});

describe('blocks', () => {
  it('block by name ends a friendship; the blocked user is told only "removed"', async () => {
    db.friendships.push({ requesterId: 'amy', addresseeId: 'bob', status: 'accepted' });
    const res = await call('POST', '/blocks', 'amy', { name: 'BOB' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { id: string }).id).toBe('bob');
    expect(db.friendships).toEqual([]);
    expect(db.blocks).toEqual([{ blockerId: 'amy', blockedId: 'bob' }]);
    expect(notify).toHaveBeenCalledWith('bob', { kind: 'removed', userId: 'amy' });
    expect(ids((await list('amy')).blocked)).toEqual(['bob']);
    expect((await list('bob')).blocked).toEqual([]);
  });

  it('block by id removes a pending request either way; idempotent; no notify without one', async () => {
    db.friendships.push({ requesterId: 'cat', addresseeId: 'amy', status: 'pending' });
    expect((await call('POST', '/blocks', 'amy', { userId: 'cat' })).status).toBe(200);
    expect(db.friendships).toEqual([]);
    notify.mockClear();
    expect((await call('POST', '/blocks', 'amy', { userId: 'cat' })).status).toBe(200);
    expect(db.blocks).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('amy', { kind: 'sync', userId: 'cat' });
  });

  it('block errors: self 400, unknown 404, bad body 400', async () => {
    expect((await call('POST', '/blocks', 'amy', { userId: 'amy' })).status).toBe(400);
    expect((await call('POST', '/blocks', 'amy', { name: 'Ghost' })).status).toBe(404);
    expect((await call('POST', '/blocks', 'amy', {})).status).toBe(400);
  });

  it('unblock → 204, then requests work again; not blocked → 404 not_blocked', async () => {
    db.blocks.push({ blockerId: 'amy', blockedId: 'bob' });
    expect((await request('bob', { name: 'amy' })).status).toBe(403);
    expect((await call('DELETE', '/blocks/bob', 'amy')).status).toBe(204);
    expect(db.blocks).toEqual([]);
    expect((await request('bob', { name: 'amy' })).status).toBe(201);
    const again = await call('DELETE', '/blocks/bob', 'amy');
    expect(again.status).toBe(404);
    expect(await again.json()).toEqual({ error: 'not_blocked' });
  });

  it('a blocked friend request cannot be accepted', async () => {
    db.friendships.push({ requesterId: 'bob', addresseeId: 'amy', status: 'pending' });
    db.blocks.push({ blockerId: 'bob', blockedId: 'amy' });
    const res = await call('POST', '/requests/bob/accept', 'amy');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'blocked' });
  });
});
