import { useEffect, type KeyboardEvent, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal sheet / drawer focus and keyboard fit (`GlassSheet`, `GlassDrawer`): while `open`, focus
 * moves in (an element with `data-autofocus` first) and returns on close; `visualViewport` writes
 * the visible viewport onto the element as CSS variables (direct style writes, no React state):
 * `--vvt` its top in the layout viewport (iOS pans the visual viewport when an input is focused),
 * `--vvh` its height and `--kb` the layout viewport below it (the on-screen keyboard, where the
 * layout viewport does not resize: iOS Safari, Android Chrome's default `resizes-visual`).
 */
export function useSheetFocus(ref: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    const first =
      el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus({ preventScroll: true });
    const vv = window.visualViewport;
    const fit = () => {
      const visible = vv ? vv.height : window.innerHeight;
      const keyboard = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      el.style.setProperty('--kb', `${Math.round(keyboard)}px`);
      el.style.setProperty('--vvt', `${Math.round(vv ? vv.offsetTop : 0)}px`);
      el.style.setProperty('--vvh', `${Math.round(visible)}px`);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    // The document must not scroll under the sheet (the game page locks it, but a focused field
    // can still make a browser scroll the layout viewport): snap it back. The visual viewport's
    // own pan (iOS) is followed through `--vvt` instead.
    const pin = () => {
      const root = document.scrollingElement;
      if (root && (root.scrollTop !== 0 || root.scrollLeft !== 0)) window.scrollTo(0, 0);
    };
    window.addEventListener('scroll', pin, { passive: true });
    return () => {
      window.removeEventListener('scroll', pin);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [ref, open]);
}

/** Escape calls `onClose`; Tab / Shift+Tab cycle inside the sheet. */
export function sheetKeyDown(event: KeyboardEvent<HTMLElement>, onClose: () => void) {
  if (event.key === 'Escape') {
    event.stopPropagation();
    onClose();
    return;
  }
  if (event.key !== 'Tab') return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (items.length === 0) return;
  const first = items[0]!;
  const last = items.at(-1)!;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}
