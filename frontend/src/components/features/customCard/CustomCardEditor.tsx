import {
  ATTRIBUTES,
  CARD_RARITIES,
  CARD_TYPES,
  CUSTOM_CARD_COLORS_MAX,
  CUSTOM_CARD_CONDITION_GRADES,
  CUSTOM_CARD_CONDITIONS_MAX,
  CUSTOM_CARD_NAME_MAX,
  CUSTOM_CARD_SHORT_MAX,
  CUSTOM_CARD_TEXT_MAX,
  LEVELS,
  STAGES,
  isCardRarity,
  type Card,
} from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faArrowRotateLeft,
  faChild,
  faDragon,
  faEgg,
  faMicrochip,
  faPlus,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, type ReactElement, type ReactNode } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassPanel } from '../../atoms/GlassPanel';
import { GlassSelect } from '../../atoms/GlassSelect';
import { GlassSwitch } from '../../atoms/GlassSwitch';
import { GlassTextarea } from '../../atoms/GlassTextarea';
import { SplitIcon } from '../../atoms/SplitIcon';
import { SegmentedControl, type SegmentedOption } from '../../molecules/SegmentedControl';
import {
  CONDITION_COLORS,
  FRAME_COLORS,
  OVERFLOW_VALUES,
  overflowMessage,
  overflowText,
  overflowValue,
  sectionEnabled,
  sectionsFor,
  typeTraits,
  type CreatorCardType,
  type SectionDef,
  type TextField,
} from './customCardModel';
import { useCustomCardStore } from './customCardStore';
import { ArtFields } from './ArtFields';
import { CustomCardSaveButton } from './CustomCardSave';
import { TraitInput } from './TraitInput';
import type { CustomCardSave } from './useCustomCardSave';

const TYPE_ICONS: Record<CreatorCardType, IconDefinition | ReactElement> = {
  Digimon: faDragon,
  // half Option, half Digimon, cut along a diagonal (human 2027-01-02; before: a stack icon)
  'Digimon/Option': (
    <SplitIcon
      first={faMicrochip}
      second={faDragon}
      className="text-xs"
      data-testid="custom-card-type-dual-icon"
    />
  ),
  'Digi-Egg': faEgg,
  Tamer: faChild,
  Option: faMicrochip,
};

const TYPE_OPTIONS: readonly SegmentedOption<CreatorCardType>[] = CARD_TYPES.map((type) => ({
  value: type,
  label: type === 'Digimon/Option' ? 'Dual' : type,
  icon: TYPE_ICONS[type],
}));

const NONE = '';
const toInt = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

const grid = 'grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3';

/** Small caption above a control. */
function Field({
  label,
  children,
  wide,
  className = '',
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  return (
    <label
      data-wide={wide || undefined}
      className={`flex min-w-0 flex-col gap-1 text-xs text-neutral-300 data-[wide=true]:col-span-full ${className}`}
    >
      <span>{label}</span>
      {children}
    </label>
  );
}

function NumberInput({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  step?: number;
}) {
  return (
    <Field label={label}>
      <GlassInput
        compact
        type="number"
        inputMode="numeric"
        step={step}
        aria-label={label}
        value={value ?? ''}
        onChange={(event) => onChange(toInt(event.target.value))}
        className="h-[27px] w-full"
      />
    </Field>
  );
}

function EffectArea({
  label,
  field,
  rows = 3,
}: {
  label: string;
  field: TextField;
  rows?: number;
}) {
  const value = useCustomCardStore((s) => s.card[field]);
  const setText = useCustomCardStore((s) => s.setText);
  const tidyText = useCustomCardStore((s) => s.tidyText);
  const tooLong = useCustomCardStore((s) => s.overflow.includes(field));
  const hintId = useId();
  return (
    <Field label={label} wide>
      {/* Raw while typing; trimmed, empty lines dropped on blur (the card shows it tidy anyway). */}
      <GlassTextarea
        aria-label={label}
        aria-invalid={tooLong || undefined}
        aria-describedby={tooLong ? hintId : undefined}
        rows={rows}
        maxLength={CUSTOM_CARD_TEXT_MAX}
        value={value ?? ''}
        onChange={(event) => setText(field, event.target.value)}
        onBlur={() => tidyText(field)}
        className="aria-invalid:border-rose-300/70"
      />
      {tooLong && (
        <span
          id={hintId}
          role="alert"
          data-testid={`custom-card-overflow-${field}`}
          className="text-rose-200"
        >
          {overflowMessage(field)}
        </span>
      )}
    </Field>
  );
}

function ColorSlots({ colors }: { colors: readonly string[] }) {
  const update = useCustomCardStore((s) => s.update);
  const setSlot = (slot: number, value: string) => {
    const next = Array.from({ length: CUSTOM_CARD_COLORS_MAX }, (_, i) => colors[i] ?? NONE);
    next[slot] = value;
    const filtered = next.filter((c) => c !== NONE);
    update({ color: filtered.length > 0 ? filtered : ['Red'] });
  };
  return (
    <Field label="Colours" wide>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: CUSTOM_CARD_COLORS_MAX }, (_, slot) => (
          <GlassSelect
            key={slot}
            aria-label={`Colour ${slot + 1}`}
            value={colors[slot] ?? NONE}
            disabled={slot > colors.length}
            onChange={(event) => setSlot(slot, event.target.value)}
            className="w-full disabled:opacity-40"
          >
            {slot > 0 && <option value={NONE}>—</option>}
            {FRAME_COLORS.map((color) => (
              <option key={color} value={color}>
                {color}
              </option>
            ))}
          </GlassSelect>
        ))}
      </div>
      {/* A card saved while four colours were allowed (before 2026-12-31). */}
      {colors.length > CUSTOM_CARD_COLORS_MAX && (
        <span data-testid="custom-card-colors-hint" className="text-amber-200">
          This card has {colors.length} colours. Saving keeps the first {CUSTOM_CARD_COLORS_MAX}.
        </span>
      )}
    </Field>
  );
}

/** Name, colours, traits, rarity, illustrator and the type's stats, in one grid. */
function CardFields({ card }: { card: Card }) {
  const update = useCustomCardStore((s) => s.update);
  const traits = typeTraits(card.cardType);
  return (
    <>
      <div className={grid}>
        <Field label="Name" wide>
          <GlassInput
            compact
            aria-label="Name"
            maxLength={CUSTOM_CARD_NAME_MAX}
            value={card.name}
            onChange={(event) => update({ name: event.target.value })}
            className="h-[27px] w-full"
          />
        </Field>
        <ColorSlots colors={card.color} />
        {/* Between the colours and the rarity (human 2026-12-31). */}
        <div className="col-span-full flex flex-col gap-1 text-xs text-neutral-300">
          <span>Traits</span>
          <TraitInput
            label="Traits"
            value={card.digiType}
            onChange={(digiType) => update({ digiType })}
          />
        </div>
        <Field label="Rarity">
          <GlassSelect
            aria-label="Rarity"
            value={card.rarity ?? NONE}
            onChange={(event) =>
              update({ rarity: isCardRarity(event.target.value) ? event.target.value : null })
            }
            className="w-full"
          >
            <option value={NONE}>—</option>
            {CARD_RARITIES.map((rarity) => (
              <option key={rarity}>{rarity}</option>
            ))}
          </GlassSelect>
        </Field>
        <Field label="Illustrator" className="sm:col-span-2">
          <GlassInput
            compact
            aria-label="Illustrator"
            maxLength={CUSTOM_CARD_SHORT_MAX}
            value={card.illustrator ?? ''}
            onChange={(event) => update({ illustrator: event.target.value || null })}
            className="h-[27px] w-full"
          />
        </Field>
        {traits.playCost && (
          <NumberInput
            label={card.cardType === 'Option' ? 'Use cost' : 'Play cost'}
            value={card.playCost}
            onChange={(playCost) => update({ playCost })}
          />
        )}
        {traits.dp && (
          <NumberInput label="DP" step={1000} value={card.dp} onChange={(dp) => update({ dp })} />
        )}
        {traits.level && (
          <Field label="Level">
            <GlassSelect
              aria-label="Level"
              value={card.level ?? NONE}
              onChange={(event) => update({ level: toInt(event.target.value) })}
              className="w-full"
            >
              <option value={NONE}>—</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  Lv.{level}
                </option>
              ))}
            </GlassSelect>
          </Field>
        )}
        {traits.stage && (
          <Field label="Stage">
            <GlassSelect
              aria-label="Stage"
              value={card.stage ?? NONE}
              onChange={(event) => update({ stage: event.target.value || null })}
              className="w-full"
            >
              <option value={NONE}>—</option>
              {STAGES.map(({ value }) => (
                <option key={value}>{value}</option>
              ))}
            </GlassSelect>
          </Field>
        )}
        {traits.attribute && (
          <Field label="Attribute">
            <GlassSelect
              aria-label="Attribute"
              value={card.attribute ?? NONE}
              onChange={(event) => update({ attribute: event.target.value || null })}
              className="w-full"
            >
              <option value={NONE}>—</option>
              {ATTRIBUTES.map(({ value }) => (
                <option key={value}>{value}</option>
              ))}
            </GlassSelect>
          </Field>
        )}
      </div>
      {traits.digivolve && <DigivolveRows card={card} />}
    </>
  );
}

function DigivolveRows({ card }: { card: Card }) {
  const update = useCustomCardStore((s) => s.update);
  const rows = card.digivolveConditions;
  const setRow = (index: number, patch: Partial<Card['digivolveConditions'][number]>) =>
    update({
      digivolveConditions: rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  return (
    // Narrower than the form (human 2026-12-31): the colour select is at most half as wide as a
    // field of the form's three-column grid ((100% − 2 × 0.75rem gap) / 3, so a sixth here; never
    // under 6rem, so "Purple" still fits on a phone), then the two 5rem fields, the remove button
    // and the row's three 0.5rem gaps.
    <div
      className="flex max-w-[calc(max((100%-1.5rem)/6,6rem)+10rem+27px+1.5rem)] flex-col gap-2"
      data-testid="digivolve-rows"
    >
      <span className="text-xs text-neutral-300">Digivolve conditions</span>
      {rows.map((row, i) => (
        <div
          key={i}
          data-testid="digivolve-row"
          className="grid grid-cols-[minmax(0,1fr)_5rem_5rem_auto] items-center gap-2"
        >
          <GlassSelect
            aria-label={`Condition ${i + 1} colour`}
            value={row.color}
            onChange={(event) => setRow(i, { color: event.target.value })}
            className="w-full"
          >
            {CONDITION_COLORS.map((color) => (
              <option key={color}>{color}</option>
            ))}
          </GlassSelect>
          <GlassInput
            compact
            type="number"
            aria-label={`Condition ${i + 1} cost`}
            title="Digivolve cost"
            value={row.cost}
            onChange={(event) => setRow(i, { cost: toInt(event.target.value) ?? 0 })}
            className="h-[27px] w-full"
          />
          <GlassSelect
            aria-label={`Condition ${i + 1} level`}
            value={row.level ?? NONE}
            // the level as text, like the card data ("3", "Ult."); none = null
            onChange={(event) => setRow(i, { level: event.target.value || null })}
            className="w-full"
          >
            <option value={NONE}>—</option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                from Lv.{level}
              </option>
            ))}
            {/* Appmon grades, as the card data writes them (human 2027-01-02) */}
            {CUSTOM_CARD_CONDITION_GRADES.map((grade) => (
              <option key={grade} value={grade}>
                from {grade}
              </option>
            ))}
          </GlassSelect>
          <GlassButton
            type="button"
            size="icon"
            blur={false}
            aria-label={`Remove condition ${i + 1}`}
            onClick={() => update({ digivolveConditions: rows.filter((_, j) => j !== i) })}
            className="size-[27px] min-h-0 min-w-0 rounded-[4px] max-sm:min-h-0 max-sm:min-w-0"
          >
            <FontAwesomeIcon icon={faTrash} className="text-xs" />
          </GlassButton>
        </div>
      ))}
      {/* One button over the whole row: a square with the plus, framed like the rows' remove buttons
          (`GlassButton`), between two faint lines (human 2026-12-31). */}
      <button
        type="button"
        aria-label="Add digivolve condition"
        title="Add digivolve condition"
        // the server's limit (ADR-091)
        disabled={rows.length >= CUSTOM_CARD_CONDITIONS_MAX}
        onClick={() =>
          update({
            digivolveConditions: [
              ...rows,
              rows.at(-1) ?? { color: card.color[0] ?? 'Red', cost: 1, level: '2' },
            ],
          })
        }
        className="group flex h-[27px] w-full cursor-pointer items-center gap-3 text-white outline-none disabled:cursor-not-allowed disabled:opacity-40 max-sm:h-11"
      >
        <span
          aria-hidden
          data-line
          className="h-px flex-1 bg-white/25 transition-colors group-enabled:group-hover:bg-white/45 group-focus-visible:bg-white/45 motion-reduce:transition-none"
        />
        <span
          data-frame
          className="flex size-[27px] shrink-0 items-center justify-center rounded-[4px] border border-white/25 bg-[image:var(--glass-gradient)] shadow-(--glass-button-shadow) transition-shadow group-enabled:group-hover:bg-[image:var(--glass-gradient-hover)] group-enabled:group-hover:shadow-(--glass-button-shadow-hover) group-enabled:group-active:shadow-(--glass-button-shadow-active) group-focus-visible:ring-2 group-focus-visible:ring-sky-300 motion-reduce:transition-none"
        >
          <FontAwesomeIcon icon={faPlus} className="text-xs" />
        </span>
        <span
          aria-hidden
          data-line
          className="h-px flex-1 bg-white/25 transition-colors group-enabled:group-hover:bg-white/45 group-focus-visible:bg-white/45 motion-reduce:transition-none"
        />
      </button>
    </div>
  );
}

/** Inputs of one switched-on section. */
function SectionInputs({ section, card }: { section: SectionDef; card: Card }) {
  const update = useCustomCardStore((s) => s.update);
  switch (section.id) {
    case 'ace':
      return (
        <Field label="Overflow (memory lost)">
          <GlassSelect
            aria-label="Overflow"
            value={overflowValue(card.aceEffect) ?? 4}
            onChange={(event) => update({ aceEffect: overflowText(Number(event.target.value)) })}
            className="w-24"
          >
            {OVERFLOW_VALUES.map((value) => (
              <option key={value} value={value}>
                -{value}
              </option>
            ))}
          </GlassSelect>
        </Field>
      );
    case 'link':
      return (
        <div className="flex flex-col gap-2">
          <EffectArea label="Link requirement" field="linkRequirement" rows={2} />
          <EffectArea label="Link effect" field="linkEffect" rows={2} />
          <NumberInput
            label="Link DP"
            step={1000}
            value={card.linkDP}
            onChange={(linkDP) => update({ linkDP })}
          />
        </div>
      );
    case 'dual':
      return (
        <div className="flex flex-col gap-2">
          <EffectArea label="Option side effect" field="optionCardEffect" rows={2} />
          <EffectArea label="Arts line" field="dualEffect" rows={1} />
        </div>
      );
    case 'optionColor':
      return (
        <Field label="Option colour requirement">
          <GlassInput
            compact
            aria-label="Option colour requirement"
            value={card.optionCardColorRequirement ?? ''}
            onChange={(event) => update({ optionCardColorRequirement: event.target.value })}
            className="h-[27px] w-full"
          />
        </Field>
      );
    case 'rule':
      return (
        <div className="flex flex-col gap-1">
          <EffectArea label={section.label} field="rule" rows={2} />
          {/* What the deck builder reads from a rule text (`copyLimit`, `copyNumber`; human 2027-01-01). */}
          <p
            data-testid="custom-card-rule-hint"
            className="text-xs leading-relaxed text-neutral-400"
          >
            The deck builder reads two rules from this text: “You can include up to X copies” sets
            how many copies a deck may hold (instead of 4), and “Also treated as” followed by a card
            number (e.g. BT5-086) makes this card count as that card, so both share one copy limit.
          </p>
        </div>
      );
    default: {
      const field = section.fields[0] as TextField;
      return <EffectArea label={section.label} field={field} rows={2} />;
    }
  }
}

function SectionToggle({ section, card }: { section: SectionDef; card: Card }) {
  const setSection = useCustomCardStore((s) => s.setSection);
  const on = sectionEnabled(card, section.id);
  const id = useId();
  return (
    <div data-testid={`section-${section.id}`} className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <GlassSwitch
          id={id}
          checked={on}
          aria-label={section.label}
          onCheckedChange={(checked) => setSection(section.id, checked)}
        />
        <label htmlFor={id} className="cursor-pointer text-sm text-neutral-200">
          {section.label}
        </label>
      </div>
      {on && <SectionInputs section={section} card={card} />}
    </div>
  );
}

function EffectFields({ card }: { card: Card }) {
  const type = card.cardType as CreatorCardType;
  const sections = sectionsFor(type);
  return (
    <>
      <p className="text-xs leading-relaxed text-neutral-400">
        Markup as everywhere in Drasil: <code>[On Play]</code> timing chips, <code>[Name]</code>{' '}
        name chips, <code>&lt;Blocker&gt;</code> keyword pills (typed <code>&lt; &gt;</code> become
        the card data&apos;s <code>＜ ＞</code>), a new line breaks the text.
      </p>
      <EffectArea label="Main effect" field="mainEffect" rows={4} />
      {type === 'Option' && (
        <EffectArea label="Option card effect (extra)" field="optionCardEffect" rows={2} />
      )}
      <div className="flex flex-col gap-3 border-t border-white/10 pt-3">
        {sections.map((section) => (
          <SectionToggle key={section.id} section={section} card={card} />
        ))}
      </div>
    </>
  );
}

/**
 * Page bar of the editor (human 2026-12-31): the card type in its middle, centred between Back
 * and Reset (human 2027-01-01; first both at the right). A type change starts over with the sample
 * card of the type; the page offers Undo when edits were lost.
 */
export function CustomCardTypeSelect() {
  const type = useCustomCardStore((s) => s.card.cardType) as CreatorCardType;
  const reset = useCustomCardStore((s) => s.reset);
  return (
    <SegmentedControl
      label="Card type"
      options={TYPE_OPTIONS}
      value={type}
      onChange={reset}
      compact
      className="whitespace-nowrap compact:[&_button>span]:hidden"
    />
  );
}

/** Reset at the page bar's right end: the sample card of the current type again (Undo offered). */
export function CustomCardResetButton() {
  const type = useCustomCardStore((s) => s.card.cardType) as CreatorCardType;
  const reset = useCustomCardStore((s) => s.reset);
  return (
    <GlassButton
      type="button"
      size="icon"
      blur={false}
      aria-label="Reset"
      title="Reset"
      onClick={() => reset(type)}
      className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
    >
      <FontAwesomeIcon icon={faArrowRotateLeft} />
    </GlassButton>
  );
}

/** One form with all inputs of the card type, Save at its end (no sections, human 2026-12-31). */
export function CustomCardEditor({ saving }: { saving: CustomCardSave }) {
  const card = useCustomCardStore((s) => s.card);
  const number = useCustomCardStore((s) => s.number);
  return (
    <GlassPanel glare={false} role="form" aria-label="Card editor">
      {/* The panel wraps its children in one div: the spacing needs its own. */}
      <div className="flex flex-col gap-3 p-4 max-sm:p-3">
        <CardFields card={card} />
        <EffectFields card={card} />
        <ArtFields />
        <div className="flex items-center justify-end gap-3 max-sm:flex-col max-sm:items-stretch">
          {number && (
            <p data-testid="custom-card-editing" className="mr-auto text-xs text-neutral-300">
              Editing <span className="font-semibold text-white">{number}</span>. Saving replaces it
              and it needs an admin&apos;s approval again.
            </p>
          )}
          <CustomCardSaveButton saving={saving} />
        </div>
      </div>
    </GlassPanel>
  );
}
