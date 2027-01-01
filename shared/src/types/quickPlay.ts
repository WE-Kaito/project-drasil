/**
 * Quick Play matchmaking protocol (ADR-060). One queue room per format (`filterBy format`): the
 * client joins with its session token, the format and the key of the chosen deck; the server loads
 * the deck itself (own decks from the database, starter decks from `STARTER_DECKS`) and checks it
 * with `quickPlayBlocker`, the same rule the lobby UI uses. Two queued users are paired into a new
 * game room; both receive `QUICK_PLAY_MATCHED` and are dropped from the queue.
 */
import { deckHasCustomCards } from '../customCards/ids';
import { DECK_FORMATS, DECK_FORMAT_LABEL, type DeckFormat } from '../decks/formats';
import type { LobbyFormat } from './lobby';

/** Colyseus room name of the Quick Play queue. */
export const QUICK_PLAY_ROOM = 'quickPlay';

/** Room → client: `QuickPlayQueued`, to everyone in the queue whenever its size changes. */
export const QUICK_PLAY_QUEUED = 'queued';

/** Room → client: `QuickPlayMatched`, right before the queue drops the client. */
export const QUICK_PLAY_MATCHED = 'matched';

/** Close code the queue uses when the same user queued again from another connection. */
export const QUICK_PLAY_REPLACED_CODE = 4409;

/**
 * Quick Play formats: the custom rooms' formats (human 2026-11-09, was Standard / Starter since
 * 2026-11-04) without "Unlimited + Custom Cards" (human 2027-01-01, ADR-096) — the four deck
 * formats and Starter Matchups, one queue each.
 */
export type QuickPlayFormat = Exclude<LobbyFormat, 'custom'>;

export const QUICK_PLAY_FORMATS: readonly QuickPlayFormat[] = [...DECK_FORMATS, 'starter'];

export const isQuickPlayFormat = (value: unknown): value is QuickPlayFormat =>
  typeof value === 'string' && (QUICK_PLAY_FORMATS as readonly string[]).includes(value);

/**
 * How a game runs once seated (ADR-064 / ADR-080): `standard` = both players' own decks (every
 * deck format), `starter` = the deck-pick stage. Also the win counter a result goes to.
 */
export type PlayMode = 'standard' | 'starter';

/** `joinOrCreate(QUICK_PLAY_ROOM, options)`. */
export interface QuickPlayJoinOptions {
  token: string;
  format: QuickPlayFormat;
  /**
   * `mine:<deck id>` or `starter:<starter id>` (the lobby's deck select value). Deck formats only:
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
 * Why `deck` may not search in `format`, or null when it may (human 2026-11-04 / 2026-11-09): a
 * deck format needs a deck whose server-computed `allowedFormats` holds it (ADR-080; Standard:
 * complete and keeping the ban / restriction list, the old `deckReadiness` = `ready`). Starter
 * Matchups needs no deck at all (ADR-066): both players pick from a matchup in the game room.
 * Standard keeps its original text; the other formats say "This deck is not <Format>-legal".
 * Custom cards are never allowed in Quick Play (ADR-091): `hasCustomCards`, else the lists decide.
 */
export function quickPlayBlocker(
  format: QuickPlayFormat,
  deck:
    | {
        allowedFormats: readonly DeckFormat[];
        hasCustomCards?: boolean;
        main?: readonly string[];
        egg?: readonly string[];
      }
    | null
    | undefined,
): string | null {
  if (format === 'starter') return null;
  if (
    deck &&
    (deck.hasCustomCards ?? deckHasCustomCards({ main: deck.main ?? [], egg: deck.egg ?? [] }))
  )
    return 'Custom cards are not allowed in Quick Play';
  if (deck?.allowedFormats.includes(format)) return null;
  if (format === 'standard') return 'Pick a complete, ban-list-legal deck';
  return deck ? `This deck is not ${DECK_FORMAT_LABEL[format]}-legal` : 'Pick a deck';
}
