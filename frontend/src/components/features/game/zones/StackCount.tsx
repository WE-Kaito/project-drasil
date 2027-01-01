import { resolveGameCard } from '@drasil/shared';
import { cn } from '@/lib/utils';
import { useGameStore } from '../../../../state/gameStore';
import { CardColorFill } from '../../cards/CardColorFill';
import { textOnColors } from '../../cards/cardColors';
import { bannerEndColor } from './NameBanner';

/**
 * "+X" flush in the bottom-right corner of a battle-area / breeding stack's top card: black text
 * on silver-white, square top-right / bottom-left and rounded (5 px, the card's radius) top-left /
 * bottom-right corners (human 2026-11-15; before: a pill 2 px off the corner):
 * X = the cards under it in the stack (its sources; linked cards are beside the stack, not under
 * it, so they never count). Hidden at X = 0. Rendered inside the top card's box like `TopBadges`,
 * so it turns with the suspension tilt; a low layer over the card (`z-10`: over the ACE chip,
 * below the badge layer, human 2026-11-15; first version above it, divergence #127). Pure
 * presentation of a number the stack component already has. Not on the compact table: there the
 * count is a tab under the top card (`StackCountTab`).
 */
export function StackCount({ under }: { under: number }) {
  if (under <= 0) return null;
  return (
    <span
      aria-hidden
      data-testid="stack-count"
      className="pointer-events-none absolute right-0 bottom-0 z-10 rounded-tl-[5px] rounded-br-[5px] bg-[#e4e6ea] px-[2px] py-px text-[11px] leading-none font-bold text-black tabular-nums select-none min-[768px]:text-[12px] compact:hidden"
    >
      +{under}
    </span>
  );
}

/**
 * Compact only (human 2027-01-02): the "+X" of a stack as a tab on the first card under the top
 * card, at the right end of the strip that peeks out below it, so it hangs directly under the top
 * card's name banner instead of covering the name. In the banner's colour (`bannerEndColor`: the
 * colour the banner ends in at the right), white or black digits by contrast; silver-white as on
 * the desktop when the top card has no banner (face down, unknown card). Rendered inside that
 * lower card's box (`cardId` / `faceUp` are the top card's): no layer of its own, so the top card
 * paints over it; `.stack-count-tab` in game.css places it by the stack's fan step.
 */
export function StackCountTab({
  under,
  cardId,
  faceUp,
}: {
  under: number;
  cardId: string;
  faceUp: boolean;
}) {
  const color = useGameStore((s) =>
    faceUp && s.ctx ? bannerEndColor(resolveGameCard(s.ctx, cardId)) : '',
  );
  if (under <= 0) return null;
  return (
    <span
      aria-hidden
      data-testid="stack-count-tab"
      data-color={color || undefined}
      className={cn(
        'stack-count-tab pointer-events-none absolute right-0 hidden overflow-hidden rounded-bl-[5px] rounded-br-[5px] px-[2px] py-px text-[11px] leading-none font-bold tabular-nums select-none compact:block',
        color ? textOnColors(color) : 'bg-[#e4e6ea] text-black',
      )}
    >
      {color && <CardColorFill colors={color} />}
      <span className="relative">+{under}</span>
    </span>
  );
}
