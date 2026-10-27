import { useSyncExternalStore } from 'react';
import { useMediaQuery } from './useMediaQuery';

/**
 * Open / closed state of the game page's side columns (divergence #67, revision 2026-10-27).
 * Default by viewport width (the former docking breakpoints): card details open from 1280 px,
 * log / chat open from 1700 px. A manual toggle of a side is remembered in `localStorage`
 * (`drasil.sidePanel.details` / `drasil.sidePanel.comms`) and wins over the default from then on.
 * External store: only the side panels themselves (and the details dialog switch) read it.
 */
export type SidePanelSide = 'details' | 'comms';

export const SIDE_PANEL_DEFAULT_QUERY: Record<SidePanelSide, string> = {
  details: '(min-width: 1280px)',
  comms: '(min-width: 1700px)',
};

const key = (side: SidePanelSide) => `drasil.sidePanel.${side}`;

function read(side: SidePanelSide): boolean | null {
  try {
    const raw = globalThis.localStorage?.getItem(key(side));
    return raw === 'open' ? true : raw === 'closed' ? false : null;
  } catch {
    return null;
  }
}

let manual: Record<SidePanelSide, boolean | null> = {
  details: read('details'),
  comms: read('comms'),
};
const listeners = new Set<() => void>();

export const sidePanelStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  getSnapshot: () => manual,
  /** A manual choice: remembered, and it overrides the width default from now on. */
  set(side: SidePanelSide, open: boolean) {
    if (manual[side] === open) return;
    manual = { ...manual, [side]: open };
    try {
      globalThis.localStorage?.setItem(key(side), open ? 'open' : 'closed');
    } catch {
      // storage unavailable: the choice holds for this session only
    }
    for (const listener of listeners) listener();
  },
};

/** Whether a side column is open: the manual choice, else the width default. */
export function useSidePanelOpen(side: SidePanelSide): boolean {
  const choice = useSyncExternalStore(
    sidePanelStore.subscribe,
    () => sidePanelStore.getSnapshot()[side],
  );
  const byWidth = useMediaQuery(SIDE_PANEL_DEFAULT_QUERY[side]);
  return choice ?? byWidth;
}
