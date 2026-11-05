import type { CardInstance, GameState, Seat } from '@drasil/shared';
import { useLayoutEffect, type RefObject } from 'react';

/**
 * Security slide (human 2026-11-05, divergence #85): when the top security card leaves (a security
 * reveal, or the top card moved anywhere else), the cards under it slowly slide from their old
 * places to the new ones, so the stack reads as "the top card was taken off". A FLIP on the zone's
 * slots, outside React state:
 *
 * - First: `captureSecuritySlide` runs in the relay's `applyIncoming`, right after the action was
 *   applied to the store but before React committed it (store updates commit in a microtask), so
 *   the DOM still shows the old stack. It reads the positions of the remaining cards.
 * - Last / Invert / Play: `useSecuritySlide` (a layout effect of the security zone, after the
 *   commit, before paint) reads the new positions and plays a WAAPI translate → none on each slot.
 *
 * Derived from the applied action stream (like the reveal flight), so the actor, the opponent and
 * spectators see it; snapshots (join / reload / resync) bypass `applyIncoming`, so they never
 * slide. Never under reduced motion.
 *
 * Timing: the revealed card leaves the stack at once (it flips big in the board centre), the gap
 * stays for `SLIDE_DELAY_MS`, then the stack closes up within `SLIDE_MS` — finished well inside
 * the security flip (1 s), before the card flies into the reveal overlay.
 */
export const SLIDE_DELAY_MS = 150;
export const SLIDE_MS = 500;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SLIDE_ID = 'security-slide';

type Side = 'own' | 'opp';

/** Captured "first" positions of the remaining cards, per side, until that zone's next commit. */
const pending = new Map<Side, Map<string, Pos>>();

/** The slots of one side's security column (`data-security-zone` on the column). */
function slots(side: Side): HTMLElement[] {
  const zone = document.querySelector(`[data-security-zone="${side}"]`);
  return zone ? [...zone.querySelectorAll<HTMLElement>('[data-security-uid]')] : [];
}

interface Pos {
  x: number;
  y: number;
}

/**
 * Where a slot's card (the turned card box: what the eye follows) lies in layout coordinates: the
 * `offsetLeft` / `offsetTop` chain, which ignores transforms. Not `getBoundingClientRect`: the
 * board is tilted in 3D (`tableTilt`), so screen deltas are projected and would not be the local
 * translation that puts a card back (off by a few px). `moving` adds a slide still running.
 */
function cardPos(slot: HTMLElement, moving: boolean): Pos {
  let x = 0;
  let y = 0;
  for (let el: HTMLElement | null = (slot.firstElementChild as HTMLElement | null) ?? slot; el;) {
    x += el.offsetLeft;
    y += el.offsetTop;
    el = el.offsetParent as HTMLElement | null;
  }
  if (moving && slot.getAnimations().some((a) => a.id === SLIDE_ID)) {
    const m = new DOMMatrixReadOnly(getComputedStyle(slot).transform);
    x += m.m41;
    y += m.m42;
  }
  return { x, y };
}

/** The rest of `before` after its top card left, in the same order (nothing else changed). */
function topRemoved(before: readonly CardInstance[], after: readonly CardInstance[]): boolean {
  if (after === before || after.length === 0 || after.length !== before.length - 1) return false;
  return after.every((c, i) => c.uid === before[i + 1]!.uid);
}

/** First: the old positions of the cards under a top security card that just left. */
export function captureSecuritySlide(prev: GameState, next: GameState, viewer: Seat) {
  for (const owner of [viewer, viewer === 0 ? 1 : 0] as const) {
    if (!topRemoved(prev.players[owner].security, next.players[owner].security)) continue;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const side: Side = owner === viewer ? 'own' : 'opp';
    const removed = prev.players[owner].security[0]!.uid;
    const els = slots(side);
    // Already committed (no old DOM to measure from): no slide rather than a wrong one.
    if (!els.some((el) => el.dataset.securityUid === removed)) continue;
    const first = new Map<string, Pos>();
    for (const el of els)
      if (el.dataset.securityUid !== removed) first.set(el.dataset.securityUid!, cardPos(el, true));
    pending.set(side, first);
  }
}

/**
 * Last / Invert / Play for one side's security column (`zone`: the element carrying
 * `data-security-zone`). Runs after every commit of `security`; only a captured slide plays.
 */
export function useSecuritySlide(
  side: Side,
  zone: RefObject<HTMLElement | null>,
  security: readonly CardInstance[],
) {
  useLayoutEffect(() => {
    const first = pending.get(side);
    if (!first) return;
    pending.delete(side);
    const el = zone.current;
    if (!el || security.length === 0) return;
    for (const slot of el.querySelectorAll<HTMLElement>('[data-security-uid]')) {
      const from = first.get(slot.dataset.securityUid!);
      if (!from) continue;
      // A slide still running (two quick reveals): continue from where the card is now.
      for (const a of slot.getAnimations()) if (a.id === SLIDE_ID) a.cancel();
      const to = cardPos(slot, false);
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const anim = slot.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: SLIDE_MS, delay: SLIDE_DELAY_MS, easing: SLIDE_EASING, fill: 'backwards' },
      );
      anim.id = SLIDE_ID;
    }
  }, [side, zone, security]);
}
