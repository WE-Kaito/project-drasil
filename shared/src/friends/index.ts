import {
  FRIEND_REQUESTS_PER_HOUR,
  FRIEND_REQUEST_WINDOW_MS,
  FRIENDS_MAX,
  type FriendsErrorCode,
  type FriendsList,
} from '../types/friends';

/*
 * Pure rules for friends, blocks and unique display names (ADR-075). The backend routes and the
 * Quick Play queue decide with these; the stores only read and write rows.
 */

/**
 * The display name a new user gets (human 2026-11-08): `base` when no name in `taken` equals it
 * case-insensitively, else `base` + the lowest free counting number ("Kaito" → "Kaito1" →
 * "Kaito2" …).
 */
export function nextFreeDisplayName(base: string, taken: Iterable<string>): string {
  const lower = new Set<string>();
  for (const name of taken) lower.add(name.toLowerCase());
  if (!lower.has(base.toLowerCase())) return base;
  for (let n = 1; ; n++) {
    const candidate = `${base}${n}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

/** The stored relation between me and another user, as the routes load it. */
export interface FriendRelation {
  /** The one row of the pair, whoever sent it; null when none. */
  friendship: { requesterId: string; status: 'pending' | 'accepted' } | null;
  /** I block them. */
  iBlocked: boolean;
  /** They block me. */
  blockedMe: boolean;
}

export type FriendRequestDecision =
  /** Insert a pending request me → them. */
  | { ok: 'create' }
  /** They asked me already: accepting it is automatic (human 2026-11-08). */
  | { ok: 'accept' }
  | { error: FriendsErrorCode };

/**
 * Whether I may send `targetId` a friend request. `friendCounts`: accepted friendships of me and
 * of them; `recentRequests`: my sends inside the current window (`requestsInWindow`).
 */
export function friendRequestDecision(
  meId: string,
  targetId: string,
  relation: FriendRelation,
  friendCounts: { mine: number; theirs: number },
  recentRequests: number,
): FriendRequestDecision {
  if (meId === targetId) return { error: 'self' };
  if (relation.iBlocked || relation.blockedMe) return { error: 'blocked' };
  const f = relation.friendship;
  if (f?.status === 'accepted') return { error: 'already_friends' };
  if (f && f.requesterId === meId) return { error: 'already_requested' };
  if (friendCounts.mine >= FRIENDS_MAX) return { error: 'friend_limit' };
  if (f) {
    if (friendCounts.theirs >= FRIENDS_MAX) return { error: 'friend_limit_other' };
    return { ok: 'accept' };
  }
  if (recentRequests >= FRIEND_REQUESTS_PER_HOUR) return { error: 'rate_limited' };
  return { ok: 'create' };
}

/** Whether I may accept the pending request `requesterId` sent me. */
export function acceptDecision(
  meId: string,
  requesterId: string,
  relation: FriendRelation,
  friendCounts: { mine: number; theirs: number },
): { ok: true } | { error: FriendsErrorCode } {
  const f = relation.friendship;
  if (!f || f.status !== 'pending' || f.requesterId !== requesterId || requesterId === meId)
    return { error: 'no_request' };
  if (relation.iBlocked || relation.blockedMe) return { error: 'blocked' };
  if (friendCounts.mine >= FRIENDS_MAX) return { error: 'friend_limit' };
  if (friendCounts.theirs >= FRIENDS_MAX) return { error: 'friend_limit_other' };
  return { ok: true };
}

/** The send times (epoch ms) still inside the sliding window ending at `now`. */
export function requestsInWindow(times: readonly number[], now: number): number[] {
  return times.filter((t) => t > now - FRIEND_REQUEST_WINDOW_MS && t <= now);
}

/** A queued player for `pairableIndices`: who they are and whom they block or are blocked by. */
export interface PairCandidate {
  userId: string;
  /** Users this one blocks or is blocked by (either direction). */
  blockedIds: ReadonlySet<string> | readonly string[];
}

const has = (ids: ReadonlySet<string> | readonly string[], id: string) =>
  ids instanceof Set ? ids.has(id) : (ids as readonly string[]).includes(id);

/** Two queued players may play each other unless either blocks the other. */
export function canPair(a: PairCandidate, b: PairCandidate): boolean {
  return a.userId !== b.userId && !has(a.blockedIds, b.userId) && !has(b.blockedIds, a.userId);
}

/**
 * The first pair the Quick Play queue may match, first come first served: the oldest waiting
 * player with the oldest player after them they may play; null when no pair is allowed.
 */
export function pairableIndices(queue: readonly PairCandidate[]): [number, number] | null {
  for (let i = 0; i < queue.length; i++) {
    for (let j = i + 1; j < queue.length; j++) {
      if (canPair(queue[i]!, queue[j]!)) return [i, j];
    }
  }
  return null;
}

/** How the other user relates to me in the loaded friends list (menus, the panel). */
export type FriendState = 'self' | 'friend' | 'outgoing' | 'incoming' | 'blocked' | 'none';

export function friendState(
  meId: string,
  userId: string,
  list: FriendsList | undefined,
): FriendState {
  if (userId === meId) return 'self';
  if (!list) return 'none';
  const inList = (users: FriendsList['friends']) => users.some((u) => u.id === userId);
  if (inList(list.blocked)) return 'blocked';
  if (inList(list.friends)) return 'friend';
  if (inList(list.outgoing)) return 'outgoing';
  if (inList(list.incoming)) return 'incoming';
  return 'none';
}
