import { useSyncExternalStore } from 'react';
import { useMediaQuery } from './useMediaQuery';

/**
 * Open / closed state of the game page's side columns (divergence #67, revision 2026-10-27).
 * Default by viewport width (the former docking breakpoints): card details open from 1280 px,
 * log / chat open from 1700 px. A manual toggle of a side is remembered in `localStorage`
 * (`drasil.sidePanel.details` / `drasil.sidePanel.comms`) and wins over the default from then on.
 * External store: only the side panels themselves (and the details dialog switch) read it.
 *
 * Forced hide (human 2026-10-27): below `DETAILS_MIN_WIDTH` the card details column cannot be
 * open (no tab; a card tap opens the dialog), and while log / chat is open that breakpoint moves
 * up by the log / chat column's width, 2.5 × the current card width (human 2026-11-05). The remembered manual choice stays
 * in storage and applies again once the window is wide enough.
 *
 * Pinned (human 2026-10-30): above Full HD (`PANELS_PINNED_QUERY`, from 1921 px) both columns are
 * always open and have no tab; the remembered choice is ignored there (not cleared) and applies
 * again at 1920 px and below.
 */
export type SidePanelSide = 'details' | 'comms';

export const SIDE_PANEL_DEFAULT_QUERY: Record<SidePanelSide, string> = {
  details: '(min-width: 1280px)',
  comms: '(min-width: 1700px)',
};

/** From this viewport width both side columns are always open (no tabs). */
export const PANELS_PINNED_QUERY = '(min-width: 1921px)';

/** Whether the side columns are pinned open (above Full HD, outside compact by width). */
export function useSidePanelsPinned(): boolean {
  return useMediaQuery(PANELS_PINNED_QUERY);
}

/** Below this viewport width the card details column is forced closed. */
export const DETAILS_MIN_WIDTH = 1180;
/**
 * Side column widths in card widths (human 2026-11-05): card details 3.75 × `--card-w`, log /
 * chat 2.5 × `--card-w` (keep in sync with `SidePanel`).
 */
export const DETAILS_CARD_WIDTHS = 3.75;
export const COMMS_CARD_WIDTHS = 2.5;

/**
 * The viewport width from which the card details may be open while log / chat is open:
 * 1180 px + the log / chat width, 2.5 × the current card width (e.g. 1382.5 px with 81 px cards).
 */
export function detailsMinWidthWithComms(cardW: number): number {
  return DETAILS_MIN_WIDTH + COMMS_CARD_WIDTHS * cardW;
}

/**
 * The current card width: `--card-w` as resolved on the board page's root (`.game-sizes`,
 * game.css tiers by viewport width and height), 0 while no board is mounted.
 */
function readCardWidth(): number {
  const el = document.querySelector('.game-sizes');
  return el ? parseFloat(getComputedStyle(el).getPropertyValue('--card-w')) || 0 : 0;
}

/** Card tiers change only with the viewport, so a resize is the only trigger to re-read. */
function subscribeResize(listener: () => void) {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

/** Whether the viewport fits the card details next to an open log / chat column. */
function fitsDetailsWithComms(): boolean {
  return window.innerWidth >= detailsMinWidthWithComms(readCardWidth());
}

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

/** The chosen state of a side column: the manual choice, else the width default. */
function useSidePanelChoice(side: SidePanelSide): boolean {
  const choice = useSyncExternalStore(
    sidePanelStore.subscribe,
    () => sidePanelStore.getSnapshot()[side],
  );
  const byWidth = useMediaQuery(SIDE_PANEL_DEFAULT_QUERY[side]);
  return choice ?? byWidth;
}

/**
 * Whether the card details column is forced closed (outside compact): below 1180 px, or below
 * 1180 px + the log / chat width while log / chat is open. Re-renders only when that flips.
 */
export function useDetailsForcedHidden(): boolean {
  const wide = useMediaQuery(`(min-width: ${DETAILS_MIN_WIDTH}px)`);
  // A boolean snapshot: re-renders only when it flips, not per resize event.
  const wideWithComms = useSyncExternalStore(subscribeResize, fitsDetailsWithComms);
  const commsOpen = useSidePanelChoice('comms');
  return !wide || (commsOpen && !wideWithComms);
}

/**
 * Whether a side column is open: always while pinned (above Full HD), else the manual choice or
 * the width default; the card details additionally never while forced hidden
 * (`useDetailsForcedHidden`).
 */
export function useSidePanelOpen(side: SidePanelSide): boolean {
  const pinned = useSidePanelsPinned();
  const chosen = useSidePanelChoice(side);
  const forced = useDetailsForcedHidden();
  return pinned || (chosen && !(side === 'details' && forced));
}
