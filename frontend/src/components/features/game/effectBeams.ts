import type { GameState, Highlight } from '@drasil/shared';
import { useEffect } from 'react';
import { cardRegistry } from '../../../state/cardRegistry';
import { useGameStore } from '../../../state/gameStore';

/**
 * Uids whose card shows the effect beam: one per `effect` highlight. A main-stack card beams on
 * its stack's top card (the old glow lit the whole stack; only the top card is fully visible), a
 * linked card and any other card (hand, reveal, security, either seat) on itself.
 */
export function effectBeamUids(game: GameState): Set<string> {
  const out = new Set<string>();
  for (const h of game.highlights) if (h.kind === 'effect') out.add(beamUidOf(game, h.cardId));
  return out;
}

/** The uid whose card carries the beam for a highlight on `cardId` (its stack's top card). */
function beamUidOf(game: GameState, cardId: string): string {
  for (const p of game.players) {
    const stacks = p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;
    const stack = stacks.find((s) => s.cards.some((c) => c.uid === cardId));
    if (stack) return stack.cards.at(-1)!.uid;
  }
  return cardId;
}

/**
 * Restarts the CSS animation that `attr` drives on `el` from its first frame: the attribute goes
 * off, one style flush lets the animation (also one on a pseudo-element, or one that already
 * finished) end, and it goes back on with the same value. No React render.
 */
export function restartAttributeAnimation(el: Element, attr: string) {
  const value = el.getAttribute(attr);
  if (value === null) return;
  el.removeAttribute(attr);
  void getComputedStyle(el).animationName;
  void getComputedStyle(el, '::after').animationName;
  el.setAttribute(attr, value);
}

/**
 * Effect beam (human 2026-10-26): a light-blue beam running around the highlighted card's border
 * while its `effect` highlight lasts. Outside React: the hook subscribes to the store and the card
 * registry and toggles `data-effect-beam` on the registered card image's wrapper (its parent, the
 * same box, which carries the card's rotation / tilt); the beam itself is pure CSS on that
 * wrapper's pseudo-elements (`game.css`). No component renders, so no `Card` commits.
 *
 * Re-triggers: every `addHighlight` puts a new `Highlight` object into the state (the relay also
 * restarts its clear timer). A new effect highlight whose card already beams restarts the beam; a
 * new target highlight restarts the stack glow (`data-highlight`, set by `StackView`) of the
 * card's stack, which may already be lit or finished its three pulses.
 */
export function useEffectBeams() {
  useEffect(() => {
    let marked = new Set<HTMLElement>();
    let seen = new Set<Highlight>(useGameStore.getState().game.highlights);
    let frame = 0;
    const apply = () => {
      frame = 0;
      const game = useGameStore.getState().game;
      const next = new Set<HTMLElement>();
      for (const uid of effectBeamUids(game)) {
        const host = cardRegistry.get(uid)?.parentElement;
        if (host) next.add(host);
      }
      for (const el of marked) if (!next.has(el)) delete el.dataset.effectBeam;
      // A static wrapper (opponent stack cards) becomes the pseudo-elements' containing block.
      for (const el of next)
        if (!marked.has(el))
          el.dataset.effectBeam = getComputedStyle(el).position === 'static' ? 'static' : '';
      for (const h of game.highlights) {
        if (seen.has(h)) continue;
        if (h.kind === 'effect') {
          const host = cardRegistry.get(beamUidOf(game, h.cardId))?.parentElement;
          if (host && marked.has(host)) restartAttributeAnimation(host, 'data-effect-beam');
        } else {
          const stack = cardRegistry.get(h.cardId)?.closest('[data-highlight]');
          if (stack) restartAttributeAnimation(stack, 'data-highlight');
        }
      }
      seen = new Set(game.highlights);
      marked = next;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    const offStore = useGameStore.subscribe((s, prev) => {
      if (s.game !== prev.game) schedule();
    });
    const offRegistry = cardRegistry.subscribe(schedule);
    return () => {
      cancelAnimationFrame(frame);
      offStore();
      offRegistry();
      for (const el of marked) delete el.dataset.effectBeam;
    };
  }, []);
}
