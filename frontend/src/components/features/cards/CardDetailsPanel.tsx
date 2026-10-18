import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { showCardBackOnError } from '../../../data/sleeves';
import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { CardDetails } from './CardDetails';
import { DetailsViewToggle } from './DetailsViewToggle';
import { lookupCard, shownCard } from './shownCard';

/**
 * Details column (old Deckbuilder details container) for the hovered, else selected card. A toggle
 * switches between the big image and the details text (divergence #8). With nothing hovered or
 * selected the column renders nothing, not even the toggle (divergence #10); the card back appears
 * only when a card image fails to load. The only subscriber of the selection store on desktop.
 */
export function CardDetailsPanel({ className }: { className?: string }) {
  const { hoveredId, selectedId, detailsView } = useSyncExternalStore(
    cardSelectionStore.subscribe,
    cardSelectionStore.getSnapshot,
  );
  const { data: index } = useCards();
  const hover = lookupCard(index, hoveredId);
  const selected = lookupCard(index, selectedId);
  const card = shownCard(hover, selected);
  const alt = hover?.name ?? (!hover ? (selected?.name ?? 'Card') : 'Card');

  return (
    // Nothing hovered or selected: the column stays (the grid reserves its width) but is empty.
    <aside aria-label="Card details" className={cn('flex flex-col gap-2', className)}>
      {card && (
        <>
          <DetailsViewToggle view={detailsView} />
          {detailsView === 'image' ? (
            <img
              src={card.imgUrl}
              alt={alt}
              onError={showCardBackOnError}
              className="aspect-[7/10] h-auto w-full rounded-[10px] drop-shadow-[0_0_3px_#060e18]"
            />
          ) : (
            <CardDetails card={card} />
          )}
        </>
      )}
    </aside>
  );
}
