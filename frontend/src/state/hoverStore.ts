/**
 * Hover and drag state outside React: `Card` toggles classes via refs, the overview panel reads it
 * with `useSyncExternalStore`, the background wave pauses while dragging. Never a Zustand store.
 */
export interface HoverState {
  hoveredId: string | null;
  dragging: boolean;
}

let state: HoverState = { hoveredId: null, dragging: false };
const listeners = new Set<() => void>();

function update(next: HoverState) {
  state = next;
  for (const listener of listeners) listener();
}

export const hoverStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  getSnapshot: (): HoverState => state,
  setHovered(hoveredId: string | null) {
    if (state.hoveredId !== hoveredId) update({ ...state, hoveredId });
  },
  setDragging(dragging: boolean) {
    if (state.dragging !== dragging) update({ ...state, dragging });
  },
};
