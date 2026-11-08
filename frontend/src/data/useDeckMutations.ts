import {
  applyDeckOrder,
  type DeckDto,
  type DeckOrderRequest,
  type DeckWriteError,
  type DeckWriteRequest,
} from '@drasil/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deckQuotaQueryKey } from './useDeckQuota';
import { myDecksQueryKey } from './useMyDecks';

/** A failed deck write with the server's error body (when it sent one). */
export class DeckWriteFailed extends Error {
  readonly status: number;
  readonly body: DeckWriteError | null;
  constructor(status: number, body: DeckWriteError | null) {
    super(`deck write failed with ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function write(
  method: 'POST' | 'PUT',
  path: string,
  body: DeckWriteRequest,
): Promise<DeckDto> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}${path}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as DeckWriteError | null;
    throw new DeckWriteFailed(res.status, error);
  }
  return (await res.json()) as DeckDto;
}

/** `POST /api/decks`; on success the new deck is cached under `['deck', id]`. */
export function useCreateDeck() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DeckWriteRequest) => write('POST', '/api/decks', body),
    onSuccess: (deck) => {
      client.setQueryData(['deck', deck.id], deck);
      void client.invalidateQueries({ queryKey: myDecksQueryKey });
      void client.invalidateQueries({ queryKey: deckQuotaQueryKey });
    },
  });
}

/** `PUT /api/decks/:id`. */
export function useUpdateDeck(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DeckWriteRequest) =>
      write('PUT', `/api/decks/${encodeURIComponent(id)}`, body),
    onSuccess: (deck) => {
      client.setQueryData(['deck', deck.id], deck);
      void client.invalidateQueries({ queryKey: myDecksQueryKey });
    },
  });
}

/** `DELETE /api/decks/:id`. */
export function useDeleteDeck(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(
        `${import.meta.env.VITE_API_URL}/api/decks/${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );
      if (!res.ok) throw new DeckWriteFailed(res.status, null);
    },
    // The `['deck', id]` entry is left to garbage collection: removing it while the editor still
    // observes it would refetch (404) before the caller navigates away.
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: myDecksQueryKey });
      void client.invalidateQueries({ queryKey: deckQuotaQueryKey });
    },
  });
}

/**
 * `PUT /api/decks/order` with the full ordered id list (ADR-074). Optimistic: the `['decks']` cache
 * is rearranged at once and restored on error (then refetched, in case the server's list changed);
 * success sends no follow-up request. One scope, so quick successive drops reach the server in
 * order.
 */
export function useReorderDecks() {
  const client = useQueryClient();
  return useMutation({
    scope: { id: 'deck-order' },
    mutationFn: async (deckIds: string[]) => {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/decks/order`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deckIds } satisfies DeckOrderRequest),
      });
      if (!res.ok) throw new DeckWriteFailed(res.status, null);
    },
    onMutate: async (deckIds) => {
      await client.cancelQueries({ queryKey: myDecksQueryKey });
      const previous = client.getQueryData<DeckDto[]>(myDecksQueryKey);
      if (previous) client.setQueryData(myDecksQueryKey, applyDeckOrder(previous, deckIds));
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) client.setQueryData(myDecksQueryKey, context.previous);
      void client.invalidateQueries({ queryKey: myDecksQueryKey });
    },
  });
}
