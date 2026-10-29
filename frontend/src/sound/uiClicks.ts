/**
 * Rule 6 (human 2026-10-29): every button click outside the board plays `button-press-new` (human 2026-10-29; first `button-click`). One
 * delegated `click` listener on `document`, instead of a call per component. It classifies the
 * target in the capture phase (before a handler can unmount it, e.g. a dialog's close button)
 * and plays in a task after the click's handlers ran (a microtask would run between listeners), so a toggle that just turned SFX on
 * is heard and one that turned them off is not.
 *
 * Counted: `button`, button-like `input`s, `[role=button|option|tab|switch|menuitem]` and links
 * (`a[href]`: header, home tiles), unless disabled. Ignored: anything inside the board
 * (`.game-board`, its scoped dialogs included) or a board menu portalled elsewhere
 * (`[data-scope="board"]`) — board controls keep their action sounds — and controls marked
 * `data-sfx` (they play their own mapped sound, e.g. deck open → draw-card, deck editor ± →
 * place-card / trash-card), so nothing sounds twice.
 */
import { playSfx } from './sfx';

export const UI_CLICK_SELECTOR = [
  'button',
  'input[type="button"]',
  'input[type="submit"]',
  'input[type="reset"]',
  '[role="button"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="menuitem"]',
  'a[href]',
].join(', ');

const BOARD_SELECTOR = '.game-board, [data-scope="board"]';

export function installUiClickSfx(doc: Document = document): () => void {
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest<HTMLElement>(UI_CLICK_SELECTOR);
    if (!control) return;
    if (control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true') return;
    if (control.closest(BOARD_SELECTOR) || control.closest('[data-sfx]')) return;
    setTimeout(() => playSfx('button-press-new'), 0);
  };
  doc.addEventListener('click', onClick, true);
  return () => doc.removeEventListener('click', onClick, true);
}
