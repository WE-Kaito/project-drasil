import {
  browseSearchParams,
  type DeckBrowsePage,
  type DeckBrowseQuery,
  type DeckDto,
  type DeckPublicRequest,
  type DeckVoteRequest,
  type DeckVoteResult,
} from '@drasil/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DeckWriteFailed } from './useDeckMutations';
import { myDecksQueryKey } from './useMyDecks';

/*
 * Public decks (ADR-082): the publish toggle on own decks, the Browse search, votes and the card
 * set's traits for the Browse trait select.
 */

const api = (path: string) => `${import.meta.env.VITE_API_URL}${path}`;

async function putJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(api(path), {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new DeckWriteFailed(res.status, null);
  return (await res.json()) as T;
}

export const browseQueryKey = (query: DeckBrowseQuery) => ['deck-browse', query] as const;

/** One Browse page (`GET /api/decks/browse`); the previous page stays shown while the next loads. */
export function useBrowseDecks(query: DeckBrowseQuery) {
  return useQuery({
    queryKey: browseQueryKey(query),
    queryFn: async (): Promise<DeckBrowsePage> => {
      const res = await fetch(api(`/api/decks/browse?${browseSearchParams(query)}`), {
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`/api/decks/browse failed with ${res.status}`);
      return (await res.json()) as DeckBrowsePage;
    },
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

/** Every trait of the card set (`GET /api/decks/traits`). */
export function useDeckTraits() {
  return useQuery({
    queryKey: ['deck-traits'],
    queryFn: async (): Promise<string[]> => {
      const res = await fetch(api('/api/decks/traits'), { credentials: 'include' });
      if (!res.ok) throw new Error(`/api/decks/traits failed with ${res.status}`);
      return (await res.json()) as string[];
    },
    staleTime: 60 * 60 * 1000,
    retry: 2,
  });
}

/**
 * `PUT /api/decks/:id/public`. Optimistic: the own deck list shows the new state at once and is
 * restored on error; Browse pages are refetched afterwards.
 */
export function usePublishDeck() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isPublic }: { id: string; isPublic: boolean }) =>
      putJson<DeckDto>(`/api/decks/${encodeURIComponent(id)}/public`, {
        public: isPublic,
      } satisfies DeckPublicRequest),
    onMutate: async ({ id, isPublic }) => {
      await client.cancelQueries({ queryKey: myDecksQueryKey });
      const previous = client.getQueryData<DeckDto[]>(myDecksQueryKey);
      if (previous) {
        client.setQueryData<DeckDto[]>(
          myDecksQueryKey,
          previous.map((d) => (d.id === id ? { ...d, isPublic } : d)),
        );
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) client.setQueryData(myDecksQueryKey, context.previous);
    },
    onSuccess: (deck) => client.setQueryData(['deck', deck.id], deck),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: myDecksQueryKey });
      void client.invalidateQueries({ queryKey: ['deck-browse'] });
    },
  });
}

/** Sets votes / votedByMe of one deck in every cached Browse page. */
function patchBrowse(
  client: ReturnType<typeof useQueryClient>,
  id: string,
  patch: (deck: { votes: number; votedByMe: boolean }) => DeckVoteResult,
) {
  client.setQueriesData<DeckBrowsePage>({ queryKey: ['deck-browse'] }, (page) =>
    page
      ? { ...page, items: page.items.map((d) => (d.id === id ? { ...d, ...patch(d) } : d)) }
      : page,
  );
}

/**
 * `PUT /api/decks/:id/vote`. Optimistic: the counter and the highlight change at once in every
 * cached Browse page, the server's numbers replace them on success; on error the pages are
 * refetched. The order of the shown page stays until the next fetch (no jumping tiles).
 */
export function useVoteDeck() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, up }: { id: string; up: boolean }) =>
      putJson<DeckVoteResult>(`/api/decks/${encodeURIComponent(id)}/vote`, {
        up,
      } satisfies DeckVoteRequest),
    onMutate: async ({ id, up }) => {
      await client.cancelQueries({ queryKey: ['deck-browse'] });
      patchBrowse(client, id, (d) => ({
        votedByMe: up,
        votes: d.votedByMe === up ? d.votes : d.votes + (up ? 1 : -1),
      }));
    },
    onSuccess: (result, { id }) => patchBrowse(client, id, () => result),
    onError: () => void client.invalidateQueries({ queryKey: ['deck-browse'] }),
  });
}
