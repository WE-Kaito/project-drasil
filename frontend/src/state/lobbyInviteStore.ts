import type { LobbyInvite, LobbyInviteResult } from '@drasil/shared';
import { create } from 'zustand';

interface LobbyInviteState {
  /** My pending custom-room invites (ADR-078), as the presence room pushed them. */
  invites: LobbyInvite[];
  /** The answer to my latest invite; `seq` makes repeated equal answers distinct. */
  result: (LobbyInviteResult & { seq: number }) | null;
  setInvites: (invites: LobbyInvite[]) => void;
  setResult: (result: LobbyInviteResult | null) => void;
}

let seq = 0;

/** Written by `colyseus/adapter.ts` (presence) and the invite flow; read with primitive selectors. */
export const useLobbyInviteStore = create<LobbyInviteState>()((set) => ({
  invites: [],
  result: null,
  setInvites: (invites) => set({ invites }),
  setResult: (result) => set({ result: result ? { ...result, seq: ++seq } : null }),
}));
