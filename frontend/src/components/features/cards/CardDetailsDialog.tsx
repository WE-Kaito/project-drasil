import { useId, useSyncExternalStore } from 'react';
import { showCardBackOnError } from '../../../data/sleeves';
import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { useStackDetails } from '../../../state/useStackDetails';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { GlassDialog } from '../../atoms/GlassDialog';
import { CardDetails } from './CardDetails';
import { DetailsViewToggle } from './DetailsViewToggle';
import { lookupCard } from './shownCard';

const close = () => cardSelectionStore.setSelected(null);

/**
 * Below `md` (or the given media `query`; the deck editor uses it below xl) there is no details column: tapping a card selects it and this dialog shows the
 * selected card with the image/details toggle in its top row; closing clears the selection
 * (divergence #5). Both views share one fixed box, so toggling never resizes the dialog.
 */
export function CardDetailsDialog({
  query = '(max-width: 767px)',
  cardsEnabled = true,
  container,
  suppress = false,
}: {
  query?: string;
  /** False until card data may be fetched (the training board before a deck is picked). */
  cardsEnabled?: boolean;
  /** Scope to this element (the game board) instead of the viewport, see `GlassDialog`. */
  container?: HTMLElement | null;
  /** True while the selection is shown elsewhere (the game page's slid-in details column). */
  suppress?: boolean;
}) {
  const narrow = useMediaQuery(query);
  const { selectedId, selectedUid, detailsView } = useSyncExternalStore(
    cardSelectionStore.subscribe,
    cardSelectionStore.getSnapshot,
  );
  const { data: index } = useCards({ enabled: cardsEnabled });
  const card = narrow && !suppress ? lookupCard(index, selectedId) : null;
  const nameId = useId();
  const { inherited, linked } = useStackDetails(card ? selectedUid : null);

  return (
    <GlassDialog
      container={container}
      open={card !== null}
      onClose={close}
      labelledBy={nameId}
      tone="dark"
      header={card && <DetailsViewToggle view={detailsView} />}
    >
      {card && (
        // One fixed box for both views: the 7:10 image box (capped by the dialog's 90dvh minus the
        // 3rem top row and 0.75rem bottom padding). The image fills it, the details scroll in it.
        <div
          data-testid="dialog-details-box"
          className="aspect-[7/10] max-h-[min(calc(90dvh-2px-3.75rem),var(--dialog-content-max,100dvh))] w-full"
        >
          {detailsView === 'image' ? (
            <>
              <h2 id={nameId} className="sr-only">
                {card.name}
              </h2>
              <img
                src={card.imgUrl}
                alt={card.name}
                onError={showCardBackOnError}
                className="size-full rounded-[10px] object-contain drop-shadow-[0_0_3px_#060e18]"
              />
            </>
          ) : (
            <div className="scrollbar-none size-full overflow-y-auto overscroll-contain">
              <CardDetails card={card} nameId={nameId} inherited={inherited} linked={linked} />
            </div>
          )}
        </div>
      )}
    </GlassDialog>
  );
}
