import {
  GLOBAL_CHAT_PAGE_SIZE,
  parseGlobalChatCursor,
  type BannedResponse,
  type GlobalChatPage,
  type GlobalChatReplies,
} from '@drasil/shared';
import { Hono } from 'hono';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { listReplies, listTopLevel } from '../chat/chatStore';

/**
 * Global chat reads (ADR-071), cookie auth. Live posting goes through `GlobalChatRoom`.
 * - `GET /messages?before=<cursor>`: the next older page of top-level messages (oldest → newest);
 *   without `before` the newest page. A malformed cursor → 400.
 * - `GET /messages/:id/replies`: every reply of the thread, oldest → newest (unknown id → empty).
 */
export const chatRoutes = new Hono<{ Variables: SessionVariables }>();

chatRoutes.use(requireSession);

chatRoutes.use(async (c, next) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  await next();
});

chatRoutes.get('/messages', async (c) => {
  const raw = c.req.query('before');
  const before = raw === undefined ? undefined : parseGlobalChatCursor(raw);
  if (before === null) return c.json({ error: 'invalid_cursor' }, 400);
  return c.json<GlobalChatPage>(await listTopLevel(GLOBAL_CHAT_PAGE_SIZE, before));
});

chatRoutes.get('/messages/:id/replies', async (c) => {
  const id = c.req.param('id');
  if (id.length === 0 || id.length > 64) return c.json({ error: 'invalid_id' }, 400);
  return c.json<GlobalChatReplies>({ messages: await listReplies(id) });
});
