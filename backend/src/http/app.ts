import type { BannedResponse, MeUser } from '@drasil/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { requireSession } from '../auth/middleware';
import { env } from '../env';
import { authRoutes } from './auth';

export const app = new Hono();

app.onError((err, c) => {
  console.error('http', c.req.method, c.req.path, err);
  return c.json({ error: 'internal' }, 500);
});

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.use('/api/*', cors({ origin: env.frontendOrigin, credentials: true }));

app.get('/health', (c) => c.json({ ok: true }));

app.route('/api/auth', authRoutes);

app.get('/api/me', requireSession, (c) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  return c.json<MeUser>({
    id: user.id,
    discordId: user.discordId,
    displayName: user.displayName,
    avatar: user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png`
      : null,
  });
});
