import { indexCards, type Card, type CardIndex } from '@drasil/shared';
import { useQuery } from '@tanstack/react-query';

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

/**
 * Full card list as lookup tables, fetched once per session (`staleTime: Infinity`); the browser
 * revalidates with the ETag. `select` is module-level, so the index is built once per fetch.
 */
export function useCards() {
  return useQuery({
    queryKey: cardsQueryKey,
    queryFn: fetchCards,
    select: indexCards,
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 2,
  });
}

export type { CardIndex };
