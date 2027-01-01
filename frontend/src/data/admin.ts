import type {
  AdminCustomCardFilter,
  AdminCustomCardPage,
  AdminUserPage,
  ReportDetails,
  ReportedUserPage,
} from '@drasil/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cardsQueryKey } from './useCards';

/*
 * The admin area over REST `/api/admin/*` (ADR-083): three infinite lists (search, banned users,
 * reported users; pages of `ADMIN_PAGE_SIZE` with the server's `nextCursor`), the per-user report
 * details and ban / unban. Every ban change refetches all admin lists.
 */

export const adminQueryKey = ['admin'] as const;

const api = (path: string) => `${import.meta.env.VITE_API_URL}/api/admin${path}`;

async function get<T>(path: string): Promise<T> {
  const res = await fetch(api(path), { credentials: 'include' });
  if (!res.ok) throw new Error(`/api/admin${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

const withCursor = (path: string, cursor: string | null) =>
  cursor === null
    ? path
    : `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}`;

const infinite = <T extends { nextCursor: string | null }>(
  key: readonly unknown[],
  path: string,
  enabled = true,
) => ({
  queryKey: key,
  queryFn: ({ pageParam }: { pageParam: string | null }) => get<T>(withCursor(path, pageParam)),
  initialPageParam: null as string | null,
  getNextPageParam: (last: T) => last.nextCursor,
  enabled,
  retry: false,
});

/** Users whose display name contains `q` or whose Discord id is `q`; off while `q` is empty. */
export function useAdminSearch(q: string) {
  return useInfiniteQuery(
    infinite<AdminUserPage>(
      [...adminQueryKey, 'search', q],
      `/users?q=${encodeURIComponent(q)}`,
      q !== '',
    ),
  );
}

/** The banned users by name. */
export const useAdminBans = () =>
  useInfiniteQuery(infinite<AdminUserPage>([...adminQueryKey, 'bans'], '/bans'));

/** Every user with an active report, most distinct reporters first. */
export const useAdminReports = () =>
  useInfiniteQuery(infinite<ReportedUserPage>([...adminQueryKey, 'reports'], '/reports'));

/** The reason breakdown and the reporters of one user (loaded when a stat is opened). */
export function useReportDetails(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...adminQueryKey, 'details', userId],
    queryFn: () => get<ReportDetails>(`/reports/${encodeURIComponent(userId)}/details`),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** Bans (`banned: true`) or unbans a user; refetches every admin list. */
export function useSetBanned() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, banned }: { userId: string; banned: boolean }) => {
      const res = await fetch(api(`/users/${encodeURIComponent(userId)}/ban`), {
        method: banned ? 'POST' : 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`ban change failed with ${res.status}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminQueryKey }),
  });
}

/** Custom cards (ADR-091) for `/custom-card/review`: pending first, then approved. */
export const useAdminCustomCards = (filter: AdminCustomCardFilter) =>
  useInfiniteQuery(
    infinite<AdminCustomCardPage>(
      [...adminQueryKey, 'custom-cards', filter],
      `/custom-cards?status=${filter}`,
    ),
  );

/**
 * Whether a custom card waits for approval (the home page's gear, human 2026-12-31): the first
 * page of the review page's own "pending" list, so a moderation there updates it too.
 */
export const usePendingUploads = (): boolean =>
  (useAdminCustomCards('pending').data?.pages[0]?.cards.length ?? 0) > 0;

/**
 * Approves / revokes (`approved`) or deletes (`approved: null`) a custom card; refetches the admin
 * lists and the own card index (the change shows in the admin's deckbuilder too).
 */
export function useModerateCustomCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ number, approved }: { number: string; approved: boolean | null }) => {
      const path = `/custom-cards/${encodeURIComponent(number)}`;
      const res =
        approved === null
          ? await fetch(api(path), { method: 'DELETE', credentials: 'include' })
          : await fetch(api(`${path}/approval`), {
              method: 'PUT',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ approved }),
            });
      if (!res.ok) throw new Error(`custom card change failed with ${res.status}`);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...adminQueryKey, 'custom-cards'] });
      void queryClient.invalidateQueries({ queryKey: cardsQueryKey });
    },
  });
}
