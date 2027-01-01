import { isCustomCardId } from '../customCards/ids';
import type { Card, CardRarity } from '../types/card';

/**
 * Deckbuilder card search (old SearchForm + `useDeckStates.filterCards`). Every set field narrows
 * the result (AND). String fields apply when non-empty, number fields when not `null`; unlike the
 * old app a `0` DP / play cost / digivolve cost / level does filter (divergence #18).
 */
export interface CardFilter {
  /** Substring of the base card number (case-insensitive). */
  cardNumber: string;
  /** Substring of the name (case-insensitive). */
  name: string;
  /** Exact DP. */
  dp: number | null;
  /** Substring of the card type (old `cardType.includes`): "Digimon" also finds "Digimon/Option". */
  cardType: string;
  /** Exact attribute. */
  attribute: string;
  /** Exact play / use cost. */
  playCost: number | null;
  /** Some digivolve condition has exactly this cost. */
  digivolveCost: number | null;
  /** Exact level. */
  level: number | null;
  /** Exact stage. */
  stage: string;
  /** Exact trait (trimmed, case-insensitive) among `digiType`. */
  trait: string;
  /** Substring of the illustrator (case-insensitive); cards without one never match. */
  illustrator: string;
  /** Exact rarity (`''` = any); cards without a known rarity never match a set one. */
  rarity: CardRarity | '';
  /** Substring of any of the 14 effect fields (case-insensitive). */
  effect: string;
  /** Up to three colours (`''` = unset); every set colour must be among the card's colours. */
  colors: readonly [string, string, string];
  /** Only cards with an ACE effect. */
  ace: boolean;
  /** `false` drops alt arts (unique number containing "_P" or "-E"). Default `true`. */
  altArts: boolean;
  /**
   * `true` also lists approved custom cards (`CUSTOM-…`, ADR-091). Default `false`: custom cards
   * are hidden in the search (human 2026-11-16).
   */
  custom: boolean;
}

export const EMPTY_FILTER: CardFilter = {
  cardNumber: '',
  name: '',
  dp: null,
  cardType: '',
  attribute: '',
  playCost: null,
  digivolveCost: null,
  level: null,
  stage: '',
  trait: '',
  illustrator: '',
  rarity: '',
  effect: '',
  colors: ['', '', ''],
  ace: false,
  altArts: true,
  custom: false,
};

/** At this many results the old app showed the empty state instead of the list. */
export const RESULT_LIMIT = 2000;

/** DP number input range (old SearchForm); the minimum means "unset". */
export const DP_MIN = -1000;
export const DP_MAX = 17000;
export const DP_STEP = 1000;

export const CARD_TYPES = ['Digimon', 'Digimon/Option', 'Digi-Egg', 'Option', 'Tamer'] as const;

/** Option group; the old selects gave `appmon` options a rgb(4,24,35) and `other` a rgb(54,54,54) background. */
export type OptionGroup = 'default' | 'appmon' | 'other';

export interface GroupedOption {
  value: string;
  group: OptionGroup;
}

/**
 * Every attribute of the card list (old select, plus what newer sets brought; checked against
 * upstream 2026-12-31, human request: "NO DATA" and the appmon "Entertainment" added). Upstream's
 * one "Ultimate" (BT24-075) is a data slip there, no attribute.
 */
export const ATTRIBUTES: readonly GroupedOption[] = [
  ...['Data', 'Free', 'NO DATA', 'Unknown', 'Variable', 'Vaccine', 'Virus'].map((value) => ({
    value,
    group: 'default' as const,
  })),
  ...['Entertainment', 'Game', 'God', 'Life', 'Navi', 'Social', 'System', 'Tool'].map((value) => ({
    value,
    group: 'appmon' as const,
  })),
];

/**
 * Every stage (upstream `form`) of the card list (old select, plus what newer sets brought;
 * checked against upstream 2026-12-31, human request: "Unknown" and "Unknown/Appmon" added).
 * Upstream's one "Virus" (EX3-011) is a data slip there, no stage.
 */
export const STAGES: readonly GroupedOption[] = [
  ...['In-Training', 'Rookie', 'Champion', 'Ultimate', 'Mega', 'Armor Form', 'Hybrid'].map(
    (value) => ({ value, group: 'default' as const }),
  ),
  ...['Appmon', 'Stnd./Appmon', 'Sup./Appmon', 'Ult./Appmon', 'God/Appmon', 'Unknown/Appmon'].map(
    (value) => ({ value, group: 'appmon' as const }),
  ),
  ...['D-Reaper', 'Eater', 'Unknown'].map((value) => ({ value, group: 'other' as const })),
];

export const PLAY_COSTS: readonly number[] = [...Array.from({ length: 17 }, (_, i) => i), 20];
export const DIGIVOLVE_COSTS: readonly number[] = Array.from({ length: 10 }, (_, i) => i);
export const LEVELS: readonly number[] = [2, 3, 4, 5, 6, 7];

/** Colour select options: emoji label and the glow colour of the select (old `getColor`). */
export const COLORS = [
  { value: 'Red', emoji: '🟥', hex: '#b02626' },
  { value: 'Yellow', emoji: '🟨', hex: '#cbbc2f' },
  { value: 'Green', emoji: '🟩', hex: '#0c8a3e' },
  { value: 'Blue', emoji: '🟦', hex: '#017fc2' },
  { value: 'Purple', emoji: '🟪', hex: '#7f2dbd' },
  { value: 'Black', emoji: '⬛', hex: '#212121' },
  { value: 'White', emoji: '⬜', hex: '#DBDBDB' },
] as const;

/** Label of the unset colour option. */
export const NO_COLOR_EMOJI = '🌈';

/** The 14 effect fields the effect text search looks at (old `compareEffectText`). */
const EFFECT_FIELDS = [
  'mainEffect',
  'inheritedEffect',
  'securityEffect',
  'specialDigivolve',
  'dnaDigivolve',
  'burstDigivolve',
  'digiXros',
  'linkEffect',
  'aceEffect',
  'rule',
  'assembly',
  'dualEffect',
  'optionCardColorRequirement',
  'optionCardEffect',
] as const satisfies readonly (keyof Card)[];

/** Precomputed per-card search keys; built once per card list. */
export interface SearchEntry {
  card: Card;
  name: string;
  /** Upper-case base number, `null` without one (never matches a number search). */
  number: string | null;
  illustrator: string | null;
  /** Upper-case effect fields joined with U+0000, so a search never spans two fields. */
  effect: string;
  traits: ReadonlySet<string>;
  digivolveCosts: ReadonlySet<number>;
  alt: boolean;
  /** A custom card (`CUSTOM-…`, ADR-091). */
  custom: boolean;
}

export type SearchIndex = readonly SearchEntry[];

const upper = (value: string | null) => (value === null ? null : value.toUpperCase());

/** One entry per card, in list order. */
export function buildSearchIndex(cards: readonly Card[]): SearchIndex {
  return cards.map((card) => ({
    card,
    name: card.name.toUpperCase(),
    number: upper(card.cardNumber),
    illustrator: upper(card.illustrator),
    effect: EFFECT_FIELDS.map((field) => card[field] ?? '')
      .join('\u0000')
      .toUpperCase(),
    traits: new Set(card.digiType.map((trait) => trait.trim().toUpperCase())),
    digivolveCosts: new Set(card.digivolveConditions.map((condition) => condition.cost)),
    alt: card.uniqueCardNumber.includes('_P') || card.uniqueCardNumber.includes('-E'),
    custom: isCustomCardId(card.uniqueCardNumber),
  }));
}

/**
 * The traits the indexed cards declare, each once, A–Z: the options of the deckbuilder's trait
 * search (human 2026-12-31). Compared like the filter (trimmed, case-insensitive); the first
 * spelling in list order is the one offered.
 */
export function searchTraits(index: SearchIndex): string[] {
  const byKey = new Map<string, string>();
  for (const { card } of index) {
    for (const raw of card.digiType) {
      const trait = raw.trim();
      const key = trait.toUpperCase();
      if (trait !== '' && !byKey.has(key)) byKey.set(key, trait);
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

/** True when nothing narrows the list (alt arts on, custom cards off, everything else unset). */
export function isFilterEmpty(filter: CardFilter): boolean {
  return (
    filter.cardNumber === '' &&
    filter.name === '' &&
    filter.dp === null &&
    filter.cardType === '' &&
    filter.attribute === '' &&
    filter.playCost === null &&
    filter.digivolveCost === null &&
    filter.level === null &&
    filter.stage === '' &&
    filter.trait === '' &&
    filter.illustrator === '' &&
    filter.rarity === '' &&
    filter.effect === '' &&
    filter.colors.every((color) => color === '') &&
    !filter.ace &&
    filter.altArts &&
    !filter.custom
  );
}

/**
 * Cards matching every set field, in index order, single pass. Afterwards consecutive cards with
 * the same unique number collapse to the first (old `filterDoubleCardNumbers`).
 */
export function filterCards(index: SearchIndex, filter: CardFilter): Card[] {
  const name = filter.name.toUpperCase();
  const number = filter.cardNumber.toUpperCase();
  const illustrator = filter.illustrator.toUpperCase();
  const effect = filter.effect.toUpperCase();
  const trait = filter.trait.trim().toUpperCase();
  const colors = filter.colors.filter((color) => color !== '');

  const out: Card[] = [];
  let previous: string | null = null;
  for (const entry of index) {
    const { card } = entry;
    if (name && !entry.name.includes(name)) continue;
    if (colors.some((color) => !card.color.includes(color))) continue;
    if (filter.cardType && !card.cardType.includes(filter.cardType)) continue;
    if (filter.stage && card.stage !== filter.stage) continue;
    if (filter.attribute && card.attribute !== filter.attribute) continue;
    if (filter.trait && !entry.traits.has(trait)) continue;
    if (filter.dp !== null && card.dp !== filter.dp) continue;
    if (filter.playCost !== null && card.playCost !== filter.playCost) continue;
    if (filter.digivolveCost !== null && !entry.digivolveCosts.has(filter.digivolveCost)) continue;
    if (filter.level !== null && card.level !== filter.level) continue;
    if (filter.rarity && card.rarity !== filter.rarity) continue;
    if (number && !(entry.number?.includes(number) ?? false)) continue;
    if (illustrator && !(entry.illustrator?.includes(illustrator) ?? false)) continue;
    if (effect && !entry.effect.includes(effect)) continue;
    if (filter.ace && !card.aceEffect) continue;
    if (!filter.altArts && entry.alt) continue;
    if (!filter.custom && entry.custom) continue;
    if (card.uniqueCardNumber === previous) continue;
    previous = card.uniqueCardNumber;
    out.push(card);
  }
  return out;
}

/** Text-like fields the old form applied 1400ms after the last change. */
const DEBOUNCED_FIELDS = ['cardNumber', 'name', 'dp', 'illustrator', 'effect'] as const;
const IMMEDIATE_FIELDS = [
  'cardType',
  'attribute',
  'playCost',
  'digivolveCost',
  'level',
  'stage',
  'trait',
  'rarity',
  'ace',
  'altArts',
  'custom',
] as const satisfies readonly (keyof CardFilter)[];

export const SEARCH_DEBOUNCE_MS = 1400;

/**
 * How the old form reacted to a form change (its two effects): `immediate` when a select,
 * checkbox or the trait changed (apply the whole new filter now), `debounced` when a text field
 * or DP changed (restart the 1400ms timer, which then applies the filter as it was at this
 * change). Both can be true. A pending timer survives immediate changes.
 */
export function filterChange(
  prev: CardFilter,
  next: CardFilter,
): { immediate: boolean; debounced: boolean } {
  return {
    immediate:
      IMMEDIATE_FIELDS.some((field) => prev[field] !== next[field]) ||
      prev.colors.some((color, i) => color !== next.colors[i]),
    debounced: DEBOUNCED_FIELDS.some((field) => prev[field] !== next[field]),
  };
}

export interface SearchScheduler {
  /** A form change: applies at once (selects etc.) and/or after the debounce (text fields). */
  change(next: CardFilter): void;
  /** CLEAR: everything unset except the current alt-arts and custom settings, applied at once. */
  clear(): CardFilter;
  /** Cancels a pending debounced run (unmount). */
  dispose(): void;
}

/**
 * Applies form changes like the old form (`filterChange`), with divergence #23 fixed: a debounced
 * run always applies the latest filter (a select change made meanwhile is never overwritten), and
 * CLEAR keeps the current alt-arts (and custom-card, ADR-091) setting. Timers are injected so the logic stays pure.
 */
export function createSearchScheduler(
  apply: (filter: CardFilter) => void,
  timers: {
    set: (run: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  },
  initial: CardFilter = EMPTY_FILTER,
): SearchScheduler {
  let current = initial;
  let pending: unknown;
  const cancel = () => {
    if (pending !== undefined) timers.clear(pending);
    pending = undefined;
  };
  const change = (next: CardFilter) => {
    const { immediate, debounced } = filterChange(current, next);
    current = next;
    if (debounced) {
      cancel();
      pending = timers.set(() => {
        pending = undefined;
        apply(current);
      }, SEARCH_DEBOUNCE_MS);
    }
    if (immediate) apply(current);
  };
  return {
    change,
    clear: () => {
      const next = { ...EMPTY_FILTER, altArts: current.altArts, custom: current.custom };
      cancel();
      current = next;
      apply(next);
      return next;
    },
    dispose: cancel,
  };
}
