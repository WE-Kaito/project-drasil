import { boolean, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  /** Discord user id (snowflake). Bans key on this. */
  discordId: text('discord_id').notNull().unique(),
  /** App display name. Set from Discord `global_name` ?? `username` on first login only, then user-editable. */
  displayName: text('display_name').notNull(),
  username: text('username').notNull(),
  /** Discord avatar hash, not a URL. Refreshed on every login; kept for later, not exposed. */
  discordAvatar: text('discord_avatar'),
  /** Selected sprite avatar (`AVATARS` id from shared); `DEFAULT_AVATAR_ID` for new users. */
  avatarId: text('avatar_id').notNull().default('pteromon'),
  banned: boolean('banned').notNull().default(false),
  banReason: text('ban_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    /** sha256 hex of the raw session token; the raw token never touches the DB. */
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
