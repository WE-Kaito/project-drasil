import type { GlobalChatMessage } from '@drasil/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listReplies, listTopLevel } from '../src/chat/chatStore';

// No DB: session validation ('tok' = u1, 'ban' = banned) and the chat store are mocked.
vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) =>
    token === 'tok' || token === 'ban'
      ? {
          session: { id: 's1', expiresAt: new Date(Date.now() + 3.6e6) },
          user:
            token === 'tok'
              ? { id: 'u1', banned: false, banReason: null }
              : { id: 'u3', banned: true, banReason: 'spam' },
        }
      : null,
  ),
}));

const reply: GlobalChatMessage = {
  id: 'r1',
  parentId: 'm1',
  body: 'hi',
  createdAt: 5,
  author: { id: 'u2', displayName: 'Bea', avatarId: 'agumon', discordAvatarUrl: null },
  replyCount: 0,
};

vi.mock('../src/chat/chatStore', () => ({
  listTopLevel: vi.fn(async () => ({ messages: [], hasMore: false })),
  listReplies: vi.fn(async () => []),
}));

const { app } = await import('../src/http/app');
const auth = { Cookie: 'drasil_session=tok' };

beforeEach(() => {
  vi.mocked(listTopLevel).mockClear();
  vi.mocked(listReplies).mockClear();
});

describe('GET /api/chat/messages', () => {
  it('needs a session (401) and rejects banned users (403)', async () => {
    expect((await app.request('/api/chat/messages')).status).toBe(401);
    const banned = await app.request('/api/chat/messages', {
      headers: { Cookie: 'drasil_session=ban' },
    });
    expect(banned.status).toBe(403);
    expect(await banned.json()).toEqual({ error: 'banned', reason: 'spam' });
    expect(listTopLevel).not.toHaveBeenCalled();
  });

  it('without a cursor returns the newest page', async () => {
    vi.mocked(listTopLevel).mockResolvedValueOnce({ messages: [reply], hasMore: true });
    const res = await app.request('/api/chat/messages', { headers: auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ messages: [reply], hasMore: true });
    expect(listTopLevel).toHaveBeenCalledWith(50, undefined);
  });

  it('passes a parsed cursor and rejects a malformed one', async () => {
    const ok = await app.request('/api/chat/messages?before=1700000000000_m1', { headers: auth });
    expect(ok.status).toBe(200);
    expect(listTopLevel).toHaveBeenCalledWith(50, { createdAt: 1_700_000_000_000, id: 'm1' });
    const bad = await app.request('/api/chat/messages?before=nonsense', { headers: auth });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_cursor' });
  });
});

describe('GET /api/chat/messages/:id/replies', () => {
  it('returns the thread oldest → newest as the store delivers it', async () => {
    vi.mocked(listReplies).mockResolvedValueOnce([reply]);
    const res = await app.request('/api/chat/messages/m1/replies', { headers: auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ messages: [reply] });
    expect(listReplies).toHaveBeenCalledWith('m1');
  });

  it('needs a session', async () => {
    expect((await app.request('/api/chat/messages/m1/replies')).status).toBe(401);
  });
});
