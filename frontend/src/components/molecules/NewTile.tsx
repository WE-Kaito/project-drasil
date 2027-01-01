import { faSquarePlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Tooltip } from './Tooltip';

const TILE =
  'box-content flex h-[180px] w-[280px] shrink-0 items-center justify-center rounded-[12px] border border-transparent p-[2px] bg-[linear-gradient(20deg,rgba(87,171,255,0.12)_0%,rgba(93,159,236,0.12)_70%,rgba(94,187,245,0.22)_100%)] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]';

/** The home menu rows' hover / focus glow (`GlassRow`): border brightens, inner + outer glow. */
const GLOW =
  'enabled:hover:border-[color:var(--glass-border-glow)] enabled:hover:shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4),inset_0_0_14px_0_var(--glass-glow),0_0_18px_-2px_var(--glass-glow)] focus-visible:border-[color:var(--glass-border-glow)] focus-visible:shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4),inset_0_0_14px_0_var(--glass-glow),0_0_18px_-2px_var(--glass-glow)]';

/**
 * Last tile of a list of own things (decks, custom cards): a deck-panel-sized tile with a big plus
 * that starts a new one. Disabled with a "n / max <noun>" tooltip once the quota is used up.
 */
export function NewTile({
  label,
  noun,
  quota,
  onClick,
}: {
  /** Accessible name, e.g. "New deck". */
  label: string;
  /** Plural for the quota tooltip, e.g. "decks". */
  noun: string;
  quota: { count: number; max: number } | undefined;
  onClick: () => void;
}) {
  const full = quota !== undefined && quota.count >= quota.max;
  const button = (
    <button
      type="button"
      aria-label={label}
      disabled={full}
      onClick={onClick}
      className={`${TILE} cursor-pointer text-[ghostwhite]/80 transition-[box-shadow,border-color] duration-200 ease-out outline-none motion-reduce:transition-none ${GLOW} disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <FontAwesomeIcon icon={faSquarePlus} className="text-[64px]" />
    </button>
  );
  if (!full) return button;
  return (
    <Tooltip
      content={`${quota.count} / ${quota.max} ${noun}`}
      className="bg-black/80 text-sm text-[ghostwhite]"
      arrowColor="rgba(0,0,0,0.8)"
      triggerClassName="inline-flex rounded-[12px]"
    >
      {button}
    </Tooltip>
  );
}
