import {
  discordAvatarUrl,
  isAvatarId,
  normalizeDisplayName,
  type BannedResponse,
  type MeUser,
  type UpdateMeConflict,
  type UpdateMeError,
} from '@drasil/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { isAdminDiscordId } from '../auth/admin';
import { discordAvatarUnlocked, usesDiscordAvatar } from '../auth/discordAvatar';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { db } from '../db/client';
import { DISPLAY_NAME_INDEX, isUniqueViolation } from '../db/errors';
import { users, type User } from '../db/schema';
import { notifyDisplayNameChanged } from '../rooms/presenceNotify';
import { countActiveReports } from '../reports/reportStore';

/** Clock of the active-report count (tests move it). */
export const meClock = { now: () => Date.now() };

const toMeUser = (user: User, activeReports: number): MeUser => ({
  id: user.id,
  discordId: user.discordId,
  displayName: user.displayName,
  avatarId: user.avatarId,
  winsStandard: user.winsStandard,
  winsStarter: user.winsStarter,
  winsTotal: user.winsStandard + user.winsStarter,
  gamesPlayed: user.gamesPlayed,
  // As it takes effect: a stored `true` whose unlock went away (admin removed) reads false.
  useDiscordAvatar: usesDiscordAvatar(user),
  discordAvatarUnlocked: discordAvatarUnlocked(user),
  discordAvatarUrl: discordAvatarUrl(user.discordId, user.discordAvatar),
  // ADR-083: the admin area and the reported-user warning.
  isAdmin: isAdminDiscordId(user.discordId),
  activeReports,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const meRoutes = new Hono<{ Variables: SessionVariables }>();

meRoutes.use(requireSession);

meRoutes.get('/', async (c) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  return c.json<MeUser>(toMeUser(user, await countActiveReports(user.id, meClock.now())));
});

meRoutes.patch('/', async (c) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body)) return c.json<UpdateMeError>({ error: 'nothing_to_update' }, 400);

  const update: { displayName?: string; avatarId?: string; useDiscordAvatar?: boolean } = {};
  if (body.displayName !== undefined) {
    const name =
      typeof body.displayName === 'string' ? normalizeDisplayName(body.displayName) : null;
    if (name === null) return c.json<UpdateMeError>({ error: 'invalid_display_name' }, 400);
    update.displayName = name;
  }
  if (body.avatarId !== undefined) {
    const id = body.avatarId;
    if (typeof id !== 'string' || !isAvatarId(id)) {
      return c.json<UpdateMeError>({ error: 'invalid_avatar' }, 400);
    }
    update.avatarId = id;
  }
  if (body.useDiscordAvatar !== undefined) {
    const use = body.useDiscordAvatar;
    if (typeof use !== 'boolean') {
      return c.json<UpdateMeError>({ error: 'invalid_discord_avatar' }, 400);
    }
    // Switching on needs the unlock (ADR-065); switching off is always allowed.
    if (use && !discordAvatarUnlocked(user)) {
      return c.json<UpdateMeError>({ error: 'discord_avatar_locked' }, 400);
    }
    update.useDiscordAvatar = use;
  }
  if (Object.keys(update).length === 0) {
    return c.json<UpdateMeError>({ error: 'nothing_to_update' }, 400);
  }

  let row: User | undefined;
  try {
    [row] = await db.update(users).set(update).where(eq(users.id, user.id)).returning();
  } catch (error) {
    // Display names are unique case-insensitively (ADR-075); the index decides, race-free.
    if (isUniqueViolation(error, DISPLAY_NAME_INDEX)) {
      return c.json<UpdateMeConflict>({ error: 'name_taken' }, 409);
    }
    throw error;
  }
  if (!row) return c.json({ error: 'unauthenticated' }, 401);
  if (update.displayName !== undefined && update.displayName !== user.displayName) {
    await notifyDisplayNameChanged(row.id, row.displayName);
  }
  return c.json<MeUser>(toMeUser(row, await countActiveReports(row.id, meClock.now())));
});
