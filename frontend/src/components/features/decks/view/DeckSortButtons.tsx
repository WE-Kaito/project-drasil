import type { StackSortDir, StackSortKey } from '@drasil/shared';
import { SortButton } from '../../../molecules/SortButton';

export interface DeckSort {
  key: StackSortKey | null;
  dir: StackSortDir | null;
}

const BUTTONS: readonly { key: StackSortKey; label: string }[] = [
  { key: 'dp', label: 'DP' },
  { key: 'level', label: 'Lv' },
  { key: 'cost', label: 'Cost' },
];

/** Tri-state click cycle per key: neutral → desc → asc → neutral. A new key starts at desc. */
export function nextSort(sort: DeckSort, key: StackSortKey): DeckSort {
  if (sort.key !== key || sort.dir === null) return { key, dir: 'desc' };
  if (sort.dir === 'desc') return { key, dir: 'asc' };
  return { key: null, dir: null };
}

/**
 * The deck window's title-bar controls (Vista's minimise / maximise / close spot): DP, Lv and Cost
 * sort buttons (divergence #13). Only one key is active; activating one resets the others.
 */
export function DeckSortButtons({
  sort,
  onChange,
}: {
  sort: DeckSort;
  onChange: (sort: DeckSort) => void;
}) {
  return (
    <div role="group" aria-label="Sort stacks" className="flex items-center gap-1">
      {BUTTONS.map(({ key, label }) => (
        <SortButton
          key={key}
          label={label}
          direction={sort.key === key ? sort.dir : null}
          onClick={() => onChange(nextSort(sort, key))}
        />
      ))}
    </div>
  );
}
