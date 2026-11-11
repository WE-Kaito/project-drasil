import {
  DECK_COLORS,
  DECK_FORMATS,
  DECK_FORMAT_LABEL,
  isDeckFormat,
  type DeckBrowseFilter,
  type DeckColor,
} from '@drasil/shared';
import { faBan, faCircleCheck } from '@fortawesome/free-solid-svg-icons';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useDeckTraits } from '../../../../data/publicDecks';
import { ColorCheckbox } from '../../../atoms/ColorCheckbox';
import { GlassTile } from '../../../atoms/GlassTile';
import { GlassDropdown } from '../../../molecules/GlassDropdown';
import { SearchCombobox } from '../../../molecules/SearchCombobox';
import { SegmentedSwitch } from '../../../molecules/SegmentedSwitch';

/** Name search debounce. */
const NAME_DELAY_MS = 300;

/** Swatch fills (the deck colour stripe's `COLOR_HEX`). */
const SWATCH: Record<DeckColor, string> = {
  red: 'bg-[#AB2530]',
  blue: 'bg-[#3486E3]',
  yellow: 'bg-[#AB9925]',
  green: 'bg-[#25AB3B]',
  black: 'bg-[#212121]',
  purple: 'bg-[#9135AF]',
  white: 'bg-[#B2B2B2]',
};

const label = (color: DeckColor) => color[0]!.toUpperCase() + color.slice(1);

const FORMAT_OPTIONS = [
  { value: 'all', label: 'All formats' },
  ...DECK_FORMATS.map((f) => ({ value: f, label: DECK_FORMAT_LABEL[f] })),
];

const FIELD_LABEL = 'text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase';

/**
 * The Browse filter bar (ADR-082): a free-floating glass bar below the page bar, as wide as the
 * results grid below it (human 2026-11-11); the fields flow in one row where they fit (name 172 px,
 * trait 140 px, colours, format) and wrap on narrow screens. Name (substring, debounced), colours (7 checkboxes + Including / Excluding; default
 * Excluding with none checked = no filter), one trait (searchable, from `GET /api/decks/traits`),
 * format (All or one).
 */
export function BrowseBar({
  filter,
  onChange,
  className,
}: {
  filter: DeckBrowseFilter;
  onChange: (filter: DeckBrowseFilter) => void;
  className?: string;
}) {
  const traits = useDeckTraits();
  const [name, setName] = useState(filter.name);

  useEffect(() => {
    if (name === filter.name) return;
    const timer = setTimeout(() => onChange({ ...filter, name }), NAME_DELAY_MS);
    return () => clearTimeout(timer);
  }, [name, filter, onChange]);

  const toggleColor = (color: DeckColor, on: boolean) =>
    onChange({
      ...filter,
      colors: DECK_COLORS.filter((c) => (c === color ? on : filter.colors.includes(c))),
    });

  return (
    // A tint-only GlassTile like the Quick Play cards (human 2026-11-11): the GlassPanel's hidden
    // top glare layer and backdrop blur flashed a gloss over the bar's upper part at times.
    <GlassTile
      role="search"
      aria-label="Browse filters"
      data-testid="browse-bar"
      className={cn('w-full rounded-2xl', className)}
    >
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 px-4 py-3">
        <label className="flex w-[172px] min-w-0 flex-col gap-1">
          <span className={FIELD_LABEL}>Name</span>
          <input
            type="search"
            aria-label="Deck name"
            placeholder="Search deck names"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            className="h-8 min-w-0 rounded-full border border-[color:var(--glass-border)] bg-[image:var(--glass-gradient)] px-3 text-[13px] text-[ghostwhite] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] outline-none placeholder:text-neutral-400 focus-visible:ring-2 focus-visible:ring-sky-300"
          />
        </label>
        <div className="flex w-[140px] min-w-0 flex-col gap-1">
          <span className={FIELD_LABEL}>Trait</span>
          <SearchCombobox
            label="Trait"
            placeholder={traits.isError ? 'Traits unavailable' : 'Any trait'}
            options={traits.data ?? []}
            disabled={!traits.data}
            value={filter.trait}
            onChange={(trait) => onChange({ ...filter, trait })}
          />
        </div>
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className={`${FIELD_LABEL} mb-1`}>Colours</legend>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex items-center gap-1.5" data-testid="browse-colors">
              {DECK_COLORS.map((color) => (
                <ColorCheckbox
                  key={color}
                  label={label(color)}
                  swatchClassName={SWATCH[color]}
                  checked={filter.colors.includes(color)}
                  onChange={(e) => toggleColor(color, e.target.checked)}
                />
              ))}
            </div>
            <SegmentedSwitch
              checked={filter.colorMode === 'exclude'}
              onCheckedChange={(exclude) =>
                onChange({ ...filter, colorMode: exclude ? 'exclude' : 'include' })
              }
              offLabel="Including"
              onLabel="Excluding"
              offIcon={faCircleCheck}
              onIcon={faBan}
              className="h-8 text-xs"
            />
          </div>
        </fieldset>
        <div className="flex w-[160px] min-w-0 flex-col gap-1">
          <span className={FIELD_LABEL}>Format</span>
          <GlassDropdown
            label="Format"
            groups={[{ label: 'Format', options: FORMAT_OPTIONS }]}
            value={filter.format ?? 'all'}
            onChange={(value) =>
              onChange({ ...filter, format: isDeckFormat(value) ? value : null })
            }
            className="h-8 w-full"
          />
        </div>
      </div>
    </GlassTile>
  );
}
