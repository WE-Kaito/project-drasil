import type { DeckQuota } from '@drasil/shared';
import { useQuery } from '@tanstack/react-query';

export const deckQuotaQueryKey = ['deck-quota'] as const;

async function fetchDeckQuota(): Promise<DeckQuota> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/decks/quota`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`/api/decks/quota failed with ${res.status}`);
  return (await res.json()) as DeckQuota;
}

/** Own deck count and the per-account limit (`GET /api/decks/quota`). */
export function useDeckQuota() {
  return useQuery({ queryKey: deckQuotaQueryKey, queryFn: fetchDeckQuota, staleTime: 30_000 });
}

/** True when the quota is known and used up. */
export const quotaReached = (quota: DeckQuota | undefined) =>
  quota !== undefined && quota.count >= quota.max;
