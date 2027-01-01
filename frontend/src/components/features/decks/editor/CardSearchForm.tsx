import {
  ATTRIBUTES,
  CARD_RARITIES,
  CARD_TYPES,
  COLORS,
  DIGIVOLVE_COSTS,
  DP_MAX,
  DP_MIN,
  DP_STEP,
  EMPTY_FILTER,
  LEVELS,
  NO_COLOR_EMOJI,
  PLAY_COSTS,
  STAGES,
  createSearchScheduler,
  isCardRarity,
  type CardFilter,
  type OptionGroup,
  type SearchScheduler,
} from '@drasil/shared';
import { useEffect, useRef, useState } from 'react';
import { GlassCheckbox } from '../../../atoms/GlassCheckbox';
import { GlassInput } from '../../../atoms/GlassInput';
import { GlassSelect } from '../../../atoms/GlassSelect';
import { GlassButton } from '../../../atoms/GlassButton';
import { EyeSwitch } from '../../../molecules/EyeSwitch';
import { SearchCombobox } from '../../../molecules/SearchCombobox';

// Old option backgrounds of the appmon / special groups.
const GROUP_CLASS: Record<OptionGroup, string | undefined> = {
  default: undefined,
  appmon: 'bg-[rgb(4,24,35)]!',
  other: 'bg-[rgb(54,54,54)]!',
};

// Glow of a colour select in the chosen colour (old `getColor`), literal for Tailwind.
const COLOR_GLOW: Record<string, string> = {
  Red: 'drop-shadow-[0_0_3px_#b02626]',
  Yellow: 'drop-shadow-[0_0_3px_#cbbc2f]',
  Green: 'drop-shadow-[0_0_3px_#0c8a3e]',
  Blue: 'drop-shadow-[0_0_3px_#017fc2]',
  Purple: 'drop-shadow-[0_0_3px_#7f2dbd]',
  Black: 'drop-shadow-[0_0_3px_#212121]',
  White: 'drop-shadow-[0_0_3px_#DBDBDB]',
};

const UNSET = '-1';
const toNumber = (value: string) => (value === UNSET ? null : Number.parseInt(value, 10));

const row = 'flex flex-wrap gap-1';
const narrow = 'max-w-[10.8125ch] flex-1';

/**
 * Deckbuilder search form (old SearchForm): five rows of fields. Text fields and DP apply 1400ms
 * after the last change, selects, checkboxes and the trait at once (`createSearchScheduler`); a
 * pending text run always applies the latest filter (divergence #23). CLEAR resets everything but
 * the "Alt. Art" and "Custom" switches (ADR-091) and keeps their current settings. The trait is
 * picked from `traits` (the card list's own, human 2026-12-31): typing narrows the suggestions.
 */
export function CardSearchForm({
  traits,
  onApply,
}: {
  traits: readonly string[];
  onApply: (filter: CardFilter) => void;
}) {
  const [filter, setFilter] = useState<CardFilter>(EMPTY_FILTER);
  const current = useRef(filter);
  const scheduler = useRef<SearchScheduler | null>(null);
  scheduler.current ??= createSearchScheduler(onApply, {
    set: (run, ms) => setTimeout(run, ms),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });

  useEffect(() => () => scheduler.current?.dispose(), []);

  function change(next: CardFilter) {
    current.current = next;
    setFilter(next);
    scheduler.current!.change(next);
  }

  const set = <K extends keyof CardFilter>(field: K, value: CardFilter[K]) =>
    change({ ...current.current, [field]: value });

  const setColor = (slot: 0 | 1 | 2, value: string) => {
    const colors = [...current.current.colors] as [string, string, string];
    colors[slot] = value;
    change({ ...current.current, colors });
  };

  function clear() {
    const next = scheduler.current!.clear();
    current.current = next;
    setFilter(next);
  }

  return (
    <form
      aria-label="Search cards"
      role="search"
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-1 p-2"
    >
      <div className={row}>
        <GlassInput
          compact
          aria-label="Set number"
          placeholder="Set Number"
          value={filter.cardNumber}
          onChange={(e) => set('cardNumber', e.target.value)}
          className={narrow}
        />
        <GlassInput
          compact
          aria-label="Name"
          placeholder="Name"
          value={filter.name}
          onChange={(e) => set('name', e.target.value)}
          className="flex-1"
        />
        <GlassInput
          compact
          type="number"
          aria-label="DP"
          placeholder="DP"
          min={DP_MIN}
          max={DP_MAX}
          step={DP_STEP}
          value={filter.dp ?? ''}
          onChange={(e) => {
            const parsed = Number.parseInt(e.target.value, 10);
            set('dp', e.target.value === String(DP_MIN) || Number.isNaN(parsed) ? null : parsed);
          }}
          className={narrow}
        />
      </div>

      <div className={row}>
        <GlassSelect
          aria-label="Type"
          value={filter.cardType}
          onChange={(e) => set('cardType', e.target.value)}
          className="flex-1"
        >
          <option value="">Type</option>
          {CARD_TYPES.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </GlassSelect>
        <GlassSelect
          aria-label="Attribute"
          value={filter.attribute}
          onChange={(e) => set('attribute', e.target.value)}
          className="flex-1"
        >
          <option value="">Attr.</option>
          {ATTRIBUTES.map(({ value, group }) => (
            <option key={value} className={GROUP_CLASS[group]}>
              {value}
            </option>
          ))}
        </GlassSelect>
        <GlassSelect
          aria-label="Play cost"
          value={String(filter.playCost ?? UNSET)}
          onChange={(e) => set('playCost', toNumber(e.target.value))}
          className="flex-1"
        >
          <option value={UNSET}>Cost</option>
          {PLAY_COSTS.map((cost) => (
            <option key={cost} value={cost}>
              {cost}
            </option>
          ))}
        </GlassSelect>
        <GlassSelect
          aria-label="Digivolve cost"
          value={String(filter.digivolveCost ?? UNSET)}
          onChange={(e) => set('digivolveCost', toNumber(e.target.value))}
          className="flex-1"
        >
          <option value={UNSET}>Digiv. Cost</option>
          {DIGIVOLVE_COSTS.map((cost) => (
            <option key={cost} value={cost}>
              {cost}
            </option>
          ))}
        </GlassSelect>
        <GlassSelect
          aria-label="Level"
          value={String(filter.level ?? UNSET)}
          onChange={(e) => set('level', toNumber(e.target.value))}
          className="flex-1"
        >
          <option value={UNSET}>Lvl</option>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </GlassSelect>
      </div>

      <div className={row}>
        <GlassSelect
          aria-label="Stage"
          value={filter.stage}
          onChange={(e) => set('stage', e.target.value)}
          className="flex-1"
        >
          <option value="">Stage</option>
          {STAGES.map(({ value, group }) => (
            <option key={value} className={GROUP_CLASS[group]}>
              {value}
            </option>
          ))}
        </GlassSelect>
        {/* An autocomplete over the cards' traits instead of a free text field (human
            2026-12-31); in the look of the form's compact inputs. */}
        <SearchCombobox
          label="Trait"
          placeholder="Trait"
          options={traits}
          value={filter.trait}
          onChange={(trait) => set('trait', trait)}
          className="h-[25px] flex-1 rounded-[4px] pr-0.5 pl-1.5"
          inputClassName="text-center max-[499px]:text-[11px]"
        />
        <GlassInput
          compact
          aria-label="Illustrator"
          placeholder="Illustrator"
          value={filter.illustrator}
          onChange={(e) => set('illustrator', e.target.value)}
          className="flex-1"
        />
      </div>

      {/* md+: rarity + effect text + the Alt. Art / Custom switches on one row (ADR-091: the
          switches moved up, so the row below keeps its old content), then colours · ACE · CLEAR.
          Below md rarity + effect text take half the row and the colours the rest; ACE, the
          switches and CLEAR wrap below. The rarity select has the colour selects' size (human
          2026-11-09). */}
      <div className="flex flex-wrap items-center justify-evenly gap-x-2 gap-y-[9px] max-md:gap-x-1 max-md:gap-y-[6px]">
        <div
          data-testid="rarity-effect"
          className="flex basis-full items-center gap-1 max-md:basis-[calc(50%-2px)] md:order-1 md:min-w-0 md:basis-0 md:grow"
        >
          <GlassSelect
            aria-label="Rarity"
            title="Rarity"
            value={filter.rarity}
            onChange={(e) => set('rarity', isCardRarity(e.target.value) ? e.target.value : '')}
            className="w-[46px] shrink-0 rounded-[5px] max-md:w-[46px]"
          >
            <option value="" aria-label="Any rarity">
              Rar.
            </option>
            {CARD_RARITIES.map((rarity) => (
              <option key={rarity} value={rarity}>
                {rarity}
              </option>
            ))}
          </GlassSelect>
          <GlassInput
            compact
            aria-label="Effect text"
            placeholder="Effect Text"
            value={filter.effect}
            onChange={(e) => set('effect', e.target.value)}
            className="min-w-0 flex-1"
          />
        </div>
        <div
          data-testid="colour-selects"
          className="grid grid-cols-3 gap-3 max-md:min-w-0 max-md:flex-1 max-md:gap-1 md:order-4"
        >
          {([0, 1, 2] as const).map((slot) => (
            <GlassSelect
              key={slot}
              aria-label={`Colour ${slot + 1}`}
              value={filter.colors[slot]}
              onChange={(e) => setColor(slot, e.target.value)}
              className={`w-[46px] rounded-[5px] max-md:w-full ${COLOR_GLOW[filter.colors[slot]] ?? ''}`}
            >
              <option value="">{NO_COLOR_EMOJI}</option>
              {COLORS.map(({ value, emoji }) => (
                <option key={value} value={value} aria-label={value}>
                  {emoji}
                </option>
              ))}
            </GlassSelect>
          ))}
        </div>
        <span aria-hidden className="hidden basis-full md:hidden max-md:block" />
        {/* md+: ends the first row after the switches. */}
        <span aria-hidden className="hidden basis-full md:order-3 md:block" />
        <GlassCheckbox
          label="ACE"
          checked={filter.ace}
          onChange={(e) => set('ace', e.target.checked)}
          labelClassName="font-sakana text-[14px] text-[silver]"
          className="md:order-4"
        />
        {/* Show / hide switches (ADR-091): alt arts (default shown) and custom cards (default
            hidden); ACE stays a checkbox (it narrows, it does not show / hide a group). */}
        <EyeSwitch
          label="Alt. Art"
          data-testid="filter-alt-art"
          checked={filter.altArts}
          onCheckedChange={(on) => set('altArts', on)}
          className="md:order-2"
        />
        <EyeSwitch
          label="Custom"
          data-testid="filter-custom"
          checked={filter.custom}
          onCheckedChange={(on) => set('custom', on)}
          className="md:order-2"
        />
        <GlassButton
          type="button"
          size="sm"
          blur={false}
          onClick={clear}
          className="h-[25px] min-h-0 rounded-[4px] px-2 text-[13px] tracking-[2px] max-sm:min-h-0 md:order-4"
        >
          CLEAR
        </GlassButton>
      </div>
    </form>
  );
}
