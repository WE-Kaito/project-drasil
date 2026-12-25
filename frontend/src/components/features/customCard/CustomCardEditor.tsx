import {
  ATTRIBUTES,
  CARD_RARITIES,
  CARD_TYPES,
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
  faChild,
  faDragon,
  faEgg,
  faLayerGroup,
  faMicrochip,
  faPlus,
  faRotateLeft,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, type ReactNode } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassPanel } from '../../atoms/GlassPanel';
import { GlassSelect } from '../../atoms/GlassSelect';
import { GlassSwitch } from '../../atoms/GlassSwitch';
import { GlassTextarea } from '../../atoms/GlassTextarea';
import { SegmentedControl, type SegmentedOption } from '../../molecules/SegmentedControl';
import {
  CONDITION_COLORS,
  FRAME_COLORS,
  MAX_COLORS,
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
import { TraitInput } from './TraitInput';

const TYPE_ICONS: Record<CreatorCardType, IconDefinition> = {
  Digimon: faDragon,
  'Digimon/Option': faLayerGroup,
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

const panel = 'flex flex-col gap-3 p-4 max-sm:p-3';
const heading = 'text-sm font-semibold tracking-[1px] text-neutral-200 uppercase';
const grid = 'grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3';

/** Small caption above a control. */
function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label
      data-wide={wide || undefined}
      className="flex min-w-0 flex-col gap-1 text-xs text-neutral-300 data-[wide=true]:col-span-full"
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
    const next = Array.from({ length: MAX_COLORS }, (_, i) => colors[i] ?? NONE);
    next[slot] = value;
    const filtered = next.filter((c) => c !== NONE);
    update({ color: filtered.length > 0 ? filtered : ['Red'] });
  };
  return (
    <Field label="Colours" wide>
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: MAX_COLORS }, (_, slot) => (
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
    </Field>
  );
}

function BasicsPanel({ card }: { card: Card }) {
  const update = useCustomCardStore((s) => s.update);
  const setType = useCustomCardStore((s) => s.setType);
  const reset = useCustomCardStore((s) => s.reset);
  const type = card.cardType as CreatorCardType;
  return (
    <GlassPanel glare={false} className={panel} aria-labelledby="cc-basics">
      <div className="flex items-center justify-between gap-2">
        <h2 id="cc-basics" className={heading}>
          Card
        </h2>
        {/* Starts over with the sample card of the current type. */}
        <GlassButton
          type="button"
          size="sm"
          blur={false}
          onClick={() => reset(type)}
          className="h-[27px] min-h-0 rounded-[4px] px-2 text-xs max-sm:min-h-0"
        >
          <FontAwesomeIcon icon={faRotateLeft} className="mr-1" />
          New {type === 'Digimon/Option' ? 'dual card' : type}
        </GlassButton>
      </div>
      <SegmentedControl
        label="Card type"
        options={TYPE_OPTIONS}
        value={card.cardType as CreatorCardType}
        onChange={setType}
        compact
        className="max-w-full self-start overflow-x-auto compact:[&_button>span]:hidden"
      />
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
        <Field label="Illustrator">
          <GlassInput
            compact
            aria-label="Illustrator"
            maxLength={CUSTOM_CARD_SHORT_MAX}
            value={card.illustrator ?? ''}
            onChange={(event) => update({ illustrator: event.target.value || null })}
            className="h-[27px] w-full"
          />
        </Field>
      </div>
    </GlassPanel>
  );
}

function StatsPanel({ card }: { card: Card }) {
  const update = useCustomCardStore((s) => s.update);
  const traits = typeTraits(card.cardType);
  return (
    <GlassPanel glare={false} className={panel} aria-labelledby="cc-stats">
      <h2 id="cc-stats" className={heading}>
        Stats
      </h2>
      <div className={grid}>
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
        <div className="col-span-full flex flex-col gap-1 text-xs text-neutral-300">
          <span>Traits</span>
          <TraitInput
            label="Traits"
            value={card.digiType}
            onChange={(digiType) => update({ digiType })}
          />
        </div>
      </div>
      {traits.digivolve && <DigivolveRows card={card} />}
    </GlassPanel>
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
    <div className="flex flex-col gap-2" data-testid="digivolve-rows">
      <div className="flex items-center justify-between">
        <span className="text-xs text-neutral-300">
          Digivolve conditions (same cost + level share one circle)
        </span>
        <GlassButton
          type="button"
          size="sm"
          blur={false}
          aria-label="Add digivolve condition"
          // the server's limit (ADR-091)
          disabled={rows.length >= CUSTOM_CARD_CONDITIONS_MAX}
          onClick={() =>
            update({
              digivolveConditions: [
                ...rows,
                rows.at(-1) ?? { color: card.color[0] ?? 'Red', cost: 1, level: 2 },
              ],
            })
          }
          className="h-[27px] min-h-0 rounded-[4px] px-2 text-xs"
        >
          <FontAwesomeIcon icon={faPlus} className="mr-1" />
          Condition
        </GlassButton>
      </div>
      {rows.map((row, i) => (
        <div
          key={i}
          data-testid="digivolve-row"
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,5rem)_minmax(0,5rem)_auto] items-center gap-2"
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
            onChange={(event) => setRow(i, { level: toInt(event.target.value) })}
            className="w-full"
          >
            <option value={NONE}>—</option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                from Lv.{level}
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

function EffectsPanel({ card }: { card: Card }) {
  const type = card.cardType as CreatorCardType;
  const sections = sectionsFor(type);
  return (
    <GlassPanel glare={false} className={panel} aria-labelledby="cc-effects">
      <h2 id="cc-effects" className={heading}>
        Effects
      </h2>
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
    </GlassPanel>
  );
}

/** All inputs of the creator, adapted to the card type. */
export function CustomCardEditor() {
  const card = useCustomCardStore((s) => s.card);
  return (
    <>
      <BasicsPanel card={card} />
      <StatsPanel card={card} />
      <EffectsPanel card={card} />
    </>
  );
}
