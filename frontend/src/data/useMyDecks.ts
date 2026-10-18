import type { DeckDto } from '@drasil/shared';
import { useQuery } from '@tanstack/react-query';

export const myDecksQueryKey = ['decks'] as const;

async function fetchMyDecks(): Promise<DeckDto[]> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/decks`, { credentials: 'include' });
  if (!res.ok) throw new Error(`/api/decks failed with ${res.status}`);
  return (await res.json()) as DeckDto[];
}

/** The session user's decks (`GET /api/decks`). */
export function useMyDecks() {
  return useQuery({ queryKey: myDecksQueryKey, queryFn: fetchMyDecks, staleTime: 30_000 });
}
