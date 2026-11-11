/*
 * Public decks and the Browse search (human 2026-11-11, ADR-082). A deck owner publishes a deck
 * (`is_public`); Browse lists the published decks of every user (blocks hidden), most upvotes
 * first, ties newest created first. Filters: name substring, colours (including / excluding),
 * one trait, one format. The backend runs the filter in SQL; these pure helpers define the
 * semantics (tests, query parsing, the route tests' in-memory store).
 */
import { FALLBACK_CARD } from '../types/card';
import { isDeckFormat, type DeckFormat } from './formats';
import { resolveCard, type CardIndex } from './resolveCard';
import type { DeckStatistics } from './statistics';

/** The Browse bar's colour checkboxes, in display order (keys of `DeckStatistics`). */
export const DECK_COLORS = ['red', 'blue', 'yellow', 'green', 'black', 'purple', 'white'] as const;

export type DeckColor = (typeof DECK_COLORS)[number];

export const isDeckColor = (value: unknown): value is DeckColor =>
  typeof value === 'string' && (DECK_COLORS as readonly string[]).includes(value);

/**
 * `exclude` (default): hide decks holding any checked colour. `include`: only decks holding every
 * checked colour. No colour checked = no colour filter in both modes.
 */
export type ColorMode = 'include' | 'exclude';

export interface DeckBrowseFilter {
  /** Case-insensitive substring of the deck name; `''` = any. */
  name: string;
  colors: DeckColor[];
  colorMode: ColorMode;
  /** One trait (compared by `traitKey`); `''` = any. */
  trait: string;
  /** `null` = all formats. */
  format: DeckFormat | null;
}

export const EMPTY_BROWSE_FILTER: DeckBrowseFilter = {
  name: '',
  colors: [],
  colorMode: 'exclude',
  trait: '',
  format: null,
};

/**
 * Whether `filter` filters nothing (name blank, no colour checked — the mode alone filters
 * nothing — any trait, all formats): an empty result then means no deck is published at all.
 */
export const isUnfilteredBrowse = (filter: DeckBrowseFilter): boolean =>
  filter.name.trim() === '' &&
  filter.colors.length === 0 &&
  filter.trait.trim() === '' &&
  filter.format === null;

/** Page sizes: desktop, mobile width (≤ 767 px); the server caps any request at the larger one. */
export const BROWSE_PAGE_SIZE = 20;
export const BROWSE_PAGE_SIZE_MOBILE = 10;
export const BROWSE_NAME_MAX = 100;

/** Traits compare trimmed and upper-cased (as the deckbuilder's trait search does). */
export const traitKey = (trait: string) => trait.trim().toUpperCase();

/**
 * The deck's trait keys (`traitKey`), sorted and unique, over main and egg deck as the game resolves
 * the entries (`resolveCard`); unknown cards (the fallback card) add none. Stored on every deck
 * write (`decks.traits`).
 */
export function deckTraits(
  main: readonly string[],
  egg: readonly string[],
  index: CardIndex,
): string[] {
  const keys = new Set<string>();
  for (const id of [...main, ...egg]) {
    const card = resolveCard(index, id);
    if (card === FALLBACK_CARD) continue;
    for (const trait of card.digiType) {
      const key = traitKey(trait);
      if (key) keys.add(key);
    }
  }
  return [...keys].sort();
}

/**
 * Every trait of the card set for the Browse trait select: one label per `traitKey` (the first
 * spelling met), sorted by label case-insensitively.
 */
export function cardSetTraits(cards: Iterable<{ digiType: readonly string[] }>): string[] {
  const labels = new Map<string, string>();
  for (const card of cards) {
    for (const trait of card.digiType) {
      const label = trait.trim();
      const key = traitKey(label);
      if (key && !labels.has(key)) labels.set(key, label);
    }
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

/** Colour filter on the stored colour counts (a colour is "in" the deck when its count > 0). */
export function matchesColors(
  statistics: Pick<DeckStatistics, DeckColor>,
  colors: readonly DeckColor[],
  mode: ColorMode,
): boolean {
  if (colors.length === 0) return true;
  const has = (color: DeckColor) => (statistics[color] ?? 0) > 0;
  return mode === 'include' ? colors.every(has) : !colors.some(has);
}

/** The whole Browse filter on one deck (the SQL in the backend does the same). */
export function matchesBrowseFilter(
  deck: {
    name: string;
    statistics: Pick<DeckStatistics, DeckColor>;
    traits: readonly string[] | null;
    allowedFormats: readonly string[] | null;
  },
  filter: DeckBrowseFilter,
): boolean {
  const name = filter.name.trim().toLowerCase();
  if (name && !deck.name.toLowerCase().includes(name)) return false;
  if (!matchesColors(deck.statistics, filter.colors, filter.colorMode)) return false;
  const trait = traitKey(filter.trait);
  if (trait && !(deck.traits ?? []).includes(trait)) return false;
  if (filter.format && !(deck.allowedFormats ?? []).includes(filter.format)) return false;
  return true;
}

/** Browse order: most votes first, then newest created, then id (descending, stable pages). */
export function compareBrowseOrder(
  a: { votes: number; createdAt: string; id: string },
  b: { votes: number; createdAt: string; id: string },
): number {
  return (
    b.votes - a.votes ||
    Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  );
}

export interface DeckBrowseQuery {
  filter: DeckBrowseFilter;
  /** 1-based. */
  page: number;
  pageSize: number;
}

/** Query string of `GET /api/decks/browse` (only the set fields, plus page and size). */
export function browseSearchParams(query: DeckBrowseQuery): URLSearchParams {
  const { filter, page, pageSize } = query;
  const params = new URLSearchParams();
  if (filter.name.trim()) params.set('name', filter.name.trim());
  if (filter.colors.length > 0) {
    params.set('colors', filter.colors.join(','));
    params.set('colorMode', filter.colorMode);
  }
  if (filter.trait.trim()) params.set('trait', filter.trait.trim());
  if (filter.format) params.set('format', filter.format);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return params;
}

const positiveInt = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
};

/**
 * Parses (leniently) the query of `GET /api/decks/browse`: unknown colours and formats are dropped,
 * the name is trimmed and cut to `BROWSE_NAME_MAX`, `pageSize` is capped at `BROWSE_PAGE_SIZE`,
 * `page` defaults to 1.
 */
export function parseBrowseQuery(params: Record<string, string | undefined>): DeckBrowseQuery {
  const colors = [...new Set((params.colors ?? '').split(',').filter(isDeckColor))];
  return {
    filter: {
      name: (params.name ?? '').trim().slice(0, BROWSE_NAME_MAX),
      colors: DECK_COLORS.filter((c) => colors.includes(c)),
      colorMode: params.colorMode === 'include' ? 'include' : 'exclude',
      trait: (params.trait ?? '').trim().slice(0, BROWSE_NAME_MAX),
      format: isDeckFormat(params.format) ? params.format : null,
    },
    page: positiveInt(params.page, 1),
    pageSize: Math.min(positiveInt(params.pageSize, BROWSE_PAGE_SIZE), BROWSE_PAGE_SIZE),
  };
}

/** Number of pages for `total` results (at least 1). */
export const browsePageCount = (total: number, pageSize: number) =>
  Math.max(1, Math.ceil(total / pageSize));
