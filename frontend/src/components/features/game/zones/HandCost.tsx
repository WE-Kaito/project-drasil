import { resolveGameCard } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';

/**
 * Play / use cost of an own hand card in a circle in its top-left corner (human 2026-12-25): the
 * catalog card's `playCost` (a Digimon's or Tamer's play cost, an Option's use cost) at 16 px on a
 * dark blue-grey disc with a light gradient. Hidden for cards without a cost (Digi-Eggs, unknown
 * ids). The left corner is the part of a hand card that stays visible when the hand overlaps (a
 * card slides under its right neighbour). Rendered inside the card's box, so it moves and turns
 * with the card (hand arch, drag ghost opacity); the selector returns a number, so a hand card
 * re-renders only when its cost changes. Pure presentation: no pointer events.
 */
export function HandCost({ cardId }: { cardId: string }) {
  const cost = useGameStore((s) =>
    s.ctx ? (resolveGameCard(s.ctx, cardId)?.playCost ?? null) : null,
  );
  if (cost === null) return null;
  return (
    <span
      aria-hidden
      data-testid="hand-cost"
      className="pointer-events-none absolute top-[2px] left-[2px] z-10 flex size-[24px] items-center justify-center rounded-full border border-white/25 bg-[linear-gradient(160deg,#46546b_0%,#2a3445_55%,#1b2330_100%)] text-[16px] leading-none font-bold text-[ghostwhite] tabular-nums shadow-[0_1px_3px_rgba(0,0,0,0.6)] select-none"
    >
      {cost}
    </span>
  );
}
