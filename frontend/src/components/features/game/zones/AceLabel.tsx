import { resolveGameCard } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { aceLabel } from '../../../../state/topCardInfo';

/**
 * The "ACE-n" (Overflow) label of a face-up battle-area / breeding card, on every card of a stack,
 * not only the top (human 2026-11-15, divergence #131): flush in the card's bottom-left corner on
 * black, 2 px padding; the bottom-left and top-right corners take the card's 5 px radius, top left
 * and bottom right stay square. The selector returns a string, so the card only re-renders when
 * its label changes.
 */
export function AceLabel({ cardId }: { cardId: string }) {
  const ace = useGameStore((s) => (s.ctx ? aceLabel(resolveGameCard(s.ctx, cardId)) : null));
  if (!ace) return null;
  return (
    <span
      data-testid="badge-ace"
      aria-hidden
      className="pointer-events-none absolute bottom-0 left-0 z-20 flex rounded-tr-[5px] rounded-bl-[5px] bg-black p-[2px] pr-[3px] leading-none select-none"
    >
      <span className="bg-[linear-gradient(320deg,#dedede,#8f8f8f)] bg-clip-text font-sakana text-[14px] leading-none text-transparent">
        {ace}
      </span>
    </span>
  );
}
