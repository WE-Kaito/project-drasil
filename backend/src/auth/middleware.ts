import { createMiddleware } from 'hono/factory';
import type { Session, User } from '../db/schema';
import { deleteSessionCookie, getSessionToken, setSessionCookie } from './cookie';
import { validateSessionToken } from './session';

export type SessionVariables = { session: Session; user: User; sessionToken: string };

/** Resolves the session from the `drasil_session` cookie; 401 without a valid one. */
export const requireSession = createMiddleware<{ Variables: SessionVariables }>(async (c, next) => {
  const token = getSessionToken(c);
  if (!token) return c.json({ error: 'unauthenticated' }, 401);
  const now = new Date();
  const result = await validateSessionToken(token, now);
  if (!result) {
    deleteSessionCookie(c);
    return c.json({ error: 'unauthenticated' }, 401);
  }
  // Keeps the cookie's Max-Age in step with a sliding refresh.
  setSessionCookie(c, token, result.session.expiresAt, now);
  c.set('session', result.session);
  c.set('user', result.user);
  c.set('sessionToken', token);
  await next();
});
