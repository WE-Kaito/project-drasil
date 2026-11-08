import type { Card, DeckStatistics } from '@drasil/shared';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  /** Discord user id (snowflake). Bans key on this. */
  discordId: text('discord_id').notNull().unique(),
  /** App display name. Set from Discord `global_name` ?? `username` on first login only, then user-editable. */
  displayName: text('display_name').notNull(),
  username: text('username').notNull(),
  /** Discord avatar hash, not a URL. Refreshed on every login; exposed as a URL (ADR-065). */
  discordAvatar: text('discord_avatar'),
  /** Selected sprite avatar (`AVATARS` id from shared); `DEFAULT_AVATAR_ID` for new users. */
  avatarId: text('avatar_id').notNull().default('pteromon'),
  banned: boolean('banned').notNull().default(false),
  banReason: text('ban_reason'),
  /** Online games won in the standard format; counted by GameRoom on a result (ADR-064). */
  winsStandard: integer('wins_standard').notNull().default(0),
  /** Online games won in the starter-deck-pairs format; counted by GameRoom on a result (ADR-064). */
  winsStarter: integer('wins_starter').notNull().default(0),
  /** Online games played (won or lost); counted by GameRoom on a result (ADR-064). */
  gamesPlayed: integer('games_played').notNull().default(0),
  /** The Discord avatar replaces the sprite on the board / end screen; needs the unlock (ADR-065). */
  useDiscordAvatar: boolean('use_discord_avatar').notNull().default(false),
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

/** Card list mirrored from upstream. Rows are upserted, never deleted (old cards stay resolvable). */
export const cards = pgTable('cards', {
  uniqueCardNumber: text('unique_card_number').primaryKey(),
  data: jsonb('data').$type<Card>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One row (`id = 'singleton'`) describing the last successful upstream fetch. */
export const cardSync = pgTable('card_sync', {
  id: text('id').primaryKey().default('singleton'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
  /** sha256 hex of the raw upstream body; an equal hash skips the write. */
  sourceHash: text('source_hash').notNull(),
  /** Number of cards mapped from that body. */
  count: integer('count').notNull(),
});

/** User decks. `main`/`egg` hold one unique card number per copy, in the user's order. */
export const decks = pgTable(
  'decks',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    main: text('main').array().notNull(),
    egg: text('egg').array().notNull(),
    coverCardNumber: text('cover_card_number').notNull(),
    mainSleeveId: text('main_sleeve_id').notNull(),
    eggSleeveId: text('egg_sleeve_id').notNull(),
    /**
     * Deck panel statistics (`DeckStatistics`), computed on every write (ADR-034). Rows written
     * before 0005 hold the `{}` default and are computed on read until their next save.
     */
    statistics: jsonb('statistics')
      .$type<DeckStatistics | Record<string, never>>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('decks_owner_id_idx').on(t.ownerId)],
);

/**
 * Global chat (ADR-071). `parent_id` null = top-level message, else the top-level message it replies
 * to (one level; the room checks it). Deleting a top-level message deletes its replies (cascade),
 * deleting a user deletes their messages. Retention (ADR-071): at most `GLOBAL_CHAT_MAX_MESSAGES`
 * rows and nothing older than `GLOBAL_CHAT_MAX_AGE_MS`, pruned by `GlobalChatRoom`.
 */
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => chatMessages.id, {
      onDelete: 'cascade',
    }),
    body: text('body').notNull(),
    /** Set by the room (ms precision, so the `<createdAt>_<id>` cursor compares exactly). */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Top-level pages (newest first) and the age / count prune.
    index('chat_messages_created_at_idx').on(t.createdAt, t.id),
    // A thread's replies (oldest first) and the reply counts.
    index('chat_messages_parent_id_idx').on(t.parentId, t.createdAt),
    index('chat_messages_user_id_idx').on(t.userId),
  ],
);

export type User = typeof users.$inferSelect;
export type Deck = typeof decks.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
