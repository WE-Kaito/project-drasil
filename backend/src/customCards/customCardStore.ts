import {
  MAX_CUSTOM_CARDS,
  type AdminCustomCardFilter,
  type Card,
  type CustomCardArt,
} from '@drasil/shared';
import { aliasedTable, and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { customCards, users } from '../db/schema';

/*
 * Database access of the custom cards (ADR-091). Every list leaves the `image` column out; only
 * `findImage` reads it. The routes go through this module only (tests replace it with a fake).
 */

/** A row without the image bytes. */
export interface CustomCardMeta {
  id: number;
  ownerId: string;
  card: Card;
  art: CustomCardArt;
  artUrl: string | null;
  approved: boolean;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminCustomCardRow extends CustomCardMeta {
  ownerName: string;
  ownerDiscordId: string;
  approvedByName: string | null;
}

export interface CustomCardWrite {
  card: Card;
  art: CustomCardArt;
  artUrl: string | null;
  image: Buffer;
  imageMime: string;
}

const meta = {
  id: customCards.id,
  ownerId: customCards.ownerId,
  card: customCards.card,
  art: customCards.art,
  artUrl: customCards.artUrl,
  approved: customCards.approved,
  approvedAt: customCards.approvedAt,
  createdAt: customCards.createdAt,
  updatedAt: customCards.updatedAt,
};

/** Number of cards `ownerId` owns. */
export async function countOwned(ownerId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(customCards)
    .where(eq(customCards.ownerId, ownerId));
  return row?.n ?? 0;
}

/**
 * Inserts a new (unapproved) card, unless the owner already has `MAX_CUSTOM_CARDS`: one
 * transaction that locks the owner's user row, so two parallel saves cannot both pass the count.
 * Returns null at the limit.
 */
export async function createCustomCard(
  ownerId: string,
  write: CustomCardWrite,
  now: Date,
): Promise<CustomCardMeta | null> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, ownerId)).for('update');
    const [owned] = await tx
      .select({ n: count() })
      .from(customCards)
      .where(eq(customCards.ownerId, ownerId));
    if ((owned?.n ?? 0) >= MAX_CUSTOM_CARDS) return null;
    const [row] = await tx
      .insert(customCards)
      .values({ ownerId, ...write, approved: false, createdAt: now, updatedAt: now })
      .returning(meta);
    if (!row) throw new Error('custom card insert returned no row');
    return row;
  });
}

/** Replaces an own card and resets its approval (ADR-091). Null: not the owner's / unknown. */
export async function updateOwnCustomCard(
  ownerId: string,
  id: number,
  write: CustomCardWrite,
  now: Date,
): Promise<CustomCardMeta | null> {
  const [row] = await db
    .update(customCards)
    .set({ ...write, approved: false, approvedBy: null, approvedAt: null, updatedAt: now })
    .where(and(eq(customCards.id, id), eq(customCards.ownerId, ownerId)))
    .returning(meta);
  return row ?? null;
}

/** Deletes an own card. False: not the owner's / unknown. */
export async function deleteOwnCustomCard(ownerId: string, id: number): Promise<boolean> {
  const rows = await db
    .delete(customCards)
    .where(and(eq(customCards.id, id), eq(customCards.ownerId, ownerId)))
    .returning({ id: customCards.id });
  return rows.length > 0;
}

/** The owner's cards, newest first. */
export function listOwnCustomCards(ownerId: string): Promise<CustomCardMeta[]> {
  return db
    .select(meta)
    .from(customCards)
    .where(eq(customCards.ownerId, ownerId))
    .orderBy(desc(customCards.createdAt), desc(customCards.id));
}

/** Every approved card (the card index of every user), oldest first. */
export function listApprovedCustomCards(): Promise<CustomCardMeta[]> {
  return db
    .select(meta)
    .from(customCards)
    .where(eq(customCards.approved, true))
    .orderBy(asc(customCards.id));
}

/** The image of a card with what the route needs to decide who may see it. */
export async function findCustomCardImage(id: number): Promise<{
  image: Buffer;
  imageMime: string;
  ownerId: string;
  approved: boolean;
  updatedAt: Date;
} | null> {
  const [row] = await db
    .select({
      image: customCards.image,
      imageMime: customCards.imageMime,
      ownerId: customCards.ownerId,
      approved: customCards.approved,
      updatedAt: customCards.updatedAt,
    })
    .from(customCards)
    .where(eq(customCards.id, id))
    .limit(1);
  return row ?? null;
}

const approver = aliasedTable(users, 'approver');

/**
 * The admin's Uploads list: pending first (oldest first: waiting longest), then approved (newest
 * approval first); `filter` narrows to one status.
 */
export function listAdminCustomCards(
  filter: AdminCustomCardFilter,
  offset: number,
  limit: number,
): Promise<AdminCustomCardRow[]> {
  const where =
    filter === 'pending'
      ? eq(customCards.approved, false)
      : filter === 'approved'
        ? eq(customCards.approved, true)
        : undefined;
  return db
    .select({
      ...meta,
      ownerName: users.displayName,
      ownerDiscordId: users.discordId,
      approvedByName: approver.displayName,
    })
    .from(customCards)
    .innerJoin(users, eq(users.id, customCards.ownerId))
    .leftJoin(approver, eq(approver.id, customCards.approvedBy))
    .where(where)
    .orderBy(
      asc(customCards.approved),
      sql`case when ${customCards.approved} then null else ${customCards.createdAt} end asc nulls last`,
      desc(customCards.approvedAt),
      desc(customCards.id),
    )
    .offset(offset)
    .limit(limit);
}

/** Approves (by `adminId`) or revokes a card. Null: unknown id. */
export async function setCustomCardApproved(
  id: number,
  approved: boolean,
  adminId: string,
  now: Date,
): Promise<CustomCardMeta | null> {
  const [row] = await db
    .update(customCards)
    .set(
      approved
        ? { approved: true, approvedBy: adminId, approvedAt: now }
        : { approved: false, approvedBy: null, approvedAt: null },
    )
    .where(eq(customCards.id, id))
    .returning(meta);
  return row ?? null;
}

/** Deletes any card (admin). False: unknown id. */
export async function deleteCustomCard(id: number): Promise<boolean> {
  const rows = await db
    .delete(customCards)
    .where(eq(customCards.id, id))
    .returning({ id: customCards.id });
  return rows.length > 0;
}
