import type {
  AnyReportContext,
  Card,
  CustomCardArt,
  DeckFormat,
  DeckStatistics,
} from '@drasil/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    /** Discord user id (snowflake). Bans key on this. */
    discordId: text('discord_id').notNull().unique(),
    /**
     * App display name. Set from Discord `global_name` ?? `username` on first login only (a taken
     * name gets the lowest free number appended), then user-editable. Unique case-insensitively
     * (`users_display_name_lower_idx`, migration 0010, ADR-075).
     */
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
  },
  (t) => [uniqueIndex('users_display_name_lower_idx').on(sql`lower(${t.displayName})`)],
);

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
    /**
     * Display order among the owner's decks (ADR-074): ascending, ties by `created_at`, `id`. A new
     * deck gets the owner's max + 1 (last); deletes leave gaps; `PUT /api/decks/order` rewrites
     * 0..n-1. Migration 0009 backfilled the old creation order.
     */
    position: integer('position').notNull().default(0),
    /**
     * Formats the deck may play (`allowedFormats`, ADR-080), computed on every write and refreshed
     * for every deck after each card set load (`refreshDeckFormats`: backfill of the rows from
     * before 0012, ban list or rarity changes). Null only until that first refresh; reads then
     * compute it.
     */
    allowedFormats: text('allowed_formats').array().$type<DeckFormat[]>(),
    /** Published: findable in Browse by every user (ADR-082). Only the owner toggles it. */
    isPublic: boolean('is_public').notNull().default(false),
    /**
     * The deck's trait keys (`deckTraits`: trimmed, upper-cased, sorted, unique) for the Browse
     * trait filter (ADR-082), computed on every write and refreshed with the formats after each
     * card set load (`refreshDeckFormats`, also the backfill of the rows from before 0013). Null
     * only until that first refresh; such a row matches no trait.
     */
    traits: text('traits').array(),
    /**
     * Number of `deck_votes` rows, kept in step by `PUT /api/decks/:id/vote` in the same
     * transaction (ADR-082): Browse sorts by it without an aggregate.
     */
    voteCount: integer('vote_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('decks_owner_id_idx').on(t.ownerId),
    // Browse order over the published decks (ADR-082): votes, then newest, then id.
    index('decks_public_browse_idx')
      .on(
        t.voteCount.desc().nullsFirst(),
        t.createdAt.desc().nullsFirst(),
        t.id.desc().nullsFirst(),
      )
      .where(sql`${t.isPublic}`),
  ],
);

/**
 * Upvotes on published decks (ADR-082): one row per deck and voter. `decks.vote_count` mirrors the
 * row count. Rows stay when a deck is unpublished (publishing again restores its votes).
 */
export const deckVotes = pgTable(
  'deck_votes',
  {
    deckId: text('deck_id')
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.deckId, t.userId] }),
    index('deck_votes_user_id_idx').on(t.userId),
  ],
);

/**
 * Global chat (ADR-071). `parent_id` null = top-level message, else the top-level message it replies
 * to (one level; the room checks it). Deleting a top-level message deletes its replies (cascade),
 * deleting a user deletes their messages. Retention (ADR-071): at most `GLOBAL_CHAT_MAX_MESSAGES`
 * rows, kept permanently (no age limit since 2026-11-15), pruned by `GlobalChatRoom`.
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

/**
 * Friend requests and friendships (ADR-075): one row per pair whatever the direction
 * (`friendships_pair_idx` on least / greatest id), `requester_id` sent it; `pending` until the
 * addressee accepts. Declining, cancelling and unfriending delete the row.
 */
export const friendships = pgTable(
  'friendships',
  {
    requesterId: text('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addresseeId: text('addressee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').$type<'pending' | 'accepted'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.requesterId, t.addresseeId] }),
    uniqueIndex('friendships_pair_idx').on(
      sql`least(${t.requesterId}, ${t.addresseeId})`,
      sql`greatest(${t.requesterId}, ${t.addresseeId})`,
    ),
    index('friendships_addressee_id_idx').on(t.addresseeId),
    check('friendships_status_check', sql`${t.status} in ('pending', 'accepted')`),
    check('friendships_not_self_check', sql`${t.requesterId} <> ${t.addresseeId}`),
  ],
);

/** `blocker_id` blocks `blocked_id` (ADR-075). Blocking deletes the pair's friendship row. */
export const blocks = pgTable(
  'blocks',
  {
    blockerId: text('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: text('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index('blocks_blocked_id_idx').on(t.blockedId),
    check('blocks_not_self_check', sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

/**
 * Private chat queue (ADR-079): a message for a friend who was offline when it was sent waits here
 * until their next presence join, then the presence room delivers it and deletes the row. Rows
 * older than `DM_MAX_AGE_MS` are pruned. Never a history: delivered messages live only in the
 * clients' localStorage.
 */
export const directMessagesPending = pgTable(
  'direct_messages_pending',
  {
    id: text('id').primaryKey(),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    /** Set by the room (ms precision; the clients sort and dedupe by it). */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Delivery on the recipient's join.
    index('direct_messages_pending_to_idx').on(t.toUserId, t.createdAt),
    // The per-pair queue cap and the sender's still-queued ids.
    index('direct_messages_pending_from_to_idx').on(t.fromUserId, t.toUserId),
    // The age prune.
    index('direct_messages_pending_created_at_idx').on(t.createdAt),
  ],
);

/**
 * User reports (ADR-083): one row per report; the same reporter may report the same user again
 * (the admin stats count all active reports and the distinct reporters; an in-memory rate limit in
 * `POST /api/reports` keeps it in bounds). A report counts for 90 days (`REPORT_EXPIRY_MS`); older
 * rows stay and count for nothing. `reason` is one of the shared `REPORT_REASONS`; `context` /
 * `ref` say where it happened (a chat message id, a game id, or game id / message id of a
 * spectator-chat message). System reports (ADR-090, migration 0016): `reporter_id` null = SYSTEM
 * (the custom card art check files "NSFW content" with context `customCardArt`, ref = the image URL;
 * the not-self check passes for null as SQL CHECKs do).
 */
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterId: text('reporter_id').references(() => users.id, { onDelete: 'cascade' }),
    reportedId: text('reported_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    reason: text('reason').notNull(),
    context: text('context').$type<AnyReportContext>(),
    ref: text('ref'),
  },
  (t) => [
    // The reported user's active reports (stats, /api/me, the admin list) by age.
    index('reports_reported_id_created_at_idx').on(t.reportedId, t.createdAt),
    index('reports_reporter_id_idx').on(t.reporterId),
    check('reports_not_self_check', sql`${t.reporterId} <> ${t.reportedId}`),
    check(
      'reports_reason_check',
      sql`${t.reason} in ('Verbal Abuse', 'Spam', 'Inappropriate Name', 'Slow Play', 'Cheating', 'NSFW content')`,
    ),
    // 'spectatorChat' since ADR-084 (migration 0015), 'customCardArt' since ADR-090 (0016).
    check(
      'reports_context_check',
      sql`${t.context} is null or ${t.context} in ('chat', 'game', 'spectatorChat', 'customCardArt')`,
    ),
  ],
);

/** Postgres `bytea` as a Node `Buffer` (the pg driver's mapping). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/**
 * Saved custom cards (ADR-091, migration 0017). `id` is the serial behind the card number
 * (`CUSTOM-` + `id`, zero-padded to 3 digits). `card` is the server-checked `Card`
 * (`parseCustomCard`; its number / image fields are filled from `id` / `updated_at` on read),
 * `art` the creator's art position, `art_url` the checked art URL. `image` is the rendered card,
 * re-encoded by the server (WebP). Only `approved` cards are usable by anyone (deckbuilder,
 * games); every owner edit resets the approval. Deleting the owner deletes their cards.
 */
export const customCards = pgTable(
  'custom_cards',
  {
    id: serial('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    card: jsonb('card').$type<Card>().notNull(),
    art: jsonb('art').$type<CustomCardArt>().notNull(),
    artUrl: text('art_url'),
    image: bytea('image').notNull(),
    imageMime: text('image_mime').notNull(),
    approved: boolean('approved').notNull().default(false),
    approvedBy: text('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('custom_cards_owner_id_idx').on(t.ownerId),
    // The approved list (card index) and the admin list (pending first).
    index('custom_cards_approved_idx').on(t.approved, t.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Deck = typeof decks.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type ReportRow = typeof reports.$inferSelect;
export type CustomCardRow = typeof customCards.$inferSelect;
