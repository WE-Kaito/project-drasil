import type { SleeveMeta } from '@drasil/shared';
import { useId } from 'react';
import { showCardBackOnError } from '../../../../data/sleeves';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { Tooltip } from '../../../molecules/Tooltip';
import { PICKER_GRID, pickerItem } from './CoverPickerDialog';

/**
 * Sleeve picker (old ChooseMainDeckSleeve / ChooseEggDeckSleeve): every sleeve, the chosen one
 * bright with a ring, the artist ("✒️ artist") as a tooltip. A click selects; the dialog stays open.
 */
export function SleevePickerDialog({
  open,
  onClose,
  title,
  sleeves,
  urlOf,
  selected,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sleeves: readonly SleeveMeta[];
  urlOf: (id: string) => string;
  selected: string;
  onSelect: (id: string) => void;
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
          {title}
        </h2>
      }
    >
      {open && (
        <div role="group" aria-label={title} className={PICKER_GRID}>
          {sleeves.map((sleeve) => {
            const item = (
              <button
                type="button"
                aria-pressed={sleeve.id === selected}
                aria-label={sleeve.name}
                onClick={() => onSelect(sleeve.id)}
                className={pickerItem(sleeve.id === selected)}
              >
                <img
                  src={urlOf(sleeve.id)}
                  alt=""
                  loading="lazy"
                  onError={showCardBackOnError}
                  className="aspect-[63/84] w-full object-cover"
                />
              </button>
            );
            return sleeve.artist ? (
              <Tooltip
                key={sleeve.id}
                content={`✒️ ${sleeve.artist}`}
                className="bg-black/75 text-[13px] text-[dodgerblue]"
                arrowColor="rgba(0,0,0,0.75)"
                triggerClassName="block"
              >
                {item}
              </Tooltip>
            ) : (
              <div key={sleeve.id}>{item}</div>
            );
          })}
        </div>
      )}
    </GlassDialog>
  );
}
