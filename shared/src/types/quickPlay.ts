/**
 * Quick Play matchmaking protocol (ADR-060). One queue room per format (`filterBy format`): the
 * client joins with its session token, the format and the key of the chosen deck; the server loads
 * the deck itself (own decks from the database, starter decks from `STARTER_DECKS`) and checks it
 * with `quickPlayBlocker`, the same rule the lobby UI uses. Two queued users are paired into a new
 * game room; both receive `QUICK_PLAY_MATCHED` and are dropped from the queue.
 */
import type { DeckFormat } from '../decks/formats';

/** Colyseus room name of the Quick Play queue. */
export const QUICK_PLAY_ROOM = 'quickPlay';

/** Room → client: `QuickPlayQueued`, to everyone in the queue whenever its size changes. */
export const QUICK_PLAY_QUEUED = 'queued';

/** Room → client: `QuickPlayMatched`, right before the queue drops the client. */
export const QUICK_PLAY_MATCHED = 'matched';

/** Close code the queue uses when the same user queued again from another connection. */
export const QUICK_PLAY_REPLACED_CODE = 4409;

/** Quick Play formats (human 2026-11-04). */
export type QuickPlayFormat = 'standard' | 'starter';

export const isQuickPlayFormat = (value: unknown): value is QuickPlayFormat =>
  value === 'standard' || value === 'starter';

/** `joinOrCreate(QUICK_PLAY_ROOM, options)`. */
export interface QuickPlayJoinOptions {
  token: string;
  format: QuickPlayFormat;
  /**
   * `mine:<deck id>` or `starter:<starter id>` (the lobby's deck select value). Standard only:
   * a Starter search carries no deck; the decks are picked in the game room (ADR-066).
   */
  deckKey?: string;
}

export interface QuickPlayQueued {
  /** Users waiting in this format's queue, the receiver included. */
  count: number;
}

export interface QuickPlayMatched {
  /** Room id of the new game room (`/game/:gameId`). */
  gameId: string;
}

/**
 * Why `deck` may not search in `format`, or null when it may (human 2026-11-04): Standard needs a
 * deck whose server-computed `allowedFormats` holds `standard` (ADR-080: complete and keeping the
 * ban / restriction list, the old `deckReadiness` = `ready`). "Starter Deck only" needs no deck at
 * all (ADR-066): both players pick from a matchup in the game room.
 */
export function quickPlayBlocker(
  format: QuickPlayFormat,
  deck: { allowedFormats: readonly DeckFormat[] } | undefined,
): string | null {
  if (format === 'starter') return null;
  return deck?.allowedFormats.includes('standard') ? null : 'Pick a complete, ban-list-legal deck';
}
