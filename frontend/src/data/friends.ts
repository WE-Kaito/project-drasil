import {
  FRIENDS_ERROR_TEXT,
  type FriendRequestResult,
  type FriendTargetBody,
  type FriendsError,
  type FriendsErrorCode,
  type FriendsList,
} from '@drasil/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/*
 * Friends and blocks over REST `/api/friends` (ADR-075). The list is one TanStack query; every
 * mutation and every presence friends event (ADR-076, `useFriendsLive`) refetches it.
 */

export const friendsQueryKey = ['friends'] as const;

const api = (path: string) => `${import.meta.env.VITE_API_URL}/api/friends${path}`;

/** A rejected friends call; `code` is the server's error code when there is one. */
export class FriendsFailed extends Error {
  readonly code: FriendsErrorCode | null;
  constructor(code: FriendsErrorCode | null) {
    super(code ?? 'friends_failed');
    this.code = code;
  }
}

/** The user-facing text of a rejected friends call. */
export const friendsErrorText = (error: unknown) =>
  error instanceof FriendsFailed && error.code
    ? FRIENDS_ERROR_TEXT[error.code]
    : 'Something went wrong.';

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(api(path), {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const parsed = (await res.json().catch(() => null)) as FriendsError | null;
    throw new FriendsFailed(
      parsed && typeof parsed.error === 'string' && parsed.error in FRIENDS_ERROR_TEXT
        ? parsed.error
        : null,
    );
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

async function fetchFriends(): Promise<FriendsList> {
  return send<FriendsList>('GET', '');
}

/** The signed-in user's friends, requests and blocks. `enabled: false` while signed out. */
export function useFriends<T = FriendsList>(select?: (list: FriendsList) => T, enabled = true) {
  return useQuery({
    queryKey: friendsQueryKey,
    queryFn: fetchFriends,
    select,
    enabled,
    staleTime: 60_000,
    retry: false,
    // Many observers mount (every chat row); a failed load must not refetch once per mount.
    retryOnMount: false,
  });
}

function useFriendsMutation<V, R = void>(run: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: friendsQueryKey }),
  });
}

/** Sends a request by `{ name }` or `{ userId }`; `accepted` when they had asked already. */
export const useSendFriendRequest = () =>
  useFriendsMutation((target: FriendTargetBody) =>
    send<FriendRequestResult>('POST', '/requests', target),
  );

export const useAcceptFriend = () =>
  useFriendsMutation((userId: string) =>
    send<void>('POST', `/requests/${encodeURIComponent(userId)}/accept`),
  );

export const useDeclineFriend = () =>
  useFriendsMutation((userId: string) =>
    send<void>('POST', `/requests/${encodeURIComponent(userId)}/decline`),
  );

export const useCancelFriendRequest = () =>
  useFriendsMutation((userId: string) =>
    send<void>('DELETE', `/requests/${encodeURIComponent(userId)}`),
  );

export const useUnfriend = () =>
  useFriendsMutation((userId: string) => send<void>('DELETE', `/${encodeURIComponent(userId)}`));

/** Blocks by `{ userId }` or `{ name }`; any friendship or request with them ends. */
export const useBlockUser = () =>
  useFriendsMutation((target: FriendTargetBody) => send<unknown>('POST', '/blocks', target));

export const useUnblockUser = () =>
  useFriendsMutation((userId: string) =>
    send<void>('DELETE', `/blocks/${encodeURIComponent(userId)}`),
  );
