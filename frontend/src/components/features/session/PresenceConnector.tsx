import { useEffect } from 'react';
import { connectPresence, disconnectPresence } from '../../../colyseus/adapter';

/** Keeps the presence connection open while the protected shell is mounted. Renders nothing. */
export function PresenceConnector() {
  useEffect(() => {
    connectPresence();
    return disconnectPresence;
  }, []);
  return null;
}
