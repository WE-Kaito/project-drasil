import { create } from 'zustand';

export type RevealSource = 'deck' | 'security';

/** Board UI state that is not game state: dialogs, pending drops. */
/** A whole own zone opened in the card-list dialog via "Show Stack" (human 2026-11-05). */
export type ZoneDialog = 'hand' | 'security';

export interface BoardUi {
  stackDialog: string | null;
  /** "Show Stack" on an own hand / security card or the security pile (human 2026-11-05). */
  zoneDialog: ZoneDialog | null;
  trashOpen: boolean;
  /** The other seat's trash, read-only (left-click on its pile, human 2026-11-05). */
  oppTrashOpen: boolean;
  /**
   * "Look at stack": this client shows its own security cards face up (local only, no action).
   * TODO(multiplayer): notify opponent.
   */
  securityPeek: boolean;
  tokenOpen: boolean;
  /** Card whose modifiers are being edited. */
  modifierUid: string | null;
  /** Battle-area "Set Modifiers…" dialog (all eligible top cards, divergence #78). */
  battleModifiersOpen: boolean;
  /** Compact landscape: the open bottom sheet. */
  sheet: 'log' | 'chat' | null;
  /**
   * Card currently flying from the board centre into the reveal overlay (transient, relay-driven);
   * `source` picks the timing and the security glow (a card out of that seat's security →
   * security); `side`: whose reveal area it lands in, the viewer's (`own`) or the other seat's
   * (`opp`).
   * `id` is unique per reveal: the same card revealed again starts a fresh flight, and a finished
   * earlier flight never ends a later one.
   */
  revealing: { uid: string; source: RevealSource; side: 'own' | 'opp'; id: number } | null;
}

export const useBoardUi = create<BoardUi>()(() => ({
  stackDialog: null,
  zoneDialog: null,
  trashOpen: false,
  oppTrashOpen: false,
  securityPeek: false,
  tokenOpen: false,
  modifierUid: null,
  battleModifiersOpen: false,
  sheet: null,
  revealing: null,
}));

export const boardUi = {
  set: (patch: Partial<BoardUi>) => useBoardUi.setState(patch),
  reset: () =>
    useBoardUi.setState({
      stackDialog: null,
      zoneDialog: null,
      trashOpen: false,
      oppTrashOpen: false,
      securityPeek: false,
      tokenOpen: false,
      modifierUid: null,
      battleModifiersOpen: false,
      sheet: null,
      revealing: null,
    }),
};
