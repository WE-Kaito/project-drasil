import { useEffect, useRef, useState, type TransitionEvent } from 'react';
import { cardRegistry } from '../../../../state/cardRegistry';
import { useCompact } from '../../../../state/compact';
import { hoverStore } from '../../../../state/hoverStore';

/** Anything open above the board; closed sheets and drawers stay mounted, but inert. */
const OPEN_OVERLAY = ['[role="dialog"]', '[role="menu"]', '[role="listbox"]', 'dialog[open]']
  .map((s) => `${s}:not([inert], [inert] *)`)
  .join(',');

/** The hand leaves presses and Escape to an open overlay (its own layer first) and to a drag. */
const inputTaken = () =>
  hoverStore.getSnapshot().dragging || document.querySelector(OPEN_OVERLAY) !== null;

const inHand = (node: EventTarget | null) =>
  node instanceof Element && node.closest('[data-extended]') !== null;

/**
 * The own compact hand's two states (human 2026-12-25): collapsed to a peek, or extended by a tap
 * on it or by keyboard focus on one of its cards. Local UI state, always collapsed outside compact
 * and while `unavailable` (empty hand, mulligan). While extended, a press outside its cards
 * collapses it: listeners only, no catcher layer, so the same press reaches the board. The zone
 * itself takes no pointers then (`Hand`), only its cards do, so "outside" is every press beside
 * the row. Escape collapses it too. Spread `handlers` on the hand zone (`data-extended`).
 */
export function useExtendedHand(unavailable: boolean) {
  const compact = useCompact();
  const [extended, setExtended] = useState(false);
  if (extended && (unavailable || !compact)) setExtended(false);
  // The opening tap must start on the collapsed hand: the click of the very press that collapsed
  // it may land on the zone, which takes pointers again by then.
  const armed = useRef(false);

  useEffect(() => {
    // The cards change place without re-registering: arrows aimed at them follow (also below).
    cardRegistry.moved();
    if (!extended) return;
    const collapse = () => {
      armed.current = false;
      const focused = document.activeElement;
      // No focus on a hidden card (a returning focus would extend the hand again).
      if (focused instanceof HTMLElement && inHand(focused)) focused.blur();
      setExtended(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!inHand(event.target) && !inputTaken()) collapse();
    };
    // On the document: the Escape a long press sends to cancel a pending drag (`useContextMenu`)
    // goes to the window only and must not collapse the hand.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !inputTaken()) collapse();
    };
    // Capture: an overlay that closes on this very event is still open here.
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [extended]);

  const extend = () => {
    if (compact && !unavailable) setExtended(true);
  };
  return {
    extended,
    handlers: {
      onPointerDown: () => {
        armed.current = !extended;
      },
      onClick: () => {
        if (armed.current) extend();
        armed.current = false;
      },
      onFocus: extend,
      // the row's own rise / fall only, not its cards' hover transitions
      onTransitionEnd: (event: TransitionEvent) => {
        if (event.target === event.currentTarget) cardRegistry.moved();
      },
    },
  };
}
