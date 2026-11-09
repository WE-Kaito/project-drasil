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
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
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
