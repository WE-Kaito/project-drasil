import type { GameState } from '@drasil/shared';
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
  for (const h of game.highlights) {
    if (h.kind !== 'effect') continue;
    let uid = h.cardId;
    for (const p of game.players) {
      const stacks = p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;
      const stack = stacks.find((s) => s.cards.some((c) => c.uid === h.cardId));
      if (stack) uid = stack.cards.at(-1)!.uid;
    }
    out.add(uid);
  }
  return out;
}

/**
 * Effect beam (human 2026-10-26): a light-blue beam running around the highlighted card's border
 * while its `effect` highlight lasts. Outside React: the hook subscribes to the store and the card
 * registry and toggles `data-effect-beam` on the registered card image's wrapper (its parent, the
 * same box, which carries the card's rotation / tilt); the beam itself is pure CSS on that
 * wrapper's pseudo-elements (`game.css`). No component renders, so no `Card` commits.
 */
export function useEffectBeams() {
  useEffect(() => {
    let marked = new Set<HTMLElement>();
    let frame = 0;
    const apply = () => {
      frame = 0;
      const next = new Set<HTMLElement>();
      for (const uid of effectBeamUids(useGameStore.getState().game)) {
        const host = cardRegistry.get(uid)?.parentElement;
        if (host) next.add(host);
      }
      for (const el of marked) if (!next.has(el)) delete el.dataset.effectBeam;
      // A static wrapper (opponent stack cards) becomes the pseudo-elements' containing block.
      for (const el of next)
        if (!marked.has(el))
          el.dataset.effectBeam = getComputedStyle(el).position === 'static' ? 'static' : '';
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
