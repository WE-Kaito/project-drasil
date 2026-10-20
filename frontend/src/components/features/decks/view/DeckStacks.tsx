import type { Stack } from '@drasil/shared';
import { DeckStack } from './DeckStack';

/**
 * Stack area (old DeckSelection `DeckContainer`): eggs and main deck in one flow, the content of
 * the deck window (divergence #13). It fills the window's content area and scrolls internally;
 * each stack is its own tint-only glass tile.
 */
export function DeckStacks({ stacks }: { stacks: readonly Stack[] }) {
  return (
    <div
      data-testid="deck-stacks"
      className="deck-stacks-scroll flex min-h-0 w-full flex-1 flex-row flex-wrap place-content-start justify-start gap-[10px] overflow-x-hidden overflow-y-auto pt-[8px] pb-[10px] pl-[12px] font-awsum max-md:pl-[6px]"
    >
      {stacks.map((stack) => (
        <DeckStack key={stack.key} stack={stack} />
      ))}
      {/* TODO(editor): sounds place-card/trash-card */}
    </div>
  );
}
