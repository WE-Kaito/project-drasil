import type { RoomListing } from '@drasil/shared';
import { useEffect, useState } from 'react';
import { joinRoomList } from '../../../colyseus/adapter';

export type RoomListState =
  | { status: 'loading'; rooms: null }
  | { status: 'live'; rooms: RoomListing[] }
  | { status: 'error'; rooms: null };

/** Retry after a lost / refused connection (ms). */
const RETRY_MS = 5000;

/**
 * The live room list (ADR-078) while the calling component is mounted: joins the room list room
 * through the adapter, replaces the list on every push, rejoins after a lost connection.
 */
export function useRoomList(): RoomListState {
  const [state, setState] = useState<RoomListState>({ status: 'loading', rooms: null });
  useEffect(() => {
    let stopped = false;
    let handle: { leave(): void } | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      joinRoomList({
        onRooms: (rooms) => {
          if (!stopped) setState({ status: 'live', rooms });
        },
        onClosed: () => {
          if (stopped) return;
          handle = null;
          retry = setTimeout(connect, RETRY_MS);
        },
      }).then(
        (joined) => {
          if (stopped) joined.leave();
          else handle = joined;
        },
        (error: unknown) => {
          if (stopped) return;
          console.debug('[rooms] join failed', error);
          setState({ status: 'error', rooms: null });
          retry = setTimeout(connect, RETRY_MS);
        },
      );
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      handle?.leave();
    };
  }, []);
  return state;
}
