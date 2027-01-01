import {
  buildSearchIndex,
  cardImageUrl,
  customCardImagePath,
  indexCards,
  isCustomCardId,
  type Card,
  type CardIndex,
  type SearchIndex,
} from '@drasil/shared';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { setCardTraits } from './cardTraits';

export const cardsQueryKey = ['cards'] as const;

/** The card list is unavailable (backend not loaded yet, 503) or the request failed. */
export class CardsUnavailable extends Error {}

/** The API's image paths of custom cards are relative (ADR-091): prefix the API base. */
export const apiAssetUrl = (path: string) =>
  path.startsWith('/') ? `${import.meta.env.VITE_API_URL}${path}` : path;

/**
 * Image of a deck cover code (`DeckDto.coverCardNumber`): the card image host, or for a custom
 * card's number (its cover code, ADR-091) our API's unversioned image path.
 */
export const coverImageUrl = (code: string) =>
  isCustomCardId(code) ? apiAssetUrl(customCardImagePath(code)) : cardImageUrl(code);

/**
 * The approved custom cards (ADR-091), merged into the card list: every logged-in user resolves
 * `CUSTOM-…` ids (deckbuilder, deck views, games, spectators). Best effort: without them the
 * index still loads (custom ids then fall back like unknown ids).
 */
async function fetchApprovedCustomCards(): Promise<Card[]> {
  try {
    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/custom-cards/approved`, {
      credentials: 'include',
    });
    if (!res.ok) return [];
    const cards = (await res.json()) as Card[];
    return Array.isArray(cards)
      ? cards.map((card) => ({ ...card, imgUrl: apiAssetUrl(card.imgUrl) }))
      : [];
  } catch {
    return [];
  }
}

async function fetchCards(): Promise<Card[]> {
  const [res, custom] = await Promise.all([
    fetch(`${import.meta.env.VITE_API_URL}/api/cards`, { credentials: 'include' }),
    fetchApprovedCustomCards(),
  ]);
  if (!res.ok) throw new CardsUnavailable(`/api/cards failed with ${res.status}`);
  const cards = (await res.json()) as Card[];
  if (cards.length === 0) throw new CardsUnavailable('/api/cards returned no cards');
  // the highlighter's trait words: what the original cards declare (human 2026-12-31, #159)
  setCardTraits(cards);
  return custom.length > 0 ? [...cards, ...custom] : cards;
}

const cardsQuery = {
  queryKey: cardsQueryKey,
  queryFn: fetchCards,
  staleTime: Infinity,
  gcTime: 24 * 60 * 60 * 1000,
  retry: 2,
} as const;

/**
 * Full card list (upstream + approved custom cards, ADR-091) as lookup tables, fetched once per
 * session (`staleTime: Infinity`); the browser revalidates with the ETag. An admin's approval
 * change invalidates it. `select` is module-level, so the index is built once per fetch.
 */
export function useCards({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...cardsQuery, select: indexCards, enabled });
}

/**
 * Imperative load for a click handler (the training board fetches cards only once a deck is
 * picked): the cached list if there is one, otherwise one fetch through the same query.
 */
export async function loadCardIndex(queryClient: QueryClient): Promise<CardIndex> {
  return indexCards(await queryClient.ensureQueryData(cardsQuery));
}

// One search index per fetched card array, shared by every observer (TanStack memoizes `select`
// per observer only); the WeakMap drops it with the array after a refetch.
const searchIndexes = new WeakMap<Card[], SearchIndex>();

function selectSearchIndex(cards: Card[]): SearchIndex {
  let index = searchIndexes.get(cards);
  if (!index) {
    index = buildSearchIndex(cards);
    searchIndexes.set(cards, index);
  }
  return index;
}

/**
 * The deckbuilder search index over the same cached card list (ADR-035): built lazily on the first
 * editor mount, once per fetched list.
 */
export function useSearchIndex() {
  return useQuery({ ...cardsQuery, select: selectSearchIndex });
}

export type { CardIndex };
