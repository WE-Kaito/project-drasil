import { useEffect } from 'react';
import { connectPresence, disconnectPresence } from '../../../colyseus/adapter';
import { useFriendsLive } from '../friends/useFriendState';

/**
 * Keeps the presence connection open while the protected shell is mounted, and the friends list
 * live through its friends events (ADR-076). Renders nothing.
 */
export function PresenceConnector() {
  useFriendsLive();
  useEffect(() => {
    connectPresence();
    return disconnectPresence;
  }, []);
  return null;
}
