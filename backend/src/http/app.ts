import type { BannedResponse, MeUser } from '@drasil/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { auth } from '../auth/auth';

export const app = new Hono();

app.use('/api/*', cors({ origin: process.env.FRONTEND_ORIGIN ?? '', credentials: true }));

app.get('/health', (c) => c.json({ ok: true }));

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

app.get('/api/me', async (c) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: 'unauthenticated' }, 401);
  const { user } = session;
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason ?? null }, 403);
  }
  return c.json<MeUser>({
    id: user.id,
    discordId: user.discordId ?? null,
    displayName: user.name,
    avatar: user.image ?? null,
  });
});
