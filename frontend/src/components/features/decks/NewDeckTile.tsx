import type { DeckQuota } from '@drasil/shared';
import { NewTile } from '../../molecules/NewTile';

/** Last tile of "My decks": opens `/decks/new`. */
export function NewDeckTile({
  quota,
  onClick,
}: {
  quota: DeckQuota | undefined;
  onClick: () => void;
}) {
  return <NewTile label="New deck" noun="decks" quota={quota} onClick={onClick} />;
}
