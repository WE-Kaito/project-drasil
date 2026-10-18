import type { Card } from '@drasil/shared';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { cards, cardSync } from '../db/schema';

export interface CardSyncState {
  fetchedAt: Date;
  sourceHash: string;
  count: number;
}

/** Persistence used by the card sync; an interface so tests run without a database. */
export interface CardDb {
  loadCards(): Promise<Card[]>;
  getSyncState(): Promise<CardSyncState | null>;
  /** Upserts every card and writes the sync state, all in one transaction. */
  saveCards(cards: readonly Card[], state: CardSyncState): Promise<void>;
  /** Marks an unchanged upstream body as fetched. */
  touchFetchedAt(fetchedAt: Date): Promise<void>;
}

const SINGLETON = 'singleton';
const BATCH = 500;

export const cardDb: CardDb = {
  async loadCards() {
    const rows = await db.select({ data: cards.data }).from(cards);
    return rows.map((row) => row.data);
  },

  async getSyncState() {
    const [row] = await db.select().from(cardSync).where(eq(cardSync.id, SINGLETON));
    return row ? { fetchedAt: row.fetchedAt, sourceHash: row.sourceHash, count: row.count } : null;
  },

  async saveCards(list, state) {
    await db.transaction(async (tx) => {
      for (let i = 0; i < list.length; i += BATCH) {
        const rows = list.slice(i, i + BATCH).map((card) => ({
          uniqueCardNumber: card.uniqueCardNumber,
          data: card,
          updatedAt: state.fetchedAt,
        }));
        await tx
          .insert(cards)
          .values(rows)
          .onConflictDoUpdate({
            target: cards.uniqueCardNumber,
            set: { data: sql`excluded.data`, updatedAt: sql`excluded.updated_at` },
          });
      }
      await tx
        .insert(cardSync)
        .values({ id: SINGLETON, ...state })
        .onConflictDoUpdate({ target: cardSync.id, set: state });
    });
  },

  async touchFetchedAt(fetchedAt) {
    await db.update(cardSync).set({ fetchedAt }).where(eq(cardSync.id, SINGLETON));
  },
};
