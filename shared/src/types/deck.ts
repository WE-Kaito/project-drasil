import type { DeckFormat } from '../decks/formats';
import type { DeckIssue } from '../decks/rules';
import type { DeckStatistics } from '../decks/statistics';

/** A user's deck as served by `GET /api/decks` and `GET /api/decks/:id`. */
export interface DeckDto {
  id: string;
  ownerId: string;
  name: string;
  /** Main deck card ids (unique card numbers), one entry per copy. */
  main: string[];
  /** Egg deck card ids, one entry per copy. */
  egg: string[];
  /** Card image code of the cover (`cardImageUrl(coverCardNumber)`). */
  coverCardNumber: string;
  mainSleeveId: string;
  eggSleeveId: string;
  /** Panel statistics, computed server-side on save (ADR-034). */
  statistics: DeckStatistics;
  /** Formats the deck may play (`allowedFormats`), computed server-side on save (ADR-080). */
  allowedFormats: DeckFormat[];
  /** Published: findable in Browse by every user (ADR-082). Default `false`. */
  isPublic: boolean;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
}

/**
 * `GET /api/decks/browse` item and `GET /api/decks/:id` of another user's published deck
 * (ADR-082): the deck plus its owner's display name and the votes.
 */
export interface PublicDeckDto extends DeckDto {
  ownerName: string;
  /** Number of upvotes. */
  votes: number;
  /** The session user has upvoted it. */
  votedByMe: boolean;
}

/** `GET /api/decks/browse`: one page in Browse order, `total` = all matches. */
export interface DeckBrowsePage {
  items: PublicDeckDto[];
  total: number;
}

/** `PUT /api/decks/:id/public` body (owner only). */
export interface DeckPublicRequest {
  public: boolean;
}

/** `PUT /api/decks/:id/vote` body: `true` upvotes, `false` takes the vote back. */
export interface DeckVoteRequest {
  up: boolean;
}

/** `PUT /api/decks/:id/vote` 200 body. */
export interface DeckVoteResult {
  votes: number;
  votedByMe: boolean;
}

/** `PUT /api/decks/:id/vote` 403 body: own decks cannot be voted on (ADR-082). */
export interface DeckVoteError {
  error: 'own_deck';
}

/** `GET /api/decks/starters`: a starter deck with its statistics (no owner, no timestamps). */
export interface StarterDeckDto {
  id: string;
  ownerId: null;
  name: string;
  main: string[];
  egg: string[];
  coverCardNumber: string;
  mainSleeveId: string;
  eggSleeveId: string;
  statistics: DeckStatistics;
  /** Formats the starter may play, computed from the current card set (ADR-080). */
  allowedFormats: DeckFormat[];
}

/** `POST /api/decks` and `PUT /api/decks/:id` body. */
export interface DeckWriteRequest {
  name: string;
  main: string[];
  egg: string[];
  /** Omitted on POST: the default cover; omitted on PUT: unchanged. */
  coverCardNumber?: string;
  /** Omitted on POST: the default sleeve; omitted on PUT: unchanged. */
  mainSleeveId?: string;
  eggSleeveId?: string;
}

/** `GET /api/decks/quota`. */
export interface DeckQuota {
  count: number;
  max: number;
}

/** 400 / 409 / 503 bodies of the deck write routes. */
export type DeckWriteError =
  | {
      error: 'invalid_deck';
      issues: (DeckIssue | 'body' | 'cover' | 'main_sleeve' | 'egg_sleeve')[];
    }
  | { error: 'deck_limit' }
  | { error: 'cards_unavailable' };

/** `PUT /api/decks/order` body: every own deck id exactly once, in display order (ADR-074). */
export interface DeckOrderRequest {
  deckIds: string[];
}

/** `PUT /api/decks/order` 400 body: not exactly the session user's deck ids. */
export interface DeckOrderError {
  error: 'invalid_order';
}

/** `GET /api/decks/:id` 404 body (unknown, foreign or starter id). */
export interface DeckNotFound {
  error: 'not_found';
}

/** Starter deck ids (`STARTER_DECKS`) carry this prefix; they never reach the deck API. */
export const STARTER_ID_PREFIX = 'starter-';

export const isStarterDeckId = (id: string) => id.startsWith(STARTER_ID_PREFIX);
