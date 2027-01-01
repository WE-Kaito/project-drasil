import {
  allowedFormats as computeAllowedFormats,
  deckCard,
  groupStacks,
  isOverCopyLimit,
  sortDeck,
  sortStacks,
  type Card,
  type CardIndex,
  type DeckFormat,
} from '@drasil/shared';
import { useState } from 'react';
import { WindowCloseButton } from '../../../molecules/WindowCloseButton';
import { GlassWindow } from '../../../organisms/GlassWindow';
import { DeckSortButtons, type DeckSort } from './DeckSortButtons';
import { DeckStacks, type StacksEditing } from './DeckStacks';
import { DeckStatsBar } from './DeckStatsBar';

export interface DeckWindowProps {
  main: readonly string[];
  egg: readonly string[];
  index: CardIndex;
  /**
   * The deck's stored `allowedFormats` (server-computed) for the title bar's format icons. Left out
   * (editor: unsaved lists; starter decks; lobby dialog) they are computed here from the current
   * lists and the card set with the same pure `allowedFormats`.
   */
  allowedFormats?: readonly DeckFormat[];
  /** Deck editor: +/− per stack. */
  editing?: StacksEditing;
  /** Editor below md: the stacks as one horizontally scrolling row. */
  rowOnMobile?: boolean;
  /** `false` inside another glass layer. Default `true`. */
  blur?: boolean;
  /** Narrow window: the sort buttons wrap under the stats (see `GlassWindow`). Default `false`. */
  wrapControls?: boolean;
  /**
   * The window is a dialog of its own (the game lobby's deck list, human 2027-01-01): a red close
   * button right of the sort buttons, a gap apart.
   */
  onClose?: () => void;
  /** Sizes the window (e.g. `min-h-0 flex-1`); the stack area scrolls inside it. */
  className?: string;
}

/**
 * The deck window of the deck view / editor (old DeckSelection `DeckContainer`): stats bar and
 * sort buttons in the title bar, the stacks below. Sort is window-local and not persisted
 * (neutral = legacy order, divergence #13). Also, read-only, the game lobby's deck dialog itself.
 */
export function DeckWindow({
  main: mainIds,
  egg: eggIds,
  index,
  allowedFormats,
  editing,
  rowOnMobile = false,
  blur = true,
  wrapControls = false,
  onClose,
  className,
}: DeckWindowProps) {
  // Deck entry → card as the old deckbuilder loaded decks: exact unique number, else fallback.
  const main = mainIds.map((id) => deckCard(index, id));
  const egg = eggIds.map((id) => deckCard(index, id));
  const stacks = groupStacks(sortDeck([...egg, ...main]));
  const lists = { main: mainIds, egg: eggIds };
  const isWarned = (card: Card) => isOverCopyLimit(card, lists, index);
  const allowed = allowedFormats ?? computeAllowedFormats(lists, index);
  const [sort, setSort] = useState<DeckSort>({ key: null, dir: null });

  return (
    <GlassWindow
      data-testid="deck-window"
      blur={blur}
      wrapControls={wrapControls}
      className={className}
      title={<DeckStatsBar main={main} egg={egg} formats={{ ...lists, allowed }} />}
      controls={
        <>
          <DeckSortButtons sort={sort} onChange={setSort} />
          {onClose && <WindowCloseButton onClick={onClose} className="ml-3" />}
        </>
      }
    >
      <DeckStacks
        stacks={sortStacks(stacks, sort.key, sort.dir)}
        isWarned={isWarned}
        editing={editing}
        rowOnMobile={rowOnMobile}
      />
    </GlassWindow>
  );
}
