import type { DeckDto, DeckWriteError, DeckWriteRequest } from '@drasil/shared';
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
