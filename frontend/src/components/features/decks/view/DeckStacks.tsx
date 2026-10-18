import type { Stack } from '@drasil/shared';
import { DeckStack } from './DeckStack';

/**
 * Stack area (old DeckSelection `DeckContainer`): eggs and main deck in one sorted flow with its own
 * vertical scroll. The old framed box recoloured in pale baby pink (2px border, faint tint, no glow,
 * not glass; divergence #9), with the stats bar as its header at the same width; each stack is its
 * own glass tile. Below md it fills the remaining screen height and scrolls internally.
 */
export function DeckStacks({ stacks }: { stacks: readonly Stack[] }) {
  return (
    <div
      data-testid="deck-stacks"
      className="deck-stacks-scroll flex max-h-[calc(100vh-250px)] w-full rounded-b-[12px] border-2 border-[rgba(255,214,231,0.35)] max-md:min-h-0 max-md:max-h-none max-md:flex-1 max-md:rounded-none max-md:border-x-0 max-md:border-b-0 bg-[rgba(255,214,231,0.06)] flex-row flex-wrap place-content-start justify-start gap-[10px] overflow-x-hidden overflow-y-auto pt-[8px] pb-[10px] pl-[12px] font-awsum"
    >
      {stacks.map((stack) => (
        <DeckStack key={stack.key} stack={stack} />
      ))}
      {/* TODO(editor): sounds place-card/trash-card */}
    </div>
  );
}
