import { useId, type ReactNode } from 'react';
import {
  sidePanelStore,
  useDetailsForcedHidden,
  useSidePanelOpen,
  useSidePanelsPinned,
  type SidePanelSide,
} from '../../../../state/sidePanelStore';
import { PullTab } from '../../../atoms/PullTab';

/*
 * Literal class sets per side (Tailwind needs whole class names). The wrapper is a flex item of
 * the board row whose width animates between 0 and panel + 12 px gap: the board column shrinks
 * and grows with it (push, never overlay). The panel body keeps its final width inside a clip
 * box, anchored at the screen edge, so its content never reflows during the slide; it turns
 * invisible once closed (no focus, no hits). The pull tab hangs on the panel's inner edge
 * (100 % − gap), i.e. in the gap and 16 px into the board; closed, at the screen edge.
 * Widths (human 2026-11-05): fixed multiples of the current card width (`--card-w`, the active
 * card-size tier, inherited from `.game-sizes`): card details 3.75 ×, log / chat 2.5 ×, at every
 * breakpoint (also above Full HD, pinned open). Keep in sync with `sidePanelStore`.
 */
const WRAPPER: Record<SidePanelSide, string> = {
  details:
    'group/side relative w-0 shrink-0 self-stretch transition-[width] duration-200 ease-out motion-reduce:transition-none data-[open=true]:w-[calc(var(--card-w)*3.75+12px)] compact:max-xl:hidden',
  comms:
    'group/side relative w-0 shrink-0 self-stretch transition-[width] duration-200 ease-out motion-reduce:transition-none data-[open=true]:w-[calc(var(--card-w)*2.5+12px)]',
};

const CLIP: Record<SidePanelSide, string> = {
  details: 'absolute inset-y-0 left-0 w-[calc(100%-12px)] overflow-hidden',
  comms: 'absolute inset-y-0 right-0 w-[calc(100%-12px)] overflow-hidden',
};

const BODY: Record<SidePanelSide, string> = {
  details:
    'invisible absolute inset-y-0 right-0 w-[calc(var(--card-w)*3.75)] transition-[visibility] duration-200 group-data-[open=true]/side:visible',
  comms:
    'invisible absolute inset-y-0 left-0 w-[calc(var(--card-w)*2.5)] transition-[visibility] duration-200 group-data-[open=true]/side:visible',
};

/** At the control row (`--memrow-y` from the row top, `useMemoryRowAnchor`). */
const TAB: Record<SidePanelSide, string> = {
  details:
    'absolute top-(--memrow-y,50%) left-[calc(100%-12px)] z-40 -translate-y-1/2 max-sm:left-[calc(100%-8px)] compact:hidden',
  comms:
    'absolute top-(--memrow-y,50%) right-[calc(100%-12px)] z-40 -translate-y-1/2 max-sm:right-[calc(100%-8px)] compact:hidden',
};

/**
 * A game page side column (divergence #67, revision 2026-10-27): always collapsible on desktop
 * through its pull tab ("Zuglasche"), which is attached to the panel's inner edge at the memory
 * bar's row. Opening pushes the board narrower, closing gives the width back (no overlay, no
 * outside-press / Escape close). Open state: `sidePanelStore` (width default, then the
 * remembered manual choice). The card details column is forced closed below 1180 px (below
 * 1180 px + the log / chat width while that is open): no tab then, a card tap opens the dialog.
 * Compact landscape: the card details column only exists from
 * 1280 px and is always open there (no tab); log / chat use sheets instead. Only this component
 * subscribes to its open state, so a toggle renders nothing of the board. Above Full HD (from
 * 1921 px) both columns are pinned open without tabs (`useSidePanelsPinned`).
 */
export function SidePanel({
  side,
  forceOpen = false,
  tabIcon,
  tabLabel,
  testId,
  children,
}: {
  side: SidePanelSide;
  /** Compact landscape (details from 1280 px): always open, no tab. */
  forceOpen?: boolean;
  tabIcon: ReactNode;
  /** Accessible name of the pull tab, e.g. "Card details". */
  tabLabel: string;
  testId: string;
  children: ReactNode;
}) {
  const bodyId = useId();
  const chosen = useSidePanelOpen(side);
  const forcedHidden = useDetailsForcedHidden();
  const pinned = useSidePanelsPinned();
  const open = forceOpen || chosen;
  const tabShown = !pinned && (forceOpen || side !== 'details' || !forcedHidden);
  return (
    <div data-side-panel={side} data-open={open} data-testid={testId} className={WRAPPER[side]}>
      <div className={CLIP[side]}>
        <div id={bodyId} inert={!open} className={BODY[side]}>
          {children}
        </div>
      </div>
      {tabShown && (
        <PullTab
          edge={side === 'details' ? 'left' : 'right'}
          attached={open}
          aria-label={tabLabel}
          aria-expanded={open}
          aria-controls={bodyId}
          data-testid={`${testId}-tab`}
          onClick={() => sidePanelStore.set(side, !open)}
          className={TAB[side]}
        >
          {tabIcon}
        </PullTab>
      )}
    </div>
  );
}
