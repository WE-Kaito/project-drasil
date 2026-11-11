import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { connectPresence, disconnectPresence, onAccountBanned } from '../../../colyseus/adapter';
import { meQueryKey } from '../../../data/useMe';
import { useFriendsLive } from '../friends/useFriendState';

/**
 * Keeps the presence connection open while the protected shell is mounted, and the friends list
 * live through its friends events (ADR-076). A live ban (ADR-083) refetches `/api/me`, which then
 * answers banned: the route guard shows the banned login screen. Renders nothing.
 */
export function PresenceConnector() {
  useFriendsLive();
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onAccountBanned(() => {
        void queryClient.invalidateQueries({ queryKey: meQueryKey });
      }),
    [queryClient],
  );
  useEffect(() => {
    connectPresence();
    return disconnectPresence;
  }, []);
  return null;
}
