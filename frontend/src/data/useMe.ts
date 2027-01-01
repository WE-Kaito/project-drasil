import { useQuery } from '@tanstack/react-query';
import type { BannedResponse, MeUser } from '@drasil/shared';

export type Me = ({ banned: false } & MeUser) | { banned: true; reason: string | null } | null;

export const meQueryKey = ['me'] as const;

async function fetchMe(): Promise<Me> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/me`, { credentials: 'include' });
  if (res.status === 401) return null;
  if (res.status === 403) {
    const body = (await res.json()) as BannedResponse;
    return { banned: true, reason: body.reason };
  }
  if (!res.ok) throw new Error(`/api/me failed with ${res.status}`);
  return { banned: false, ...((await res.json()) as MeUser) };
}

/** Current session user: `null` = not logged in, `{ banned: true }` = banned, else the user. */
export function useMe() {
  return useQuery({ queryKey: meQueryKey, queryFn: fetchMe, retry: false, staleTime: 30_000 });
}

/** The current user is an admin and not banned (ADR-083); false while the session is loading. */
export function useIsAdmin(): boolean {
  const { data: me } = useMe();
  return !!me && !me.banned && me.isAdmin;
}
