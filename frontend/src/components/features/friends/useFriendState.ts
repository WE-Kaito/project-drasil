import { friendState, type FriendState } from '@drasil/shared';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { onFriendsEvent } from '../../../colyseus/adapter';
import { friendsQueryKey, useFriends } from '../../../data/friends';
import { useMe } from '../../../data/useMe';
import { usePresenceStore } from '../../../state/presenceStore';

/** The signed-in user's id, null while signed out / banned. */
export function useMeId(): string | null {
  const { data: me } = useMe();
  return me && !me.banned ? me.id : null;
}

/** How `userId` relates to me (friends list loaded once per session, kept live). */
export function useFriendState(userId: string | null | undefined): FriendState {
  const meId = useMeId();
  const { data } = useFriends((list) => list, meId !== null);
  if (!userId || !meId) return 'none';
  return friendState(meId, userId, data);
}

/** Whether I block `userId` (their global chat messages are hidden for me, ADR-075). */
export function useIsBlocked(userId: string | undefined): boolean {
  const meId = useMeId();
  const { data } = useFriends(
    (list) => userId !== undefined && list.blocked.some((u) => u.id === userId),
    meId !== null,
  );
  return data ?? false;
}

/** `userId` has an open presence connection. */
export const useIsOnline = (userId: string | null | undefined) =>
  usePresenceStore((s) => !!userId && s.users.some((u) => u.id === userId));

/** `userId` is seated in a game room (presence `inGame`, ADR-076). */
export const useIsInGame = (userId: string | null | undefined) =>
  usePresenceStore((s) => !!userId && s.users.some((u) => u.id === userId && u.inGame));

/**
 * Keeps the friends list live (ADR-076): every friends event from the presence room refetches it.
 * Mounted once in the session layout.
 */
export function useFriendsLive() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onFriendsEvent(() => {
        void queryClient.invalidateQueries({ queryKey: friendsQueryKey });
      }),
    [queryClient],
  );
}
