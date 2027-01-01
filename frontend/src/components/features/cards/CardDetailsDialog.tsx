import { useId, useSyncExternalStore } from 'react';
import { showCardBackOnError } from '../../../data/sleeves';
import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { LANDSCAPE_PHONE_QUERY } from '../../../state/compact';
import { useStackDetails } from '../../../state/useStackDetails';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { GlassDialog } from '../../atoms/GlassDialog';
import { CardDetails } from './CardDetails';
import { DetailsViewToggle } from './DetailsViewToggle';
import { lookupCard } from './shownCard';

const close = () => cardSelectionStore.setSelected(null);

// The dialog's content height: 90dvh (or the board box, `--dialog-content-max`) minus the 3rem top
// row and the 0.75rem bottom padding.
const BOX_MAX_H = 'max-h-[min(calc(90dvh-2px-3.75rem),var(--dialog-content-max,100dvh))]';
const BOX_H = 'h-[min(calc(90dvh-2px-3.75rem),var(--dialog-content-max,100dvh))]';
const IMAGE = 'rounded-[10px] object-contain drop-shadow-[0_0_3px_#060e18]';

/**
 * Wide enough for image and details side by side also outside a landscape phone (human
 * 2026-12-31, divergence #151 revision): a desktop window whose details column is collapsed, the
 * deck editor below xl, the lobby's deck dialog.
 */
const ROOMY_QUERY = '(min-width: 900px)';
// The roomy side-by-side box: as above, but no higher than 34rem, so the 7:10 image (as high as
// the box) leaves the details more than half of the wider dialog.
const BOX_H_ROOMY = 'h-[min(calc(90dvh-2px-3.75rem),var(--dialog-content-max,100dvh),34rem)]';

/**
 * Below `md` (or the given media `query`; the deck editor uses it below xl) there is no details column: tapping a card selects it and this dialog shows the
 * selected card with the image/details toggle in its top row; closing clears the selection
 * (divergence #5). Both views share one fixed box, so toggling never resizes the dialog.
 * On a phone held sideways (`LANDSCAPE_PHONE_QUERY`, human 2026-12-25, divergence #151) there is
 * no toggle: the image (left) and the details (right, scrolling) lie side by side in a wider
 * dialog as high as the screen allows. The same wherever the width allows it (`ROOMY_QUERY`,
 * human 2026-12-31), e.g. on a desktop board with its details column collapsed: a still wider
 * dialog, its height capped. Only narrow upright screens keep the toggle.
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
  const landscapePhone = useMediaQuery(LANDSCAPE_PHONE_QUERY);
  const roomy = useMediaQuery(ROOMY_QUERY) && !landscapePhone;
  const sideBySide = landscapePhone || roomy;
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
      size={roomy ? 'lg' : sideBySide ? 'wide' : 'md'}
      header={card && !sideBySide && <DetailsViewToggle view={detailsView} />}
    >
      {card && sideBySide && (
        <div
          data-testid="dialog-details-box"
          data-layout="side"
          className={`flex gap-3 ${roomy ? BOX_H_ROOMY : BOX_H}`}
        >
          <img
            src={card.imgUrl}
            alt={card.name}
            onError={showCardBackOnError}
            className={`aspect-[7/10] h-full w-auto shrink-0 ${IMAGE}`}
          />
          <div className="scrollbar-none h-full min-w-0 flex-1 overflow-y-auto overscroll-contain">
            <CardDetails card={card} nameId={nameId} inherited={inherited} linked={linked} />
          </div>
        </div>
      )}
      {card && !sideBySide && (
        // One fixed box for both views: the 7:10 image box (capped by the dialog's content
        // height). The image fills it, the details scroll in it.
        <div data-testid="dialog-details-box" className={`aspect-[7/10] w-full ${BOX_MAX_H}`}>
          {detailsView === 'image' ? (
            <>
              <h2 id={nameId} className="sr-only">
                {card.name}
              </h2>
              <img
                src={card.imgUrl}
                alt={card.name}
                onError={showCardBackOnError}
                className={`size-full ${IMAGE}`}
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
