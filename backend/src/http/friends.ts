import {
  acceptDecision,
  friendRequestDecision,
  requestsInWindow,
  type BannedResponse,
  type FriendRequestResult,
  type FriendUser,
  type FriendsError,
  type FriendsErrorCode,
  type FriendsList,
} from '@drasil/shared';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { requireSession, type SessionVariables } from '../auth/middleware';
import {
  acceptRequest,
  blockUser,
  countFriends,
  createRequest,
  deleteFriendship,
  deleteRequest,
  findUserById,
  findUserByName,
  listFriends,
  loadRelation,
  toFriendUser,
  unblockUser,
  type FriendTarget,
} from '../friends/friendStore';
import { notifyFriendsEvent } from '../rooms/presenceNotify';

/*
 * REST `/api/friends` (ADR-075), cookie auth. Every change notifies the other user (when it
 * concerns them) and the actor's own other tabs through the presence room (ADR-076).
 */

const STATUS: Record<FriendsErrorCode, ContentfulStatusCode> = {
  invalid_target: 400,
  self: 400,
  not_found: 404,
  no_request: 404,
  not_friends: 404,
  not_blocked: 404,
  blocked: 403,
  already_friends: 409,
  already_requested: 409,
  friend_limit: 409,
  friend_limit_other: 409,
  rate_limited: 429,
};

/** Clock of the request limiter (tests move it). */
export const friendsClock = { now: () => Date.now() };

/**
 * Successful request sends per user (epoch ms), for the hourly limit (ADR-075). Process memory
 * like the rooms (one backend instance); a restart forgets it.
 */
const sends = new Map<string, number[]>();

/** Tests: forget every send. */
export function resetFriendRequestLimiter() {
  sends.clear();
}

function recentSends(userId: string, now: number): number[] {
  const times = requestsInWindow(sends.get(userId) ?? [], now);
  if (times.length > 0) sends.set(userId, times);
  else sends.delete(userId);
  return times;
}

type Ctx = Context<{ Variables: SessionVariables }>;

const fail = (c: Ctx, error: FriendsErrorCode) => c.json<FriendsError>({ error }, STATUS[error]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `{ name }` (exact, case-insensitive) or `{ userId }`; banned users count as not found. */
async function resolveTarget(
  c: Ctx,
): Promise<{ target: FriendTarget } | { error: FriendsErrorCode }> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body)) return { error: 'invalid_target' };
  const { name, userId } = body;
  let target: FriendTarget | null;
  if (
    typeof userId === 'string' &&
    userId.length > 0 &&
    userId.length <= 64 &&
    name === undefined
  ) {
    target = await findUserById(userId);
  } else if (typeof name === 'string' && userId === undefined) {
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 64) return { error: 'invalid_target' };
    target = await findUserByName(trimmed);
  } else {
    return { error: 'invalid_target' };
  }
  if (!target || target.banned) return { error: 'not_found' };
  return { target };
}

const counts = async (meId: string, otherId: string) => {
  const [mine, theirs] = await Promise.all([countFriends(meId), countFriends(otherId)]);
  return { mine, theirs };
};

export const friendRoutes = new Hono<{ Variables: SessionVariables }>();

friendRoutes.use(requireSession);

friendRoutes.use(async (c, next) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  await next();
});

friendRoutes.get('/', async (c) => c.json<FriendsList>(await listFriends(c.get('user').id)));

/** Sends a request; when they had asked me already, accepts theirs instead (`accepted`). */
friendRoutes.post('/requests', async (c) => {
  const meId = c.get('user').id;
  const resolved = await resolveTarget(c);
  if ('error' in resolved) return fail(c, resolved.error);
  const { target } = resolved;
  const user: FriendUser = toFriendUser(target);
  if (target.id === meId) return fail(c, 'self');

  // Two rounds at most: a concurrent request of the other user turns ours into an accept.
  for (let round = 0; round < 2; round++) {
    const now = friendsClock.now();
    const decision = friendRequestDecision(
      meId,
      target.id,
      await loadRelation(meId, target.id),
      await counts(meId, target.id),
      recentSends(meId, now).length,
    );
    if ('error' in decision) return fail(c, decision.error);
    if (decision.ok === 'accept') {
      if (!(await acceptRequest(target.id, meId))) continue;
      await notifyFriendsEvent(target.id, { kind: 'accepted', userId: meId });
      await notifyFriendsEvent(meId, { kind: 'sync', userId: target.id });
      return c.json<FriendRequestResult>({ status: 'accepted', user }, 200);
    }
    if (!(await createRequest(meId, target.id, new Date(now)))) continue;
    sends.set(meId, [...recentSends(meId, now), now]);
    await notifyFriendsEvent(target.id, { kind: 'request', userId: meId });
    await notifyFriendsEvent(meId, { kind: 'sync', userId: target.id });
    return c.json<FriendRequestResult>({ status: 'pending', user }, 201);
  }
  return fail(c, 'already_requested');
});

friendRoutes.post('/requests/:userId/accept', async (c) => {
  const meId = c.get('user').id;
  const otherId = c.req.param('userId');
  const decision = acceptDecision(
    meId,
    otherId,
    await loadRelation(meId, otherId),
    await counts(meId, otherId),
  );
  if ('error' in decision) return fail(c, decision.error);
  if (!(await acceptRequest(otherId, meId))) return fail(c, 'no_request');
  await notifyFriendsEvent(otherId, { kind: 'accepted', userId: meId });
  await notifyFriendsEvent(meId, { kind: 'sync', userId: otherId });
  return c.body(null, 204);
});

friendRoutes.post('/requests/:userId/decline', async (c) => {
  const meId = c.get('user').id;
  const otherId = c.req.param('userId');
  if (!(await deleteRequest(otherId, meId))) return fail(c, 'no_request');
  await notifyFriendsEvent(otherId, { kind: 'removed', userId: meId });
  await notifyFriendsEvent(meId, { kind: 'sync', userId: otherId });
  return c.body(null, 204);
});

/** Cancels my outgoing request. */
friendRoutes.delete('/requests/:userId', async (c) => {
  const meId = c.get('user').id;
  const otherId = c.req.param('userId');
  if (!(await deleteRequest(meId, otherId))) return fail(c, 'no_request');
  await notifyFriendsEvent(otherId, { kind: 'removed', userId: meId });
  await notifyFriendsEvent(meId, { kind: 'sync', userId: otherId });
  return c.body(null, 204);
});

/** Blocks by `{ userId }` or `{ name }`; any friendship or request with them ends. */
friendRoutes.post('/blocks', async (c) => {
  const meId = c.get('user').id;
  const resolved = await resolveTarget(c);
  if ('error' in resolved) return fail(c, resolved.error);
  const { target } = resolved;
  if (target.id === meId) return fail(c, 'self');
  const removed = await blockUser(meId, target.id, new Date(friendsClock.now()));
  // The blocked user only learns that the friendship / request is gone, not why.
  if (removed) await notifyFriendsEvent(target.id, { kind: 'removed', userId: meId });
  await notifyFriendsEvent(meId, { kind: 'sync', userId: target.id });
  return c.json<FriendUser>(toFriendUser(target), 200);
});

friendRoutes.delete('/blocks/:userId', async (c) => {
  const meId = c.get('user').id;
  const otherId = c.req.param('userId');
  if (!(await unblockUser(meId, otherId))) return fail(c, 'not_blocked');
  await notifyFriendsEvent(meId, { kind: 'sync', userId: otherId });
  return c.body(null, 204);
});

/** Unfriend. */
friendRoutes.delete('/:userId', async (c) => {
  const meId = c.get('user').id;
  const otherId = c.req.param('userId');
  if (!(await deleteFriendship(meId, otherId))) return fail(c, 'not_friends');
  await notifyFriendsEvent(otherId, { kind: 'removed', userId: meId });
  await notifyFriendsEvent(meId, { kind: 'sync', userId: otherId });
  return c.body(null, 204);
});
