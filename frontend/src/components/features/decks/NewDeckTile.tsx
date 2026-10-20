import type { DeckQuota } from '@drasil/shared';
import { faSquarePlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Tooltip } from '../../molecules/Tooltip';

const TILE =
  'box-content flex h-[180px] w-[280px] shrink-0 items-center justify-center rounded-[12px] p-[3px] bg-[linear-gradient(20deg,rgba(87,171,255,0.12)_0%,rgba(93,159,236,0.12)_70%,rgba(94,187,245,0.22)_100%)] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]';

/**
 * Last tile of "My decks": a deck-panel-sized tile with a big plus that opens `/decks/new`.
 * Disabled with a "n / max decks" tooltip once the quota is used up.
 */
export function NewDeckTile({
  quota,
  onClick,
}: {
  quota: DeckQuota | undefined;
  onClick: () => void;
}) {
  const full = quota !== undefined && quota.count >= quota.max;
  const button = (
    <button
      type="button"
      aria-label="New deck"
      disabled={full}
      onClick={onClick}
      className={`${TILE} cursor-pointer text-[ghostwhite]/80 transition-colors hover:text-[#508dd3] active:text-[#3184e3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-[ghostwhite]/80`}
    >
      <FontAwesomeIcon icon={faSquarePlus} className="text-[64px]" />
    </button>
  );
  if (!full) return button;
  return (
    <Tooltip
      content={`${quota.count} / ${quota.max} decks`}
      className="bg-black/80 text-sm text-[ghostwhite]"
      arrowColor="rgba(0,0,0,0.8)"
      triggerClassName="inline-flex rounded-[12px]"
    >
      {button}
    </Tooltip>
  );
}
