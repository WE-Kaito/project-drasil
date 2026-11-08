import { DEFAULT_AVATAR_ID, nextFreeDisplayName } from '@drasil/shared';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { DISPLAY_NAME_INDEX, isUniqueViolation } from '../db/errors';
import { users } from '../db/schema';

/** The Discord fields `upsertUser` needs. */
export interface DiscordProfile {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}

/** Database side of `upsertUser`; tests pass a fake. */
export interface UserLoginStore {
  /** Refreshes the Discord fields of the user with this Discord id; its id, or null when none. */
  refresh(discordId: string, fields: DiscordFields): Promise<string | null>;
  /** Display names equal to `base` or `base` + digits, case-insensitively. */
  namesLike(base: string): Promise<string[]>;
  /**
   * Inserts a new user (on a concurrent insert of the same Discord id: refreshes that row
   * instead); returns the id. Throws the driver's unique violation when the name is taken.
   */
  insert(values: NewUserValues): Promise<string>;
}

interface DiscordFields {
  username: string;
  discordAvatar: string | null;
  lastLoginAt: Date;
}

interface NewUserValues extends DiscordFields {
  id: string;
  discordId: string;
  displayName: string;
  avatarId: string;
  createdAt: Date;
}

/** Inserts racing for the same free name: after this many name conflicts the login fails. */
export const NAME_RETRIES = 5;

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export const dbUserLoginStore: UserLoginStore = {
  async refresh(discordId, fields) {
    const [row] = await db
      .update(users)
      .set(fields)
      .where(eq(users.discordId, discordId))
      .returning({ id: users.id });
    return row?.id ?? null;
  },
  async namesLike(base) {
    // Prefix match on the index-friendly lower(); the digits-only suffix is checked in JS.
    const rows = await db
      .select({ name: users.displayName })
      .from(users)
      .where(sql`lower(${users.displayName}) like ${`${escapeLike(base.toLowerCase())}%`}`);
    const pattern = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\d*$`, 'i');
    return rows.map((r) => r.name).filter((name) => pattern.test(name));
  },
  async insert(values) {
    const { username, discordAvatar, lastLoginAt } = values;
    const [row] = await db
      .insert(users)
      .values(values)
      .onConflictDoUpdate({
        target: users.discordId,
        set: { username, discordAvatar, lastLoginAt },
      })
      .returning({ id: users.id });
    return row!.id;
  },
};

/**
 * Login: refreshes the Discord fields of a known user (the display name belongs to the user
 * after the first login, PATCH /api/me). A new user gets Discord's `global_name` ?? `username`,
 * with the lowest free counting number appended when another user has that name
 * (case-insensitive, human 2026-11-08). Race-safe: the unique index decides; a conflicting insert
 * computes the next free name and tries again. Returns the user id.
 */
export async function upsertUser(
  profile: DiscordProfile,
  now: Date,
  store: UserLoginStore = dbUserLoginStore,
  newId: () => string = () => crypto.randomUUID(),
): Promise<string> {
  const fields: DiscordFields = {
    username: profile.username,
    discordAvatar: profile.avatar,
    lastLoginAt: now,
  };
  const known = await store.refresh(profile.id, fields);
  if (known) return known;
  const base = profile.global_name ?? profile.username;
  for (let attempt = 0; ; attempt++) {
    const displayName = nextFreeDisplayName(base, await store.namesLike(base));
    try {
      return await store.insert({
        id: newId(),
        discordId: profile.id,
        displayName,
        avatarId: DEFAULT_AVATAR_ID,
        createdAt: now,
        ...fields,
      });
    } catch (error) {
      if (!isUniqueViolation(error, DISPLAY_NAME_INDEX) || attempt + 1 >= NAME_RETRIES) throw error;
    }
  }
}
