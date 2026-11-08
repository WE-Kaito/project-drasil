/*
 * Friends and blocks (ADR-075). REST `/api/friends` (cookie auth) owns every change; the presence
 * room pushes a `FRIENDS_EVENT` to the affected users' own connections so their lists refresh
 * without polling (ADR-076). Private chat, invites, custom lobbies and watching are part C.
 */

/** Accepted friendships per user. */
export const FRIENDS_MAX = 200;
/** Friend requests one user may send per `FRIEND_REQUEST_WINDOW_MS` (sliding window). */
export const FRIEND_REQUESTS_PER_HOUR = 20;
export const FRIEND_REQUEST_WINDOW_MS = 60 * 60 * 1000;

/** One user as the friends panel shows them (avatar like elsewhere, ADR-065). */
export interface FriendUser {
  id: string;
  displayName: string;
  avatarId: string;
  /** The Discord avatar URL when the user turned the option on and it is unlocked; else null. */
  discordAvatarUrl: string | null;
}

/** `GET /api/friends` 200 body; every list sorted by display name (case-insensitive). */
export interface FriendsList {
  friends: FriendUser[];
  /** Requests other users sent me (pending). */
  incoming: FriendUser[];
  /** Requests I sent (pending). */
  outgoing: FriendUser[];
  /** Users I block. Users who block me are never listed. */
  blocked: FriendUser[];
}

/** `POST /api/friends/requests` and `POST /api/friends/blocks` body: exactly one of the two. */
export interface FriendTargetBody {
  /** Exact display name, case-insensitive. */
  name?: string;
  userId?: string;
}

/** `POST /api/friends/requests` 200 / 201 body. `accepted`: they had asked me already. */
export interface FriendRequestResult {
  status: 'pending' | 'accepted';
  user: FriendUser;
}

export type FriendsErrorCode =
  | 'invalid_target'
  | 'not_found'
  | 'self'
  | 'already_friends'
  | 'already_requested'
  | 'blocked'
  | 'friend_limit'
  | 'friend_limit_other'
  | 'rate_limited'
  | 'no_request'
  | 'not_friends'
  | 'not_blocked';

export interface FriendsError {
  error: FriendsErrorCode;
}

export const FRIENDS_ERROR_TEXT: Record<FriendsErrorCode, string> = {
  invalid_target: 'Enter a name.',
  not_found: 'No player with that name.',
  self: 'That is you.',
  already_friends: 'You are already friends.',
  already_requested: 'Request already sent.',
  blocked: 'Not possible with this player.',
  friend_limit: `You have reached ${FRIENDS_MAX} friends.`,
  friend_limit_other: 'This player has too many friends.',
  rate_limited: `At most ${FRIEND_REQUESTS_PER_HOUR} requests per hour.`,
  no_request: 'That request no longer exists.',
  not_friends: 'You are not friends.',
  not_blocked: 'This player is not blocked.',
};

/** Presence room → one user's connections: their friends data changed, refetch it. */
export const FRIENDS_EVENT = 'friends';

export interface FriendsEvent {
  /**
   * `request`: someone sent me a request; `accepted`: someone accepted mine (or both asked);
   * `removed`: a friendship or request with me ended (declined, cancelled, unfriended, or the other
   * side blocked me; which one is not told); `sync`: I changed something myself in another tab.
   */
  kind: 'request' | 'accepted' | 'removed' | 'sync';
  /** The other user. */
  userId: string;
}
