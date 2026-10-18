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
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
}

/** `GET /api/decks/:id` 404 body (unknown, foreign or starter id). */
export interface DeckNotFound {
  error: 'not_found';
}

/** Starter deck ids (`STARTER_DECKS`) carry this prefix; they never reach the deck API. */
export const STARTER_ID_PREFIX = 'starter-';

export const isStarterDeckId = (id: string) => id.startsWith(STARTER_ID_PREFIX);
