import type { Card, Stack } from '@drasil/shared';
import { cn } from '@/lib/utils';
import { DeckStack } from './DeckStack';

/** Per-stack editing hooks of the deck editor. */
export interface StacksEditing {
  canAdd: (card: Card) => boolean;
  onAdd: (card: Card) => void;
  onRemove: (id: string) => void;
}

/**
 * Stack area (old DeckSelection `DeckContainer`): eggs and main deck in one flow, the content of
 * the deck window (divergence #13). It fills the window's content area and scrolls internally;
 * each stack is its own tint-only glass tile. `isWarned` marks stacks over the copy limit.
 */
export function DeckStacks({
  stacks,
  isWarned,
  editing,
  rowOnMobile = false,
}: {
  stacks: readonly Stack[];
  isWarned: (card: Card) => boolean;
  editing?: StacksEditing;
  /** Editor below md: one row, scrolled horizontally. */
  rowOnMobile?: boolean;
}) {
  return (
    <div
      data-testid="deck-stacks"
      className={cn(
        'deck-stacks-scroll flex min-h-0 w-full flex-1 flex-row flex-wrap place-content-start justify-start gap-[10px] overflow-x-hidden overflow-y-auto pt-[8px] pb-[10px] pl-[12px] font-awsum max-md:pl-[6px]',
        rowOnMobile &&
          'max-md:min-h-[150px] max-md:snap-x max-md:flex-nowrap max-md:overflow-x-auto max-md:overflow-y-hidden max-md:overscroll-x-contain max-md:pr-[6px]',
      )}
    >
      {stacks.map((stack) => (
        <DeckStack
          key={stack.key}
          stack={stack}
          warn={isWarned(stack.card)}
          editing={
            editing && {
              canAdd: editing.canAdd(stack.card),
              onAdd: () => editing.onAdd(stack.card),
              onRemove: () => editing.onRemove(stack.key),
            }
          }
        />
      ))}
      {/* Sounds (place-card / trash-card) are deferred with the sound feature. */}
    </div>
  );
}
