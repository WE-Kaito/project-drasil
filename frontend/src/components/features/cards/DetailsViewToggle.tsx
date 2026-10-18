import { faImage, faTableList } from '@fortawesome/free-solid-svg-icons';
import { cardSelectionStore, type CardSelection } from '../../../state/cardSelectionStore';
import { ViewToggle } from '../../molecules/ViewToggle';

/** Image ↔ details switch of the card details panel and dialog; the choice lives in the store. */
export function DetailsViewToggle({ view }: { view: CardSelection['detailsView'] }) {
  return (
    <ViewToggle
      checked={view === 'details'}
      onCheckedChange={(details) =>
        cardSelectionStore.setDetailsView(details ? 'details' : 'image')
      }
      offLabel="Image"
      onLabel="Details"
      offIcon={faImage}
      onIcon={faTableList}
      blur={false}
      className="self-center"
    />
  );
}
