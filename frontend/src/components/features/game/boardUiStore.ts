import { create } from 'zustand';

export type RevealSource = 'deck' | 'security';

/** Board UI state that is not game state: dialogs, pending drops. */
export interface BoardUi {
  stackDialog: string | null;
  trashOpen: boolean;
  /**
   * "Look at stack": this client shows its own security cards face up (local only, no action).
   * TODO(multiplayer): notify opponent.
   */
  securityPeek: boolean;
  tokenOpen: boolean;
  /** Card whose modifiers are being edited. */
  modifierUid: string | null;
  logOpen: boolean;
  /**
   * Card currently flying from the board centre into the reveal cell (transient, relay-driven);
   * `source` picks the timing and the security glow (`securityTopToReveal` → security).
   */
  revealing: { uid: string; source: RevealSource } | null;
  /** Compact landscape (ADR-041): the bottom-row peek sheet is expanded. */
  sheetOpen: boolean;
}

export const useBoardUi = create<BoardUi>()(() => ({
  stackDialog: null,
  trashOpen: false,
  securityPeek: false,
  tokenOpen: false,
  modifierUid: null,
  logOpen: false,
  revealing: null,
  sheetOpen: false,
}));

export const boardUi = {
  set: (patch: Partial<BoardUi>) => useBoardUi.setState(patch),
  reset: () =>
    useBoardUi.setState({
      stackDialog: null,
      trashOpen: false,
      securityPeek: false,
      tokenOpen: false,
      modifierUid: null,
      logOpen: false,
      revealing: null,
      sheetOpen: false,
    }),
};
