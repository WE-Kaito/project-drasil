import type { RoomListing, SpectateListing } from '@drasil/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { joinRoomList } from '../../../colyseus/adapter';

export type RoomListState =
  | { status: 'loading'; rooms: null }
  | { status: 'live'; rooms: RoomListing[] }
  | { status: 'error'; rooms: null };

export type SpectateListState =
  | { status: 'loading'; games: null }
  | { status: 'live'; games: SpectateListing[] }
  | { status: 'error'; games: null };

interface Lists {
  status: 'loading' | 'live' | 'error';
  rooms: RoomListing[] | null;
  games: SpectateListing[] | null;
}

/** Retry after a lost / refused connection (ms). */
const RETRY_MS = 5000;

const useLists = create<Lists>()(() => ({ status: 'loading', rooms: null, games: null }));

/** Components currently using the list; the one connection lives while any is mounted. */
let users = 0;
let handle: { leave(): void } | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
/** Bumped by every start / stop: late results of an older connection are dropped. */
let generation = 0;

function connect(mine: number) {
  joinRoomList({
    onRooms: (rooms) => {
      if (mine === generation) useLists.setState({ status: 'live', rooms });
    },
    onGames: (games) => {
      if (mine === generation) useLists.setState({ games });
    },
    onClosed: () => {
      if (mine !== generation) return;
      handle = null;
      retry = setTimeout(() => connect(mine), RETRY_MS);
    },
  }).then(
    (joined) => {
      if (mine !== generation) joined.leave();
      else handle = joined;
    },
    (error: unknown) => {
      if (mine !== generation) return;
      console.debug('[rooms] join failed', error);
      useLists.setState({ status: 'error', rooms: null, games: null });
      retry = setTimeout(() => connect(mine), RETRY_MS);
    },
  );
}

function acquire(): () => void {
  users += 1;
  if (users === 1) {
    generation += 1;
    useLists.setState({ status: 'loading', rooms: null, games: null });
    connect(generation);
  }
  return () => {
    users -= 1;
    if (users > 0) return;
    generation += 1;
    clearTimeout(retry);
    handle?.leave();
    handle = null;
  };
}

/**
 * The live room list room (ADR-078) while a calling component is mounted: one shared connection
 * (the Play view's open rooms, the Spectate window and the friends panel's Spectate buttons read
 * the same pushes); it rejoins after a lost connection and closes with its last user.
 */
function useRoomListConnection() {
  useEffect(() => acquire(), []);
}

/** The custom rooms that are open to join (Play view). */
export function useRoomList(): RoomListState {
  useRoomListConnection();
  const status = useLists((s) => s.status);
  const rooms = useLists((s) => s.rooms);
  if (status === 'live' && rooms) return { status, rooms };
  return status === 'error' ? { status, rooms: null } : { status: 'loading', rooms: null };
}

/** The running games this user may spectate (ADR-081): Spectate window, friends panel. */
export function useSpectateList(): SpectateListState {
  useRoomListConnection();
  const status = useLists((s) => s.status);
  const games = useLists((s) => s.games);
  if (status === 'live') return { status, games: games ?? [] };
  return status === 'error' ? { status, games: null } : { status: 'loading', games: null };
}
