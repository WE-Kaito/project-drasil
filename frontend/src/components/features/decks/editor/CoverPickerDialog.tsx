import { useId } from 'react';
import { showCardBackOnError } from '../../../../data/sleeves';
import { GlassDialog } from '../../../atoms/GlassDialog';

export interface CoverOption {
  /** Image code stored as the cover. */
  code: string;
  imgUrl: string;
  name: string;
  id: string;
}

export const PICKER_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-1.5 p-1';

export const pickerItem = (selected: boolean) =>
  `block w-full cursor-pointer overflow-hidden rounded-[3px] transition-[opacity,filter] duration-200 hover:opacity-100 hover:drop-shadow-[0_0_5px_#57a0ff] focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:outline-none ${
    selected ? 'opacity-100 ring-2 ring-sky-300' : 'opacity-40'
  }`;

/**
 * Cover picker (old ChooseDeckImage): the deck's unique cards, the chosen one bright with a ring,
 * the rest dimmed. A click selects; the dialog stays open like the old one.
 */
export function CoverPickerDialog({
  open,
  onClose,
  options,
  selected,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  options: readonly CoverOption[];
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  const titleId = useId();
  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      size="lg"
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Cover card
        </h2>
      }
    >
      {open &&
        (options.length === 0 ? (
          <p className="px-2 pb-2 text-sm text-neutral-300">Add cards to choose a cover.</p>
        ) : (
          <div role="group" aria-label="Cover card" className={PICKER_GRID}>
            {options.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={option.code === selected}
                aria-label={`${option.name} ${option.id}`}
                onClick={() => onSelect(option.code)}
                className={pickerItem(option.code === selected)}
              >
                <img
                  src={option.imgUrl}
                  alt=""
                  loading="lazy"
                  onError={showCardBackOnError}
                  className="aspect-[73/97] w-full object-cover"
                />
              </button>
            ))}
          </div>
        ))}
    </GlassDialog>
  );
}
