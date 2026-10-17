import type { PresenceUser } from '@drasil/shared';
import { create } from 'zustand';

export type PresenceStatus = 'offline' | 'connecting' | 'online' | 'reconnecting';

interface PresenceState {
  status: PresenceStatus;
  /** As delivered by the server: sorted by displayName, case-insensitive. */
  users: PresenceUser[];
  /** Distinct online users (= `users.length`). */
  count: number;
  setStatus: (status: PresenceStatus) => void;
  setUsers: (users: PresenceUser[]) => void;
}

/** Written only by `colyseus/adapter.ts`; components read it with primitive or shallow selectors. */
export const usePresenceStore = create<PresenceState>()((set) => ({
  status: 'offline',
  users: [],
  count: 0,
  setStatus: (status) => set({ status }),
  setUsers: (users) => set({ users, count: users.length }),
}));
