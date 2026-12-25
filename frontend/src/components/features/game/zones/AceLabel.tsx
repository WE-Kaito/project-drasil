import { resolveGameCard } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { aceOverflow } from '../../../../state/topCardInfo';

/**
 * The ACE (Overflow) chip of a face-up battle-area / breeding card, on every card of a stack, not
 * only the top (human 2026-11-15, divergence #131): only the overflow ("-4") in the ACE font on
 * the card details' brushed metal (`ace-metal`), flush in the card's top-left corner (human
 * 2026-12-25; before: "ACE-4" on black in the bottom-left corner, with the level badge moved up).
 * Top-left and bottom-right corners take the card's 5 px radius, the other two stay square. A
 * static white rim and glow make it stand out (box-shadow only: no animation, no filter). A low
 * layer: every badge of `TopBadges` paints over it. The selector returns a string, so the card
 * only re-renders when its label changes.
 */
export function AceLabel({ cardId }: { cardId: string }) {
  const ace = useGameStore((s) => (s.ctx ? aceOverflow(resolveGameCard(s.ctx, cardId)) : null));
  if (!ace) return null;
  return (
    <span
      data-testid="badge-ace"
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-[6] flex rounded-tl-[5px] rounded-br-[5px] ace-metal px-[3px] pt-[3px] pb-[2px] leading-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.4),inset_0_1px_3px_rgba(255,255,255,0.35),0_0_2px_rgba(255,255,255,0.9),0_0_7px_rgba(255,255,255,0.55)] select-none"
    >
      <span className="bg-[linear-gradient(320deg,#ffffff,#aab2bc)] bg-clip-text font-sakana text-[14px] leading-none text-transparent [text-shadow:none]">
        {ace}
      </span>
    </span>
  );
}
