/**
 * "+X" flush in the bottom-right corner of a battle-area / breeding stack's top card: black text
 * on silver-white, square top-right / bottom-left and rounded (5 px, the card's radius) top-left /
 * bottom-right corners, like the ACE label mirrored (human 2026-11-15; before: a pill 2 px off the corner):
 * X = the cards under it in the stack (its sources; linked cards are beside the stack, not under
 * it, so they never count). Hidden at X = 0. Rendered inside the top card's box like `TopBadges`,
 * so it turns with the suspension tilt; the lowest layer over the card (`z-10`, below the badge
 * layer and the ACE label, human 2026-11-15; first version above them, divergence #127). Pure presentation of a number the stack component already has.
 */
export function StackCount({ under }: { under: number }) {
  if (under <= 0) return null;
  return (
    <span
      aria-hidden
      data-testid="stack-count"
      className="pointer-events-none absolute right-0 bottom-0 z-10 rounded-tl-[5px] rounded-br-[5px] bg-[#e4e6ea] px-[2px] py-px text-[11px] leading-none font-bold text-black tabular-nums select-none min-[768px]:text-[12px] compact:text-[11px]"
    >
      +{under}
    </span>
  );
}
