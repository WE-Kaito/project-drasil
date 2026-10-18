import { createHash } from 'node:crypto';
import type { Card } from '@drasil/shared';

/** Immutable snapshot served by `GET /api/cards`; replaced as a whole, never mutated. */
interface Snapshot {
  cards: readonly Card[];
  byNumber: ReadonlyMap<string, Card>;
  /** The response body, serialized once per swap. */
  json: string;
  /** sha256 (hex, 32 chars) of `json`; strong ETag value without quotes. */
  etag: string;
}

let snapshot: Snapshot | null = null;

/**
 * Replaces the card set. Sorted by unique card number (code-unit order) so the payload and ETag
 * are identical however the set was assembled (DB load or upstream sync).
 */
export function setCards(cards: Iterable<Card>): void {
  const byNumber = new Map<string, Card>();
  for (const card of cards) byNumber.set(card.uniqueCardNumber, card);
  const sorted = [...byNumber.values()].sort((a, b) =>
    a.uniqueCardNumber < b.uniqueCardNumber ? -1 : a.uniqueCardNumber > b.uniqueCardNumber ? 1 : 0,
  );
  const json = JSON.stringify(sorted);
  const etag = createHash('sha256').update(json).digest('hex').slice(0, 32);
  snapshot = { cards: Object.freeze(sorted), byNumber, json, etag };
}

/** Every card, or null before the first load. */
export const getCards = (): readonly Card[] | null => snapshot?.cards ?? null;

export const getCardsByNumber = (): ReadonlyMap<string, Card> | null => snapshot?.byNumber ?? null;

/** Serialized card array, or null before the first load. */
export const getCardsJson = (): string | null => snapshot?.json ?? null;

export const getEtag = (): string | null => snapshot?.etag ?? null;

/** Test helper: back to "never loaded". */
export function resetCardStore(): void {
  snapshot = null;
}
