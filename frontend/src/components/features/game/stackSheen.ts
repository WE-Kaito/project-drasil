import type { GameState } from '@drasil/shared';
import { cardRegistry } from '../../../state/cardRegistry';
import { placedOnTop } from './stackSheenModel';

/**
 * Stack sheen (human 2027-01-01): when a card is placed on top of a stack in the battle area or
 * the breeding area, a very faint white shimmer runs over that card once, bottom to top, in
 * `STACK_SHEEN_MS`. Both seats' stacks, for every viewer.
 *
 * Like the card flights, derived from the applied action stream (`useGameRelay.applyIncoming`)
 * and outside React: a `.stack-sheen` element (game.css) is appended to the card's box
 * (`.stack-card`, found through `cardRegistry`) and removed when its animation is over. An element
 * of its own, not a pseudo-element of the box: those belong to the effect beam (`effectBeams.ts`).
 * No React state, no card re-render. Snapshots (join / reload / resync) bypass `applyIncoming`, so
 * nothing shimmers then. Never under reduced motion.
 */
export const STACK_SHEEN_MS = 250;

function shimmer(uid: string) {
  const box = cardRegistry.get(uid)?.closest<HTMLElement>('.stack-card');
  if (!box) return;
  // A shimmer still running on this box starts over.
  box.querySelector(':scope > .stack-sheen')?.remove();
  const sheen = document.createElement('span');
  sheen.className = 'stack-sheen';
  sheen.dataset.testid = 'stack-sheen';
  sheen.setAttribute('aria-hidden', 'true');
  box.append(sheen);
  const done = () => sheen.remove();
  sheen.addEventListener('animationend', done, { once: true });
  // Safety net: a hidden tab may never finish the animation.
  setTimeout(done, STACK_SHEEN_MS + 800);
}

/** After the store took the action; the shimmer starts in the next frame, on the committed card. */
export function captureStackSheen(prev: GameState, next: GameState) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const placed = placedOnTop(prev, next);
  if (placed.length > 0) requestAnimationFrame(() => placed.forEach(shimmer));
}
