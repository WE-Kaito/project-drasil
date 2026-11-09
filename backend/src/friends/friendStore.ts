import type { FriendRelation, FriendUser, FriendsList } from '@drasil/shared';
import { and, eq, or, sql } from 'drizzle-orm';
import { seatDiscordAvatarUrl } from '../auth/discordAvatar';
import { db } from '../db/client';
import { blocks, friendships, users } from '../db/schema';

/*
 * Database side of friends and blocks (ADR-075). The REST routes and the Quick Play queue go
 * through these functions only, so their tests mock this module (no DB in tests). Decisions
 * (who may do what) live in the shared helpers, not here.
 */

/** A user as the routes need them: the panel fields plus the ban flag. */
export interface FriendTarget extends FriendUser {
  banned: boolean;
}

const userColumns = {
  id: users.id,
  displayName: users.displayName,
  avatarId: users.avatarId,
  banned: users.banned,
  discordId: users.discordId,
  discordAvatar: users.discordAvatar,
  winsStandard: users.winsStandard,
  winsStarter: users.winsStarter,
  useDiscordAvatar: users.useDiscordAvatar,
};

type UserRow = {
  id: string;
  displayName: string;
  avatarId: string;
  banned: boolean;
  discordId: string;
  discordAvatar: string | null;
  winsStandard: number;
  winsStarter: number;
  useDiscordAvatar: boolean;
};

const toTarget = (row: UserRow): FriendTarget => ({
  id: row.id,
  displayName: row.displayName,
  avatarId: row.avatarId,
  discordAvatarUrl: seatDiscordAvatarUrl(row),
  banned: row.banned,
});

export const toFriendUser = ({ banned: _banned, ...user }: FriendTarget): FriendUser => user;

/** The pair's friendship row, whatever the direction. */
const pair = (a: string, b: string) =>
  or(
    and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
    and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
  );

/** Exact display name, case-insensitive (unique, so at most one). */
export async function findUserByName(name: string): Promise<FriendTarget | null> {
  const [row] = await db
    .select(userColumns)
    .from(users)
    .where(sql`lower(${users.displayName}) = lower(${name})`)
    .limit(1);
  return row ? toTarget(row) : null;
}

export async function findUserById(id: string): Promise<FriendTarget | null> {
  const [row] = await db.select(userColumns).from(users).where(eq(users.id, id)).limit(1);
  return row ? toTarget(row) : null;
}

export async function loadRelation(meId: string, otherId: string): Promise<FriendRelation> {
  const [friendship] = await db
    .select({ requesterId: friendships.requesterId, status: friendships.status })
    .from(friendships)
    .where(pair(meId, otherId))
    .limit(1);
  const blockRows = await db
    .select({ blockerId: blocks.blockerId })
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blockerId, meId), eq(blocks.blockedId, otherId)),
        and(eq(blocks.blockerId, otherId), eq(blocks.blockedId, meId)),
      ),
    );
  return {
    friendship: friendship ?? null,
    iBlocked: blockRows.some((r) => r.blockerId === meId),
    blockedMe: blockRows.some((r) => r.blockerId === otherId),
  };
}

/** Accepted friendships of `userId`. */
export async function countFriends(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, 'accepted'),
        or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
      ),
    );
  return row?.n ?? 0;
}

/** Inserts a pending request; false when the pair already has a row (a concurrent request). */
export async function createRequest(
  requesterId: string,
  addresseeId: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .insert(friendships)
    .values({ requesterId, addresseeId, status: 'pending', createdAt: now })
    .onConflictDoNothing()
    .returning({ requesterId: friendships.requesterId });
  return rows.length > 0;
}

/** Turns the pending request requester → addressee into a friendship; false when there is none. */
export async function acceptRequest(requesterId: string, addresseeId: string): Promise<boolean> {
  const rows = await db
    .update(friendships)
    .set({ status: 'accepted' })
    .where(
      and(
        eq(friendships.requesterId, requesterId),
        eq(friendships.addresseeId, addresseeId),
        eq(friendships.status, 'pending'),
      ),
    )
    .returning({ requesterId: friendships.requesterId });
  return rows.length > 0;
}

/** Deletes the pending request requester → addressee (decline / cancel); false when none. */
export async function deleteRequest(requesterId: string, addresseeId: string): Promise<boolean> {
  const rows = await db
    .delete(friendships)
    .where(
      and(
        eq(friendships.requesterId, requesterId),
        eq(friendships.addresseeId, addresseeId),
        eq(friendships.status, 'pending'),
      ),
    )
    .returning({ requesterId: friendships.requesterId });
  return rows.length > 0;
}

/** Ends the friendship of the pair (unfriend); false when they are not friends. */
export async function deleteFriendship(a: string, b: string): Promise<boolean> {
  const rows = await db
    .delete(friendships)
    .where(and(pair(a, b), eq(friendships.status, 'accepted')))
    .returning({ requesterId: friendships.requesterId });
  return rows.length > 0;
}

/**
 * `blockerId` blocks `blockedId` (idempotent); any friendship or request of the pair goes in the
 * same transaction. Returns whether such a row existed.
 */
export async function blockUser(blockerId: string, blockedId: string, now: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(friendships)
      .where(pair(blockerId, blockedId))
      .returning({ requesterId: friendships.requesterId });
    await tx.insert(blocks).values({ blockerId, blockedId, createdAt: now }).onConflictDoNothing();
    return removed.length > 0;
  });
}

/** Lifts the block; false when there was none. */
export async function unblockUser(blockerId: string, blockedId: string): Promise<boolean> {
  const rows = await db
    .delete(blocks)
    .where(and(eq(blocks.blockerId, blockerId), eq(blocks.blockedId, blockedId)))
    .returning({ blockerId: blocks.blockerId });
  return rows.length > 0;
}

const byName = (a: FriendUser, b: FriendUser) =>
  a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }) ||
  a.id.localeCompare(b.id);

/** Friends, incoming / outgoing requests and the users `userId` blocks, each sorted by name. */
export async function listFriends(userId: string): Promise<FriendsList> {
  const other = sql<string>`case when ${friendships.requesterId} = ${userId} then ${friendships.addresseeId} else ${friendships.requesterId} end`;
  const rows = await db
    .select({ ...userColumns, requesterId: friendships.requesterId, status: friendships.status })
    .from(friendships)
    .innerJoin(users, eq(users.id, other))
    .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)));
  const blockedRows = await db
    .select(userColumns)
    .from(blocks)
    .innerJoin(users, eq(users.id, blocks.blockedId))
    .where(eq(blocks.blockerId, userId));
  const list: FriendsList = { friends: [], incoming: [], outgoing: [], blocked: [] };
  for (const row of rows) {
    const user = toFriendUser(toTarget(row));
    if (row.status === 'accepted') list.friends.push(user);
    else if (row.requesterId === userId) list.outgoing.push(user);
    else list.incoming.push(user);
  }
  list.blocked = blockedRows.map((row) => toFriendUser(toTarget(row)));
  list.friends.sort(byName);
  list.incoming.sort(byName);
  list.outgoing.sort(byName);
  list.blocked.sort(byName);
  return list;
}

/** Users `userId` blocks or is blocked by (Quick Play never pairs them, ADR-075). */
export async function blockedEither(userId: string): Promise<string[]> {
  const rows = await db
    .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
    .from(blocks)
    .where(or(eq(blocks.blockerId, userId), eq(blocks.blockedId, userId)));
  return rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId));
}

/** The users `userId` has an accepted friendship with (the Spectate password rule, ADR-081). */
export async function friendIdsOf(userId: string): Promise<string[]> {
  const rows = await db
    .select({ requesterId: friendships.requesterId, addresseeId: friendships.addresseeId })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, 'accepted'),
        or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
      ),
    );
  return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
}
