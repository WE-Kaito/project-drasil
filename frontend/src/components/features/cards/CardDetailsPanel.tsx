import { useSyncExternalStore } from 'react';
import { showCardBackOnError } from '../../../data/sleeves';
import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { CardDetails } from './CardDetails';
import { lookupCard, shownCard } from './shownCard';
import { SplitColumn } from './SplitColumn';

/**
 * Desktop details column (old Deckbuilder details container) for the hovered, else selected card:
 * the big image on top and the details text below at the same time, two panes in one GlassWindow
 * split by a draggable frame band (divergence #12, ADR-033; the image/details toggle of #8 is
 * mobile-only now). With nothing hovered or selected both panes stay empty (divergence #10); the
 * card back appears only when a card image fails to load. The only subscriber of the selection
 * store on desktop.
 */
export function CardDetailsPanel({
  className,
  cardsEnabled = true,
}: {
  className?: string;
  /** False until card data may be fetched (the training board before a deck is picked). */
  cardsEnabled?: boolean;
}) {
  const { hoveredId, selectedId } = useSyncExternalStore(
    cardSelectionStore.subscribe,
    cardSelectionStore.getSnapshot,
  );
  const { data: index } = useCards({ enabled: cardsEnabled });
  const hover = lookupCard(index, hoveredId);
  const selected = lookupCard(index, selectedId);
  const card = shownCard(hover, selected);
  const alt = hover?.name ?? (!hover ? (selected?.name ?? 'Card') : 'Card');

  return (
    // The grid reserves the column's width, so the deck does not move when a card is hovered.
    <aside aria-label="Card details" className={className}>
      <SplitColumn
        top={
          card && (
            <img
              src={card.imgUrl}
              alt={alt}
              onError={showCardBackOnError}
              className="max-h-full max-w-full rounded-[10px] object-contain drop-shadow-[0_0_3px_#060e18]"
            />
          )
        }
        bottom={card && <CardDetails card={card} />}
      />
    </aside>
  );
}
