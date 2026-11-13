import type { DiscordFeedMessage } from '@drasil/shared';
import { useQuery } from '@tanstack/react-query';

const api = (path: string) => `${import.meta.env.VITE_API_URL}${path}`;

/** `GET /api/discord/feed` failed (503 `feed-unavailable`, network, …). */
export class DiscordFeedUnavailableError extends Error {}

async function fetchFeed(): Promise<DiscordFeedMessage[]> {
  // Public route, no cookies needed.
  const res = await fetch(api('/api/discord/feed'));
  if (!res.ok) throw new DiscordFeedUnavailableError(`Discord feed failed with ${res.status}`);
  return (await res.json()) as DiscordFeedMessage[];
}

/**
 * The home page's Discord news posts (ADR-086), newest first, refetched every 60 s while the
 * home page is open (the backend caches 60 s too). A failed refetch keeps the last good list.
 */
export function useDiscordFeed() {
  return useQuery({
    queryKey: ['discord-feed'],
    queryFn: fetchFeed,
    refetchInterval: 60_000,
    staleTime: 55_000,
    retry: false,
  });
}
