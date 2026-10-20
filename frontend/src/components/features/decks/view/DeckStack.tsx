import type { Stack } from '@drasil/shared';
import { GlassTile } from '../../../atoms/GlassTile';
import { StackCard } from './StackCard';

// Copy i sits 5·i px above the front card and behind it, same x. The fan box has 4px padding plus
// 15px extra on top for three copies; the front card is in flow at the bottom.
const COPY_POSITIONS = [
  'relative z-[4]',
  'absolute top-[14px] left-[4px] z-[3]',
  'absolute top-[9px] left-[4px] z-[2]',
  'absolute top-[4px] left-[4px] z-[1]',
];

/**
 * One stack of identical cards: a small glass tile (`GlassTile`, no framer-motion) that just frames four fanned cards (front card
 * at the bottom edge, up to three copies 5px higher each behind it; copies beyond 4 are not drawn),
 * the copy count in a glass pill attached flush to the tile's bottom edge (yellow above 4). Every panel has the same size (divergence #9).
 */
export function DeckStack({ stack }: { stack: Stack }) {
  const shown = Math.min(stack.count, 4);
  return (
    <div data-testid="deck-stack" data-card={stack.key} className="flex h-fit flex-col">
      <GlassTile data-testid="stack-fan" className="rounded-b-none p-[4px] pt-[19px]">
        {COPY_POSITIONS.slice(0, shown).map((position, i) => (
          <div key={i} data-copy={i} className={position}>
            <StackCard card={stack.card} />
          </div>
        ))}
      </GlassTile>
      <GlassTile
        data-testid="stack-pill"
        className="-mt-px flex h-[27px] items-center pb-px justify-center gap-[5px] rounded-t-none rounded-b-lg text-[18px] text-[ghostwhite] [text-shadow:0_0_2px_black]"
      >
        {/* TODO(editor): StackPlusMinus (− left, + right; justify-between) */}
        <span
          data-testid="stack-count"
          className={`translate-y-[1px] ${stack.count > 4 ? 'text-[#ffcf00]' : ''}`}
        >
          {stack.count}
        </span>
      </GlassTile>
    </div>
  );
}
