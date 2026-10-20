import type { StarterDeckDto } from '@drasil/shared';
import { useQuery } from '@tanstack/react-query';

export const starterDecksQueryKey = ['deck-starters'] as const;

async function fetchStarterDecks(): Promise<StarterDeckDto[]> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/decks/starters`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`/api/decks/starters failed with ${res.status}`);
  return (await res.json()) as StarterDeckDto[];
}

/** The starter decks with their statistics (`GET /api/decks/starters`). */
export function useStarterDecks() {
  return useQuery({
    queryKey: starterDecksQueryKey,
    queryFn: fetchStarterDecks,
    staleTime: 60 * 60 * 1000,
    retry: 2,
  });
}
