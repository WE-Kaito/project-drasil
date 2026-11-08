import { describe, expect, it } from 'vitest';
import {
  FRIEND_REQUESTS_PER_HOUR,
  FRIEND_REQUEST_WINDOW_MS,
  FRIENDS_MAX,
  acceptDecision,
  canPair,
  friendRequestDecision,
  friendState,
  nextFreeDisplayName,
  pairableIndices,
  requestsInWindow,
  type FriendRelation,
  type FriendsList,
} from '../src';

const none: FriendRelation = { friendship: null, iBlocked: false, blockedMe: false };
const counts = { mine: 0, theirs: 0 };

describe('nextFreeDisplayName', () => {
  it('keeps a free name', () => {
    expect(nextFreeDisplayName('Kaito', ['Agumon', 'Kaito2'])).toBe('Kaito');
  });

  it('appends the lowest free counting number, case-insensitively', () => {
    expect(nextFreeDisplayName('Kaito', ['kaito'])).toBe('Kaito1');
    expect(nextFreeDisplayName('Kaito', ['KAITO', 'kaito1'])).toBe('Kaito2');
    expect(nextFreeDisplayName('Kaito', ['Kaito', 'Kaito2'])).toBe('Kaito1');
    expect(nextFreeDisplayName('Kaito', ['Kaito', 'Kaito1', 'Kaito2', 'Kaito3'])).toBe('Kaito4');
  });

  it('a name ending in a digit just gets another number', () => {
    expect(nextFreeDisplayName('Kaito1', ['Kaito1'])).toBe('Kaito11');
  });
});

describe('friendRequestDecision', () => {
  it('creates a request between strangers', () => {
    expect(friendRequestDecision('a', 'b', none, counts, 0)).toEqual({ ok: 'create' });
  });

  it('rejects self, blocks either way, existing friendship or own pending request', () => {
    expect(friendRequestDecision('a', 'a', none, counts, 0)).toEqual({ error: 'self' });
    expect(friendRequestDecision('a', 'b', { ...none, iBlocked: true }, counts, 0)).toEqual({
      error: 'blocked',
    });
    expect(friendRequestDecision('a', 'b', { ...none, blockedMe: true }, counts, 0)).toEqual({
      error: 'blocked',
    });
    const accepted = { ...none, friendship: { requesterId: 'b', status: 'accepted' as const } };
    expect(friendRequestDecision('a', 'b', accepted, counts, 0)).toEqual({
      error: 'already_friends',
    });
    const mine = { ...none, friendship: { requesterId: 'a', status: 'pending' as const } };
    expect(friendRequestDecision('a', 'b', mine, counts, 0)).toEqual({
      error: 'already_requested',
    });
  });

  it('accepts automatically when they asked me already (rate limit does not apply)', () => {
    const theirs = { ...none, friendship: { requesterId: 'b', status: 'pending' as const } };
    expect(friendRequestDecision('a', 'b', theirs, counts, FRIEND_REQUESTS_PER_HOUR)).toEqual({
      ok: 'accept',
    });
    expect(friendRequestDecision('a', 'b', theirs, { mine: 0, theirs: FRIENDS_MAX }, 0)).toEqual({
      error: 'friend_limit_other',
    });
  });

  it('enforces the friend limit and the hourly request limit', () => {
    expect(friendRequestDecision('a', 'b', none, { mine: FRIENDS_MAX, theirs: 0 }, 0)).toEqual({
      error: 'friend_limit',
    });
    expect(friendRequestDecision('a', 'b', none, counts, FRIEND_REQUESTS_PER_HOUR)).toEqual({
      error: 'rate_limited',
    });
    expect(friendRequestDecision('a', 'b', none, counts, FRIEND_REQUESTS_PER_HOUR - 1)).toEqual({
      ok: 'create',
    });
  });
});

describe('acceptDecision', () => {
  const pending = { ...none, friendship: { requesterId: 'b', status: 'pending' as const } };
  it('accepts a pending request they sent', () => {
    expect(acceptDecision('a', 'b', pending, counts)).toEqual({ ok: true });
  });

  it('rejects a missing, own or already accepted request', () => {
    expect(acceptDecision('a', 'b', none, counts)).toEqual({ error: 'no_request' });
    const own = { ...none, friendship: { requesterId: 'a', status: 'pending' as const } };
    expect(acceptDecision('a', 'b', own, counts)).toEqual({ error: 'no_request' });
    const accepted = { ...none, friendship: { requesterId: 'b', status: 'accepted' as const } };
    expect(acceptDecision('a', 'b', accepted, counts)).toEqual({ error: 'no_request' });
  });

  it('respects blocks and both friend limits', () => {
    expect(acceptDecision('a', 'b', { ...pending, blockedMe: true }, counts)).toEqual({
      error: 'blocked',
    });
    expect(acceptDecision('a', 'b', pending, { mine: FRIENDS_MAX, theirs: 0 })).toEqual({
      error: 'friend_limit',
    });
    expect(acceptDecision('a', 'b', pending, { mine: 0, theirs: FRIENDS_MAX })).toEqual({
      error: 'friend_limit_other',
    });
  });
});

describe('requestsInWindow', () => {
  it('keeps only the sends of the last hour', () => {
    const now = 10 * FRIEND_REQUEST_WINDOW_MS;
    expect(requestsInWindow([now - FRIEND_REQUEST_WINDOW_MS, now - 1, now], now)).toEqual([
      now - 1,
      now,
    ]);
  });
});

describe('Quick Play pairing with blocks', () => {
  it('canPair is false when either side blocks the other', () => {
    expect(canPair({ userId: 'a', blockedIds: [] }, { userId: 'b', blockedIds: [] })).toBe(true);
    expect(canPair({ userId: 'a', blockedIds: ['b'] }, { userId: 'b', blockedIds: [] })).toBe(
      false,
    );
    expect(
      canPair({ userId: 'a', blockedIds: new Set() }, { userId: 'b', blockedIds: new Set(['a']) }),
    ).toBe(false);
  });

  it('pairs first come, first served, skipping blocked pairs', () => {
    const q = (id: string, blocked: string[] = []) => ({ userId: id, blockedIds: blocked });
    expect(pairableIndices([q('a'), q('b')])).toEqual([0, 1]);
    expect(pairableIndices([q('a', ['b']), q('b')])).toBeNull();
    expect(pairableIndices([q('a', ['b']), q('b'), q('c')])).toEqual([0, 2]);
    expect(pairableIndices([q('a', ['b', 'c']), q('b'), q('c')])).toEqual([1, 2]);
    expect(pairableIndices([q('a')])).toBeNull();
  });
});

describe('friendState', () => {
  const user = (id: string) => ({
    id,
    displayName: id,
    avatarId: 'agumon',
    discordAvatarUrl: null,
  });
  const list: FriendsList = {
    friends: [user('f')],
    incoming: [user('i')],
    outgoing: [user('o')],
    blocked: [user('x')],
  };
  it('reads the relation from the loaded list', () => {
    expect(friendState('me', 'me', list)).toBe('self');
    expect(friendState('me', 'f', list)).toBe('friend');
    expect(friendState('me', 'i', list)).toBe('incoming');
    expect(friendState('me', 'o', list)).toBe('outgoing');
    expect(friendState('me', 'x', list)).toBe('blocked');
    expect(friendState('me', 'n', list)).toBe('none');
    expect(friendState('me', 'f', undefined)).toBe('none');
  });
});
