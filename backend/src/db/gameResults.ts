import type { PlayMode } from '@drasil/shared';
import { eq, inArray, sql } from 'drizzle-orm';
import { db } from './client';
import { users } from './schema';

export interface GameResultRecord {
  winnerUserId: string;
  loserUserId: string;
  /**
   * The room's play mode: the winner's win counts in `winsStandard` (every deck format) or
   * `winsStarter`.
   */
  format: PlayMode;
}

/**
 * Counts one finished online game (ADR-064): the winner + 1 in the format's win column, both
 * seats' users + 1 `gamesPlayed`, in one transaction with atomic increments. Called by GameRoom
 * on the result transition (null → set); the room never awaits it.
 */
export async function recordResult({
  winnerUserId,
  loserUserId,
  format,
}: GameResultRecord): Promise<void> {
  const wins = format === 'starter' ? users.winsStarter : users.winsStandard;
  const key = format === 'starter' ? 'winsStarter' : 'winsStandard';
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ [key]: sql`${wins} + 1` })
      .where(eq(users.id, winnerUserId));
    await tx
      .update(users)
      .set({ gamesPlayed: sql`${users.gamesPlayed} + 1` })
      .where(inArray(users.id, [winnerUserId, loserUserId]));
  });
}
