import {
  buildSearchIndex,
  indexCards,
  type Card,
  type CardIndex,
  type SearchIndex,
} from '@drasil/shared';
import { useQuery, type QueryClient } from '@tanstack/react-query';

export const cardsQueryKey = ['cards'] as const;

/** The card list is unavailable (backend not loaded yet, 503) or the request failed. */
export class CardsUnavailable extends Error {}

async function fetchCards(): Promise<Card[]> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/cards`, { credentials: 'include' });
  if (!res.ok) throw new CardsUnavailable(`/api/cards failed with ${res.status}`);
  const cards = (await res.json()) as Card[];
  if (cards.length === 0) throw new CardsUnavailable('/api/cards returned no cards');
  return cards;
}

const cardsQuery = {
  queryKey: cardsQueryKey,
  queryFn: fetchCards,
  staleTime: Infinity,
  gcTime: 24 * 60 * 60 * 1000,
  retry: 2,
} as const;

/**
 * Full card list as lookup tables, fetched once per session (`staleTime: Infinity`); the browser
 * revalidates with the ETag. `select` is module-level, so the index is built once per fetch.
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
