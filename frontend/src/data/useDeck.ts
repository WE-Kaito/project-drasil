import type { DeckDto, DeckFormat } from '@drasil/shared';
import { useQuery } from '@tanstack/react-query';

/**
 * A deck to show: an own deck or another user's published deck (ADR-082, with `ownerName`) from
 * the API, or a starter deck from code (`ownerId: null`, see `starterViewDeck`).
 */
export type ViewDeck = Omit<
  DeckDto,
  'ownerId' | 'statistics' | 'allowedFormats' | 'isPublic' | 'createdAt' | 'updatedAt'
> & {
  ownerId: string | null;
  /** Another user's published deck: the owner's display name. */
  ownerName?: string;
  /** Stored, server-computed formats of an own deck from the API; starter decks have none. */
  allowedFormats?: readonly DeckFormat[];
};

export type DeckResult =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'error'; retry: () => void }
  | { status: 'ok'; deck: ViewDeck };

class DeckNotFoundError extends Error {}

async function fetchDeck(id: string): Promise<DeckDto> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/decks/${encodeURIComponent(id)}`, {
    credentials: 'include',
  });
  if (res.status === 404) throw new DeckNotFoundError(id);
  if (!res.ok) throw new Error(`/api/decks/${id} failed with ${res.status}`);
  return (await res.json()) as DeckDto;
}

/**
 * Deck by route id (`['deck', id]`); 404 = unknown, or another user's deck that is not published or
 * blocked (ADR-082). Starter decks never come from here (`starterViewDeck`).
 */
export function useDeck(id: string): DeckResult {
  const query = useQuery({
    queryKey: ['deck', id],
    queryFn: () => fetchDeck(id),
    retry: (count, error) => !(error instanceof DeckNotFoundError) && count < 2,
  });

  if (query.isPending) return { status: 'loading' };
  if (query.isError) {
    return query.error instanceof DeckNotFoundError
      ? { status: 'notFound' }
      : { status: 'error', retry: () => void query.refetch() };
  }
  return { status: 'ok', deck: query.data };
}
