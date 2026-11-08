import { Discord, generateCodeVerifier, generateState } from 'arctic';
import { Hono } from 'hono';
import { requireSession } from '../auth/middleware';
import {
  deleteOAuthCookies,
  deleteSessionCookie,
  getOAuthCookies,
  getSessionToken,
  setOAuthCookies,
  setSessionCookie,
} from '../auth/cookie';
import { createSession, invalidateSession } from '../auth/session';
import { upsertUser, type DiscordProfile } from '../auth/upsertUser';
import { env } from '../env';

const discord = new Discord(
  env.discordClientId,
  env.discordClientSecret,
  `${env.backendOrigin}/api/auth/callback/discord`,
);

type DiscordUser = DiscordProfile;

const loginFailedUrl = () => `${env.frontendOrigin}/login?error=oauth`;

async function fetchDiscordUser(accessToken: string): Promise<DiscordUser> {
  const res = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Discord /users/@me failed with ${res.status}`);
  return (await res.json()) as DiscordUser;
}

export const authRoutes = new Hono();

authRoutes.get('/discord', (c) => {
  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const url = discord.createAuthorizationURL(state, codeVerifier, ['identify']);
  setOAuthCookies(c, state, codeVerifier);
  return c.redirect(url.toString(), 302);
});

authRoutes.get('/callback/discord', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state');
  const stored = getOAuthCookies(c);
  deleteOAuthCookies(c);
  // Every rejection here returns before any DB or Discord call.
  if (c.req.query('error') || !code || !state || !stored.state || !stored.codeVerifier) {
    return c.redirect(loginFailedUrl(), 302);
  }
  if (state !== stored.state) return c.redirect(loginFailedUrl(), 302);

  try {
    const tokens = await discord.validateAuthorizationCode(code, stored.codeVerifier);
    const profile = await fetchDiscordUser(tokens.accessToken());
    const now = new Date();
    const userId = await upsertUser(profile, now);
    // Banned users still get a session; /api/me and the Colyseus onAuth enforce the ban.
    const { token, session } = await createSession(userId, now);
    setSessionCookie(c, token, session.expiresAt, now);
    return c.redirect(`${env.frontendOrigin}/`, 302);
  } catch (error) {
    console.error('Discord OAuth callback failed', error);
    return c.redirect(loginFailedUrl(), 302);
  }
});

authRoutes.post('/logout', async (c) => {
  const token = getSessionToken(c);
  if (token) await invalidateSession(token);
  deleteSessionCookie(c);
  return c.body(null, 204);
});

/** Raw session token for the Colyseus client's `joinOptions.token`. */
authRoutes.get('/token', requireSession, (c) => c.json({ token: c.get('sessionToken') }));
