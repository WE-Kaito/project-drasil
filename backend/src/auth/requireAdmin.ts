import type { AdminError, BannedResponse } from '@drasil/shared';
import { createMiddleware } from 'hono/factory';
import { isAdminDiscordId } from './admin';
import type { SessionVariables } from './middleware';

/**
 * Admin-only routes (ADR-083), after `requireSession`: a banned user gets the usual banned 403,
 * anyone not in `ADMIN_DISCORD_IDS` a `forbidden` 403.
 */
export const requireAdmin = createMiddleware<{ Variables: SessionVariables }>(async (c, next) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  if (!isAdminDiscordId(user.discordId)) return c.json<AdminError>({ error: 'forbidden' }, 403);
  await next();
});
