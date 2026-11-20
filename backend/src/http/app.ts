import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from '../env';
import { adminRoutes } from './admin';
import { authRoutes } from './auth';
import { cardRoutes } from './cards';
import { chatRoutes } from './chat';
import { customCardRoutes } from './customCards';
import { deckRoutes } from './decks';
import { discordRoutes } from './discord';
import { friendRoutes } from './friends';
import { lobbyRoutes } from './lobbies';
import { meRoutes } from './me';
import { reportRoutes } from './reports';

export const app = new Hono();

app.onError((err, c) => {
  console.error('http', c.req.method, c.req.path, err);
  return c.json({ error: 'internal' }, 500);
});

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.use('/api/*', cors({ origin: env.frontendOrigin, credentials: true }));

app.get('/health', (c) => c.json({ ok: true }));

app.route('/api/auth', authRoutes);

app.route('/api/me', meRoutes);

app.route('/api/cards', cardRoutes);

app.route('/api/decks', deckRoutes);

app.route('/api/chat', chatRoutes);

app.route('/api/friends', friendRoutes);

app.route('/api/lobbies', lobbyRoutes);

app.route('/api/reports', reportRoutes);

app.route('/api/admin', adminRoutes);

app.route('/api/custom-cards', customCardRoutes);

app.route('/api/discord', discordRoutes);
