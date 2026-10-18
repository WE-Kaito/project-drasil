import { useId, useSyncExternalStore } from 'react';
import { showCardBackOnError } from '../../../data/sleeves';
import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { GlassDialog } from '../../atoms/GlassDialog';
import { CardDetails } from './CardDetails';
import { DetailsViewToggle } from './DetailsViewToggle';
import { lookupCard } from './shownCard';

const close = () => cardSelectionStore.setSelected(null);

/**
 * Below `md` there is no details column: tapping a card selects it and this dialog shows the
 * selected card with the same image/details toggle; closing clears the selection (divergence #5).
 */
export function CardDetailsDialog() {
  const narrow = useMediaQuery('(max-width: 767px)');
  const { selectedId, detailsView } = useSyncExternalStore(
    cardSelectionStore.subscribe,
    cardSelectionStore.getSnapshot,
  );
  const { data: index } = useCards();
  const card = narrow ? lookupCard(index, selectedId) : null;
  const nameId = useId();

  return (
    <GlassDialog open={card !== null} onClose={close} labelledBy={nameId} tone="dark">
      {card && (
        <div className="flex flex-col gap-2">
          <DetailsViewToggle view={detailsView} />
          {detailsView === 'image' ? (
            <>
              <h2 id={nameId} className="sr-only">
                {card.name}
              </h2>
              <img
                src={card.imgUrl}
                alt={card.name}
                onError={showCardBackOnError}
                className="aspect-[7/10] h-auto w-full rounded-[10px] drop-shadow-[0_0_3px_#060e18]"
              />
            </>
          ) : (
            <CardDetails card={card} nameId={nameId} />
          )}
        </div>
      )}
    </GlassDialog>
  );
}
