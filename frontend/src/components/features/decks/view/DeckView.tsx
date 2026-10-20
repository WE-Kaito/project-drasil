import {
  deckCard,
  groupStacks,
  isOverCopyLimit,
  sortDeck,
  sortStacks,
  type Card,
  type CardIndex,
} from '@drasil/shared';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { GlassWindow } from '../../../organisms/GlassWindow';
import { CardDetailsDialog } from '../../cards/CardDetailsDialog';
import { CardDetailsPanel } from '../../cards/CardDetailsPanel';
import { DeckSortButtons, type DeckSort } from './DeckSortButtons';
import { DeckStacks, type StacksEditing } from './DeckStacks';
import { DeckStatsBar } from './DeckStatsBar';

export interface DeckViewProps {
  main: readonly string[];
  egg: readonly string[];
  index: CardIndex;
  /** Deck editor: +/− per stack. */
  editing?: StacksEditing;
  /** Deck editor: third column (assets, search, results). */
  aside?: ReactNode;
}

/**
 * Card details column, deck window (stats bar, sort buttons, stacks) and, in the editor, a third
 * column. View only (no `aside`): the page never scrolls, the window fills its column. Editor
 * (divergence #20): from xl three columns that all fill the height. md..xl: one column without
 * page scroll: search form, results window, deck window (the two sharing the rest of the height
 * evenly), assets row at the bottom. Below md the same order, results and deck as one
 * horizontally scrolling row each; the page scrolls vertically if needed. Below xl the details
 * come from the dialog.
 */
export function DeckView({ main: mainIds, egg: eggIds, index, editing, aside }: DeckViewProps) {
  // Deck entry → card as the old deckbuilder loaded decks: exact unique number, else fallback.
  const main = mainIds.map((id) => deckCard(index, id));
  const egg = eggIds.map((id) => deckCard(index, id));
  const stacks = groupStacks(sortDeck([...egg, ...main]));
  const lists = { main: mainIds, egg: eggIds };
  const isWarned = (card: Card) => isOverCopyLimit(card, lists, index);
  // View-local, not persisted: neutral = legacy order (divergence #13).
  const [sort, setSort] = useState<DeckSort>({ key: null, dir: null });
  const editor = aside !== undefined;

  return (
    // View: max width 1412px = 8 desktop stack columns in the deck window: tiles 8·110 (100px card +
    // 2·4px padding + 2·1px border) + 7·10 gaps + 12 left padding + 8 scrollbar = 970 content, +
    // 2·6 frame + 2·1 border = 984 window; + 380 details + 16 gap + 2·16 padding = 1412. The editor
    // adds its 440px column and a 16px gap (1868px).
    // The page itself never scrolls in the view: in the shell's flex column (min-h-dvh) this main
    // takes exactly the remaining height (basis 0, min-h 0); the deck window fills its column down
    // to the bottom and its stack area scrolls inside; from md the details column fills the same
    // height. The editor does the same from xl.
    <main
      className={cn(
        'mx-auto flex w-full flex-1 flex-col gap-4 pt-4',
        editor
          ? 'max-w-[1868px] max-md:px-2 max-md:pb-4 md:min-h-0 md:basis-0 md:p-4 xl:grid xl:grid-cols-[380px_1fr_440px] xl:grid-rows-1'
          : 'min-h-0 max-w-[1412px] basis-0 md:grid md:grid-cols-[380px_1fr] md:grid-rows-1 md:p-4',
      )}
    >
      <CardDetailsPanel
        className={editor ? 'hidden min-h-0 xl:block xl:h-full' : 'hidden h-full min-h-0 md:block'}
      />
      <section
        aria-label="Deck"
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col',
          editor && 'max-xl:order-3 max-md:flex-none',
        )}
      >
        <GlassWindow
          data-testid="deck-window"
          className="min-h-0 flex-1"
          title={<DeckStatsBar main={main} egg={egg} />}
          controls={<DeckSortButtons sort={sort} onChange={setSort} />}
        >
          <DeckStacks
            stacks={sortStacks(stacks, sort.key, sort.dir)}
            isWarned={isWarned}
            editing={editing}
            rowOnMobile={editor}
          />
        </GlassWindow>
      </section>
      {editor && (
        <section
          aria-label="Card search"
          // Below xl the section dissolves (`contents`): search form (order 0), results (2), deck
          // (3), assets row at the bottom (4).
          className="flex min-w-0 flex-col gap-3 max-xl:contents xl:col-start-3 xl:row-start-1 xl:min-h-0"
        >
          {aside}
        </section>
      )}
      <CardDetailsDialog query={editor ? '(max-width: 1279px)' : undefined} />
    </main>
  );
}
