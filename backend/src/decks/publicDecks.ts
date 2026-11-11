import { traitKey, type DeckBrowseQuery } from '@drasil/shared';
import { and, desc, eq, notExists, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client';
import { blocks, deckVotes, decks, users, type Deck } from '../db/schema';

/*
 * Database side of public decks (ADR-082): Browse, other users' published decks, publish toggle and
 * votes. The REST routes (`http/decks.ts`) go through here, so their tests can swap in an
 * in-memory store with the same semantics (the shared `matchesBrowseFilter` / `compareBrowseOrder`).
 */

/** A published deck as another user sees it. */
export interface PublicDeckRow {
  deck: Deck;
  ownerName: string;
  votedByMe: boolean;
}

/** Published, and neither the viewer nor the owner blocks the other (ADR-075). */
function visibleTo(viewerId: string): SQL {
  return and(
    // the bare column (not `= true`): matches the partial index predicate `decks_public_browse_idx`
    sql`${decks.isPublic}`,
    notExists(
      db
        .select({ one: sql`1` })
        .from(blocks)
        .where(
          or(
            and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, decks.ownerId)),
            and(eq(blocks.blockerId, decks.ownerId), eq(blocks.blockedId, viewerId)),
          ),
        ),
    ),
  )!;
}

const votedBy = (viewerId: string) =>
  sql<boolean>`exists (select 1 from ${deckVotes} where ${deckVotes.deckId} = ${decks.id} and ${deckVotes.userId} = ${viewerId})`;

/** Colour `c` is in the deck: its stored count > 0 (`{}` statistics from before 0005 count 0). */
const hasColor = (color: string) =>
  sql`coalesce((${decks.statistics} ->> ${color}::text)::integer, 0) > 0`;

/** The Browse filter as SQL conditions (same semantics as the shared `matchesBrowseFilter`). */
function filterConditions({ filter }: DeckBrowseQuery): SQL[] {
  const conditions: SQL[] = [];
  const name = filter.name.trim().toLowerCase();
  // strpos instead of LIKE: no escaping of % / _ in the user's text.
  if (name) conditions.push(sql`strpos(lower(${decks.name}), ${name}) > 0`);
  if (filter.colors.length > 0) {
    const checks = filter.colors.map(hasColor);
    conditions.push(
      filter.colorMode === 'include' ? sql`(${and(...checks)})` : sql`not (${or(...checks)})`,
    );
  }
  const trait = traitKey(filter.trait);
  if (trait) conditions.push(sql`${trait} = any(${decks.traits})`);
  if (filter.format) conditions.push(sql`${filter.format} = any(${decks.allowedFormats})`);
  return conditions;
}

/**
 * One Browse page: the published decks visible to the viewer (their own included) matching the
 * filter, most votes first, then newest created, then id (`decks_public_browse_idx`), plus the
 * number of all matches.
 */
export async function browsePublicDecks(
  viewerId: string,
  query: DeckBrowseQuery,
): Promise<{ rows: PublicDeckRow[]; total: number }> {
  const where = and(visibleTo(viewerId), ...filterConditions(query));
  const [rows, counted] = await Promise.all([
    db
      .select({ deck: decks, ownerName: users.displayName, votedByMe: votedBy(viewerId) })
      .from(decks)
      .innerJoin(users, eq(users.id, decks.ownerId))
      .where(where)
      .orderBy(desc(decks.voteCount), desc(decks.createdAt), desc(decks.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db
      .select({ total: sql<number>`count(*)::integer` })
      .from(decks)
      .where(where),
  ]);
  return { rows, total: counted[0]?.total ?? 0 };
}

/** Another user's deck when it is published and visible to the viewer, else null. */
export async function findPublicDeck(
  viewerId: string,
  deckId: string,
): Promise<PublicDeckRow | null> {
  const [row] = await db
    .select({ deck: decks, ownerName: users.displayName, votedByMe: votedBy(viewerId) })
    .from(decks)
    .innerJoin(users, eq(users.id, decks.ownerId))
    .where(and(eq(decks.id, deckId), visibleTo(viewerId)))
    .limit(1);
  return row ?? null;
}

/** Publishes / unpublishes an own deck (`updatedAt` stays: the lists did not change). */
export async function setDeckPublic(
  ownerId: string,
  deckId: string,
  isPublic: boolean,
): Promise<Deck | null> {
  const [row] = await db
    .update(decks)
    .set({ isPublic })
    .where(and(eq(decks.id, deckId), eq(decks.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

export type VoteOutcome =
  | { status: 'ok'; votes: number; votedByMe: boolean }
  | { status: 'not_found' }
  | { status: 'own_deck' };

/**
 * Sets the viewer's upvote on a published, visible deck (idempotent both ways). One transaction:
 * the vote row and `decks.vote_count` change together, so the count always equals the rows.
 */
export async function setDeckVote(
  viewerId: string,
  deckId: string,
  up: boolean,
): Promise<VoteOutcome> {
  return db.transaction(async (tx) => {
    const [deck] = await tx
      .select({ ownerId: decks.ownerId, voteCount: decks.voteCount })
      .from(decks)
      .where(and(eq(decks.id, deckId), visibleTo(viewerId)))
      .limit(1);
    if (!deck) return { status: 'not_found' };
    if (deck.ownerId === viewerId) return { status: 'own_deck' };
    const changed = up
      ? await tx
          .insert(deckVotes)
          .values({ deckId, userId: viewerId })
          .onConflictDoNothing()
          .returning({ deckId: deckVotes.deckId })
      : await tx
          .delete(deckVotes)
          .where(and(eq(deckVotes.deckId, deckId), eq(deckVotes.userId, viewerId)))
          .returning({ deckId: deckVotes.deckId });
    if (changed.length === 0) return { status: 'ok', votes: deck.voteCount, votedByMe: up };
    const [updated] = await tx
      .update(decks)
      .set({ voteCount: sql`${decks.voteCount} + ${up ? 1 : -1}` })
      .where(eq(decks.id, deckId))
      .returning({ voteCount: decks.voteCount });
    return { status: 'ok', votes: updated?.voteCount ?? deck.voteCount, votedByMe: up };
  });
}
