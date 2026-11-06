/**
 * Hovered and selected card (unique card numbers) of the card details view, outside React. Cards
 * call `setHovered`/`setSelected` from their event handlers and never subscribe; only the details
 * panel and the mobile details dialog read it (plus the dialog's image/details toggle, kept per
 * session, not per card) with `useSyncExternalStore`. Like the old
 * `useGeneralStates` hover/selected pair, it is global and survives navigation.
 */
export interface CardSelection {
  hoveredId: string | null;
  selectedId: string | null;
  /**
   * Mobile details dialog shows the big image (`image`, default) or the details text (`details`).
   * The desktop column shows both at once (split column, divergence #12) and ignores it.
   */
  detailsView: 'image' | 'details';
  /**
   * Instance uids of the hovered / selected game card (board, card lists), null elsewhere. The
   * details derive a stack top's "DIGIVOLUTION CARDS" / "LINKED CARDS" from them (`inheritedInfo.ts`).
   */
  hoveredUid: string | null;
  selectedUid: string | null;
}

let state: CardSelection = {
  hoveredId: null,
  selectedId: null,
  detailsView: 'image',
  hoveredUid: null,
  selectedUid: null,
};
const listeners = new Set<() => void>();

function update(next: CardSelection) {
  state = next;
  for (const listener of listeners) listener();
}

export const cardSelectionStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  getSnapshot: (): CardSelection => state,
  /** `hoveredUid`: the instance of a game card; omitted for catalog-only hovers. */
  setHovered(hoveredId: string | null, hoveredUid: string | null = null) {
    if (state.hoveredId !== hoveredId || state.hoveredUid !== hoveredUid)
      update({ ...state, hoveredId, hoveredUid });
  },
  /** `selectedUid`: the instance of a game card; omitted for catalog-only selections. */
  setSelected(selectedId: string | null, selectedUid: string | null = null) {
    if (state.selectedId !== selectedId || state.selectedUid !== selectedUid)
      update({ ...state, selectedId, selectedUid });
  },
  setDetailsView(detailsView: CardSelection['detailsView']) {
    if (state.detailsView !== detailsView) update({ ...state, detailsView });
  },
};
