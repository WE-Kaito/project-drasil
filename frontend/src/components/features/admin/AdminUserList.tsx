import type { ReactNode } from 'react';
import { useRef } from 'react';
import { useInfiniteSentinel } from '../../../hooks/useInfiniteSentinel';
import { UserRowSkeleton } from '../../molecules/UserRow';

/** Skeleton rows on the first load / while the next page loads. */
const FIRST_SKELETONS = 5;
const NEXT_SKELETONS = 2;

/** What the list needs from a TanStack infinite query over `{ users, nextCursor }` pages. */
export interface AdminListQuery<T> {
  data: { pages: { users: T[] }[] } | undefined;
  isPending: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}

/**
 * An admin list (ADR-083): its own scroll area at most ~5.5 tiles high, skeleton tiles while the
 * first page and every further page load, and infinite scroll (a sentinel after the last row
 * loads the next 15). Rows sit on the panel's glass (no surface of their own).
 */
export function AdminUserList<T extends { id: string }>({
  query,
  label,
  testId,
  empty,
  renderRow,
}: {
  query: AdminListQuery<T>;
  label: string;
  testId: string;
  empty: string;
  renderRow: (user: T) => ReactNode;
}) {
  const scroller = useRef<HTMLUListElement>(null);
  const users = query.data?.pages.flatMap((page) => page.users) ?? [];
  const sentinel = useInfiniteSentinel(
    scroller,
    () => void query.fetchNextPage(),
    query.hasNextPage && !query.isFetchingNextPage,
  );
  const loading = query.isPending;
  return (
    <ul
      ref={scroller}
      aria-label={label}
      aria-busy={loading || query.isFetchingNextPage}
      data-testid={testId}
      // ~5.5 tiles of 48 px: the half tile shows that the list scrolls.
      className="flex max-h-66 flex-col overflow-y-auto overscroll-contain"
    >
      {loading &&
        Array.from({ length: FIRST_SKELETONS }, (_, i) => <UserRowSkeleton key={i} detail />)}
      {query.isError && (
        <li className="px-1.5 py-1 text-xs text-rose-300">The list could not be loaded.</li>
      )}
      {!loading && !query.isError && users.length === 0 && (
        <li className="px-1.5 py-1 text-xs text-white/45">{empty}</li>
      )}
      {users.map((user) => renderRow(user))}
      {query.isFetchingNextPage &&
        Array.from({ length: NEXT_SKELETONS }, (_, i) => <UserRowSkeleton key={`n${i}`} detail />)}
      <li ref={sentinel} aria-hidden="true" className="h-px shrink-0" />
    </ul>
  );
}
