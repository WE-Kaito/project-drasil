import { describe, expect, it } from 'vitest';
import {
  DM_HISTORY_MAX,
  DM_MAX_AGE_MS,
  DM_MAX_LENGTH,
  DM_QUEUE_MAX,
  addDmEntries,
  checkDirectMessageSend,
  directMessageDecision,
  directMessageExpired,
  directMessageQueueFull,
  dmPeer,
  dmUnreadCount,
  markDmDelivered,
  mergeDmBooks,
  parseDmBook,
  pruneDmBook,
  pruneDmLog,
  settleDmQueued,
  toDmLogEntry,
  type DmLogEntry,
  type FriendRelation,
} from '../src';

const NOW = Date.UTC(2026, 10, 8, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

const entry = (id: string, createdAt: number, over: Partial<DmLogEntry> = {}): DmLogEntry => ({
  id,
  mine: false,
  body: `body ${id}`,
  createdAt,
  queued: false,
  ...over,
});

const friends: FriendRelation = {
  friendship: { requesterId: 'a', status: 'accepted' },
  iBlocked: false,
  blockedMe: false,
};

describe('checkDirectMessageSend', () => {
  it('trims the body and keeps inner whitespace and newlines', () => {
    expect(checkDirectMessageSend({ to: 'u-b', body: '  hi\n  there ' })).toEqual({
      ok: true,
      to: 'u-b',
      body: 'hi\n  there',
    });
  });

  it('accepts exactly DM_MAX_LENGTH characters and rejects one more (never cut)', () => {
    expect(DM_MAX_LENGTH).toBe(500);
    expect(checkDirectMessageSend({ to: 'u-b', body: 'x'.repeat(500) }).ok).toBe(true);
    expect(checkDirectMessageSend({ to: 'u-b', body: 'x'.repeat(501) })).toEqual({
      ok: false,
      code: 'invalid_body',
      to: 'u-b',
    });
  });

  it('rejects empty, whitespace-only and non-string bodies', () => {
    for (const body of ['', '   \n ', 5, null, undefined]) {
      expect(checkDirectMessageSend({ to: 'u-b', body })).toMatchObject({
        ok: false,
        code: 'invalid_body',
      });
    }
  });

  it('rejects a missing or malformed recipient as not_friends', () => {
    for (const to of [undefined, '', 7, 'x'.repeat(65)]) {
      expect(checkDirectMessageSend({ to, body: 'hi' })).toEqual({
        ok: false,
        code: 'not_friends',
        to: '',
      });
    }
    expect(checkDirectMessageSend(null)).toEqual({ ok: false, code: 'invalid_body', to: '' });
    expect(checkDirectMessageSend('hi')).toEqual({ ok: false, code: 'invalid_body', to: '' });
  });
});

describe('directMessageDecision', () => {
  it('allows accepted friends, whoever sent the request', () => {
    expect(directMessageDecision('a', 'b', friends)).toEqual({ ok: true });
    expect(
      directMessageDecision('a', 'b', {
        ...friends,
        friendship: { requesterId: 'b', status: 'accepted' },
      }),
    ).toEqual({ ok: true });
  });

  it('rejects strangers, pending requests, blocks either way and myself', () => {
    const no = { error: 'not_friends' };
    expect(directMessageDecision('a', 'b', { ...friends, friendship: null })).toEqual(no);
    expect(
      directMessageDecision('a', 'b', {
        ...friends,
        friendship: { requesterId: 'a', status: 'pending' },
      }),
    ).toEqual(no);
    expect(directMessageDecision('a', 'b', { ...friends, iBlocked: true })).toEqual(no);
    expect(directMessageDecision('a', 'b', { ...friends, blockedMe: true })).toEqual(no);
    expect(directMessageDecision('a', 'a', friends)).toEqual(no);
  });
});

describe('queue rules', () => {
  it('the pair queue is full at DM_QUEUE_MAX', () => {
    expect(DM_QUEUE_MAX).toBe(50);
    expect(directMessageQueueFull(49)).toBe(false);
    expect(directMessageQueueFull(50)).toBe(true);
  });

  it('a queued message expires after 3 days', () => {
    expect(DM_MAX_AGE_MS).toBe(3 * DAY);
    expect(directMessageExpired(NOW - 3 * DAY, NOW)).toBe(false);
    expect(directMessageExpired(NOW - 3 * DAY - 1, NOW)).toBe(true);
  });
});

describe('client history', () => {
  it('dmPeer and toDmLogEntry see the message from my side', () => {
    const sent = {
      id: 'm1',
      fromUserId: 'me',
      toUserId: 'amy',
      body: 'hi',
      createdAt: NOW,
      queued: true,
    };
    expect(dmPeer('me', sent)).toBe('amy');
    expect(toDmLogEntry('me', sent)).toEqual(
      entry('m1', NOW, { mine: true, body: 'hi', queued: true }),
    );
    // The recipient never sees a message as queued.
    expect(dmPeer('amy', sent)).toBe('me');
    expect(toDmLogEntry('amy', sent)).toEqual(entry('m1', NOW, { body: 'hi' }));
  });

  it('pruneDmLog drops entries older than 3 days and keeps the newest DM_HISTORY_MAX', () => {
    const old = entry('old', NOW - 3 * DAY - 1);
    const edge = entry('edge', NOW - 3 * DAY);
    expect(pruneDmLog([old, edge], NOW)).toEqual([edge]);
    const fresh = [edge];
    expect(pruneDmLog(fresh, NOW)).toBe(fresh);
    const many = Array.from({ length: DM_HISTORY_MAX + 5 }, (_, i) =>
      entry(`m${i}`, NOW - 1000 + i),
    );
    const kept = pruneDmLog(many, NOW);
    expect(kept).toHaveLength(DM_HISTORY_MAX);
    expect(kept[0]!.id).toBe('m5');
    expect(kept.at(-1)!.id).toBe(`m${DM_HISTORY_MAX + 4}`);
  });

  it('addDmEntries deduplicates by id, sorts, and never re-queues a delivered message', () => {
    const a = entry('a', NOW - 10, { mine: true, queued: false });
    const b = entry('b', NOW - 20);
    const merged = addDmEntries([a], [b, { ...a, queued: true }], NOW);
    expect(merged).toEqual([b, a]);
    const queued = entry('q', NOW - 5, { mine: true, queued: true });
    expect(addDmEntries([queued], [{ ...queued }], NOW)[0]!.queued).toBe(true);
    expect(addDmEntries([queued], [{ ...queued, queued: false }], NOW)[0]!.queued).toBe(false);
  });

  it('markDmDelivered and settleDmQueued clear the queued hint', () => {
    const q1 = entry('q1', NOW - 3, { mine: true, queued: true });
    const q2 = entry('q2', NOW - 2, { mine: true, queued: true });
    const list = [q1, q2];
    expect(markDmDelivered(list, new Set(['x']))).toBe(list);
    expect(markDmDelivered(list, new Set(['q1'])).map((e) => e.queued)).toEqual([false, true]);
    // On join the server lists what is still queued; the rest was delivered meanwhile.
    expect(settleDmQueued(list, new Set(['q1', 'q2']))).toBe(list);
    expect(settleDmQueued(list, new Set(['q2'])).map((e) => e.queued)).toEqual([false, true]);
  });

  it('dmUnreadCount counts their messages after the read mark and my own last message', () => {
    const list = [
      entry('t1', NOW - 50),
      entry('m1', NOW - 40, { mine: true }),
      entry('t2', NOW - 30),
      entry('t3', NOW - 20),
    ];
    expect(dmUnreadCount(list, 0)).toBe(2);
    expect(dmUnreadCount(list, NOW - 30)).toBe(1);
    expect(dmUnreadCount(list, NOW)).toBe(0);
    expect(dmUnreadCount([entry('t1', NOW - 50)], 0)).toBe(1);
  });

  it('parseDmBook survives garbage, prunes, and drops empty conversations with their marks', () => {
    expect(parseDmBook(null, NOW)).toEqual({ convos: {}, readAt: {} });
    expect(parseDmBook('nope', NOW)).toEqual({ convos: {}, readAt: {} });
    const book = parseDmBook(
      {
        convos: {
          amy: [entry('a2', NOW - 1), { id: 'bad' }, entry('a1', NOW - 2)],
          bob: [entry('b1', NOW - 4 * DAY)],
          cat: 'x',
        },
        readAt: { amy: NOW - 2, bob: NOW, cat: 'x' },
      },
      NOW,
    );
    expect(book).toEqual({
      convos: { amy: [entry('a1', NOW - 2), entry('a2', NOW - 1)] },
      readAt: { amy: NOW - 2 },
    });
  });

  it('pruneDmBook ages out whole conversations', () => {
    const book = {
      convos: { amy: [entry('a1', NOW - 1)], bob: [entry('b1', NOW - 1)] },
      readAt: { amy: 5, bob: 6 },
    };
    expect(pruneDmBook(book, NOW - 1 + 3 * DAY)).toEqual({
      convos: { amy: [entry('a1', NOW - 1)], bob: [entry('b1', NOW - 1)] },
      readAt: { amy: 5, bob: 6 },
    });
    expect(pruneDmBook(book, NOW + 3 * DAY)).toEqual({ convos: {}, readAt: {} });
  });

  it('mergeDmBooks unites conversations and keeps the later read mark', () => {
    const q = entry('q', NOW - 5, { mine: true, queued: true });
    const a = { convos: { amy: [q] }, readAt: { amy: 10 } };
    const b = {
      convos: { amy: [{ ...q, queued: false }, entry('t', NOW - 1)], bob: [entry('b', NOW - 2)] },
      readAt: { amy: 3, bob: 7 },
    };
    expect(mergeDmBooks(a, b, NOW)).toEqual({
      convos: {
        amy: [{ ...q, queued: false }, entry('t', NOW - 1)],
        bob: [entry('b', NOW - 2)],
      },
      readAt: { amy: 10, bob: 7 },
    });
  });
});
