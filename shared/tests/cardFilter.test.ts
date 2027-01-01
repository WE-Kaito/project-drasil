import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ATTRIBUTES,
  CARD_TYPES,
  COLORS,
  DIGIVOLVE_COSTS,
  EMPTY_FILTER,
  FALLBACK_CARD,
  LEVELS,
  PLAY_COSTS,
  RESULT_LIMIT,
  STAGES,
  buildSearchIndex,
  createSearchScheduler,
  filterCards,
  filterChange,
  isFilterEmpty,
  searchTraits,
  type Card,
  type CardFilter,
} from '../src';

const card = (id: string, over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0]!,
  name: `Card ${id}`,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  color: ['Red'],
  digiType: [],
  digivolveConditions: [],
  mainEffect: null,
  illustrator: null,
  rarity: null,
  dp: null,
  playCost: null,
  level: null,
  attribute: null,
  stage: null,
  ...over,
});

const ids = (cards: readonly Card[]) => cards.map((c) => c.uniqueCardNumber);
const run = (cards: Card[], over: Partial<CardFilter>) =>
  ids(filterCards(buildSearchIndex(cards), { ...EMPTY_FILTER, ...over }));

describe('isFilterEmpty', () => {
  it('true for the empty filter', () => expect(isFilterEmpty(EMPTY_FILTER)).toBe(true));
  it('alt arts off counts as a filter', () =>
    expect(isFilterEmpty({ ...EMPTY_FILTER, altArts: false })).toBe(false));
  it('a 0 value counts as a filter', () =>
    expect(isFilterEmpty({ ...EMPTY_FILTER, playCost: 0 })).toBe(false));
  it('a colour counts as a filter', () =>
    expect(isFilterEmpty({ ...EMPTY_FILTER, colors: ['', 'Red', ''] })).toBe(false));
  it('ACE counts as a filter', () =>
    expect(isFilterEmpty({ ...EMPTY_FILTER, ace: true })).toBe(false));
  it('a rarity counts as a filter', () =>
    expect(isFilterEmpty({ ...EMPTY_FILTER, rarity: 'SEC' })).toBe(false));
});

describe('filterCards', () => {
  it('empty filter keeps everything in order', () => {
    expect(run([card('B'), card('A')], {})).toEqual(['B', 'A']);
  });

  it('name: case-insensitive substring', () => {
    const cards = [card('A', { name: 'Agumon' }), card('B', { name: 'Gabumon' })];
    expect(run(cards, { name: 'gum' })).toEqual(['A']);
    expect(run(cards, { name: 'MON' })).toEqual(['A', 'B']);
  });

  it('set number: substring of the base number, case-insensitive', () => {
    const cards = [card('BT1-009'), card('ST7-09_P1'), card('EX1-001')];
    expect(run(cards, { cardNumber: 'bt1' })).toEqual(['BT1-009']);
    expect(run(cards, { cardNumber: '09' })).toEqual(['BT1-009', 'ST7-09_P1']);
  });

  it('set number: cards without a base number never match', () => {
    expect(run([card('A', { cardNumber: null })], { cardNumber: 'A' })).toEqual([]);
  });

  it('dp: exact, 0 filters (divergence)', () => {
    const cards = [card('A', { dp: 0 }), card('B', { dp: 1000 }), card('C', { dp: null })];
    expect(run(cards, { dp: 1000 })).toEqual(['B']);
    expect(run(cards, { dp: 0 })).toEqual(['A']);
  });

  it('type: substring (Digimon also finds Digimon/Option)', () => {
    const cards = [
      card('A', { cardType: 'Digimon' }),
      card('B', { cardType: 'Digimon/Option' }),
      card('C', { cardType: 'Option' }),
    ];
    expect(run(cards, { cardType: 'Digimon' })).toEqual(['A', 'B']);
    expect(run(cards, { cardType: 'Option' })).toEqual(['B', 'C']);
  });

  it('attribute: exact', () => {
    const cards = [card('A', { attribute: 'Virus' }), card('B', { attribute: 'Vaccine' })];
    expect(run(cards, { attribute: 'Virus' })).toEqual(['A']);
    expect(run(cards, { attribute: 'virus' })).toEqual([]);
  });

  it('play cost: exact, 0 filters', () => {
    const cards = [card('A', { playCost: 0 }), card('B', { playCost: 3 }), card('C')];
    expect(run(cards, { playCost: 3 })).toEqual(['B']);
    expect(run(cards, { playCost: 0 })).toEqual(['A']);
  });

  it('digivolve cost: any condition, 0 filters', () => {
    const cards = [
      card('A', {
        digivolveConditions: [
          { color: 'Red', cost: 2, level: '3' },
          { color: 'Blue', cost: 0, level: '3' },
        ],
      }),
      card('B', { digivolveConditions: [{ color: 'Red', cost: 3, level: '4' }] }),
      card('C'),
    ];
    expect(run(cards, { digivolveCost: 2 })).toEqual(['A']);
    expect(run(cards, { digivolveCost: 0 })).toEqual(['A']);
    expect(run(cards, { digivolveCost: 3 })).toEqual(['B']);
  });

  it('level: exact, 0 filters', () => {
    const cards = [card('A', { level: 3 }), card('B', { level: 0 }), card('C', { level: null })];
    expect(run(cards, { level: 3 })).toEqual(['A']);
    expect(run(cards, { level: 0 })).toEqual(['B']);
  });

  it('stage: exact', () => {
    const cards = [card('A', { stage: 'Rookie' }), card('B', { stage: 'Mega' })];
    expect(run(cards, { stage: 'Mega' })).toEqual(['B']);
  });

  it('searchTraits: every declared trait once, trimmed, A–Z without regard to case', () => {
    const cards = [
      card('A', { digiType: ['Royal Knight', ' Holy Warrior '] }),
      card('B', { digiType: ['dragon', 'ROYAL KNIGHT', ''] }),
      card('C', { digiType: [] }),
      card('D', { digiType: ['Dragon', 'X Antibody'] }),
    ];
    expect(searchTraits(buildSearchIndex(cards))).toEqual([
      'dragon',
      'Holy Warrior',
      'Royal Knight',
      'X Antibody',
    ]);
    expect(searchTraits([])).toEqual([]);
  });

  it('trait: exact after trim, case-insensitive', () => {
    const cards = [
      card('A', { digiType: ['Royal Knight ', 'Holy Warrior'] }),
      card('B', { digiType: ['Royal Knights'] }),
    ];
    expect(run(cards, { trait: '  royal knight' })).toEqual(['A']);
    expect(run(cards, { trait: 'Royal' })).toEqual([]);
  });

  it('rarity: exact; cards without a rarity only without the filter', () => {
    const cards = [
      card('A', { rarity: 'C' }),
      card('B', { rarity: 'SR' }),
      card('C', { rarity: null }),
      card('D', { rarity: 'SEC' }),
    ];
    expect(run(cards, { rarity: 'SR' })).toEqual(['B']);
    expect(run(cards, { rarity: 'C' })).toEqual(['A']);
    expect(run(cards, { rarity: 'P' })).toEqual([]);
    expect(run(cards, { rarity: '' })).toEqual(['A', 'B', 'C', 'D']);
  });

  it('illustrator: substring, null-safe', () => {
    const cards = [card('A', { illustrator: 'Tamer Artist' }), card('B', { illustrator: null })];
    expect(run(cards, { illustrator: 'artist' })).toEqual(['A']);
  });

  it('effect: OR over the effect fields, case-insensitive', () => {
    const cards = [
      card('A', { mainEffect: 'Delete 1' }),
      card('B', { inheritedEffect: 'gets +1000 DP' }),
      card('C', { optionCardEffect: 'Draw 2' }),
      card('D', { aceEffect: 'Overflow <-4>' }),
      card('E', { securityEffect: 'Play this card' }),
      card('F', { linkEffect: 'Rush' }),
    ];
    expect(run(cards, { effect: 'delete' })).toEqual(['A']);
    expect(run(cards, { effect: 'DP' })).toEqual(['B']);
    expect(run(cards, { effect: 'draw' })).toEqual(['C']);
    expect(run(cards, { effect: 'overflow' })).toEqual(['D']);
    expect(run(cards, { effect: 'play this' })).toEqual(['E']);
    expect(run(cards, { effect: 'rush' })).toEqual(['F']);
  });

  it('effect: every one of the 14 fields is searched', () => {
    const fields = [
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
    ] as const;
    const cards = fields.map((field) => card(field, { [field]: 'needle' }));
    expect(run(cards, { effect: 'NEEDLE' })).toHaveLength(14);
  });

  it('effect: a match never spans two fields', () => {
    const cards = [card('A', { mainEffect: 'abc', inheritedEffect: 'def' })];
    expect(run(cards, { effect: 'cd' })).toEqual([]);
  });

  it('effect: not searched in name or link requirement', () => {
    const cards = [card('A', { name: 'needle', linkRequirement: 'needle' })];
    expect(run(cards, { effect: 'needle' })).toEqual([]);
  });

  it('colours: every set colour must be present (AND)', () => {
    const cards = [
      card('A', { color: ['Red'] }),
      card('B', { color: ['Red', 'Blue'] }),
      card('C', { color: ['Blue'] }),
    ];
    expect(run(cards, { colors: ['Red', '', ''] })).toEqual(['A', 'B']);
    expect(run(cards, { colors: ['Red', 'Blue', ''] })).toEqual(['B']);
    expect(run(cards, { colors: ['', '', 'Blue'] })).toEqual(['B', 'C']);
    expect(run(cards, { colors: ['Red', 'Blue', 'Green'] })).toEqual([]);
  });

  it('ACE: only cards with an ACE effect', () => {
    const cards = [card('A', { aceEffect: 'Overflow' }), card('B'), card('C', { aceEffect: '' })];
    expect(run(cards, { ace: true })).toEqual(['A']);
  });

  it('alt arts off drops "_P" and "-E" ids', () => {
    const cards = [card('BT1-009'), card('BT1-009_P1'), card('P-001-E'), card('EX1-001')];
    expect(run(cards, { altArts: false })).toEqual(['BT1-009', 'EX1-001']);
    expect(run(cards, { altArts: true })).toHaveLength(4);
  });

  it('drops consecutive duplicate unique numbers only', () => {
    const cards = [card('A'), card('A'), card('B'), card('A')];
    expect(run(cards, {})).toEqual(['A', 'B', 'A']);
  });

  it('duplicates become consecutive after filtering and collapse', () => {
    const cards = [card('A', { level: 3 }), card('B'), card('A', { level: 3 })];
    expect(run(cards, { level: 3 })).toEqual(['A']);
  });

  it('fields combine with AND', () => {
    const cards = [
      card('A', { name: 'Agumon', level: 3, color: ['Red'] }),
      card('B', { name: 'Agumon', level: 4, color: ['Red'] }),
      card('C', { name: 'Gabumon', level: 3, color: ['Blue'] }),
    ];
    expect(run(cards, { name: 'agu', level: 3 })).toEqual(['A']);
    expect(run(cards, { level: 3, colors: ['Blue', '', ''] })).toEqual(['C']);
  });

  it('a whitespace name is a real filter (old truthiness)', () => {
    const cards = [card('A', { name: 'War Greymon' }), card('B', { name: 'Agumon' })];
    expect(run(cards, { name: ' ' })).toEqual(['A']);
  });

  it('returns the card objects of the index', () => {
    const a = card('A');
    expect(filterCards(buildSearchIndex([a]), EMPTY_FILTER)[0]).toBe(a);
  });
});

describe('search options', () => {
  it('match the old selects', () => {
    expect(CARD_TYPES).toEqual(['Digimon', 'Digimon/Option', 'Digi-Egg', 'Option', 'Tamer']);
    // plus what newer sets brought (checked against upstream 2026-12-31): "NO DATA",
    // "Entertainment"; stages "Unknown", "Unknown/Appmon"
    expect(ATTRIBUTES.filter((a) => a.group === 'default').map((a) => a.value)).toEqual([
      'Data',
      'Free',
      'NO DATA',
      'Unknown',
      'Variable',
      'Vaccine',
      'Virus',
    ]);
    expect(ATTRIBUTES.filter((a) => a.group === 'appmon').map((a) => a.value)).toEqual([
      'Entertainment',
      'Game',
      'God',
      'Life',
      'Navi',
      'Social',
      'System',
      'Tool',
    ]);
    expect(STAGES.filter((s) => s.group === 'other').map((s) => s.value)).toEqual([
      'D-Reaper',
      'Eater',
      'Unknown',
    ]);
    expect(STAGES.filter((s) => s.group === 'appmon').map((s) => s.value)).toContain(
      'Unknown/Appmon',
    );
    expect(STAGES).toHaveLength(16);
    expect(PLAY_COSTS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20]);
    expect(DIGIVOLVE_COSTS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(LEVELS).toEqual([2, 3, 4, 5, 6, 7]);
    expect(COLORS.map((c) => c.hex)).toEqual([
      '#b02626',
      '#cbbc2f',
      '#0c8a3e',
      '#017fc2',
      '#7f2dbd',
      '#212121',
      '#DBDBDB',
    ]);
    expect(RESULT_LIMIT).toBe(2000);
  });
});

describe('filterChange', () => {
  const change = (over: Partial<CardFilter>) =>
    filterChange(EMPTY_FILTER, { ...EMPTY_FILTER, ...over });

  it.each([
    ['name', { name: 'a' }],
    ['set number', { cardNumber: 'a' }],
    ['dp', { dp: 1000 }],
    ['illustrator', { illustrator: 'a' }],
    ['effect', { effect: 'a' }],
  ] as const)('%s is debounced', (_, over) =>
    expect(change(over)).toEqual({ immediate: false, debounced: true }),
  );

  it.each([
    ['type', { cardType: 'Tamer' }],
    ['attribute', { attribute: 'Data' }],
    ['rarity', { rarity: 'U' }],
    ['play cost', { playCost: 0 }],
    ['digivolve cost', { digivolveCost: 1 }],
    ['level', { level: 3 }],
    ['stage', { stage: 'Mega' }],
    ['trait', { trait: 'x' }],
    ['ace', { ace: true }],
    ['alt arts', { altArts: false }],
    ['colour', { colors: ['', '', 'Red'] as const }],
  ] as const)('%s applies immediately', (_, over) =>
    expect(change(over)).toEqual({ immediate: true, debounced: false }),
  );

  it('both at once (CLEAR)', () => {
    const prev = { ...EMPTY_FILTER, name: 'a', level: 3 };
    expect(filterChange(prev, EMPTY_FILTER)).toEqual({ immediate: true, debounced: true });
  });

  it('no change', () => expect(change({})).toEqual({ immediate: false, debounced: false }));
});

describe('createSearchScheduler (divergence #23 fixed)', () => {
  const setup = () => {
    vi.useFakeTimers();
    const applied: CardFilter[] = [];
    const scheduler = createSearchScheduler((f) => applied.push(f), {
      set: (run, ms) => setTimeout(run, ms),
      clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
    return { applied, scheduler };
  };
  afterEach(() => vi.useRealTimers());

  it('text applies after 1400ms, restarted by further typing', () => {
    const { applied, scheduler } = setup();
    scheduler.change({ ...EMPTY_FILTER, name: 'a' });
    vi.advanceTimersByTime(1000);
    scheduler.change({ ...EMPTY_FILTER, name: 'ag' });
    vi.advanceTimersByTime(1399);
    expect(applied).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(applied.map((f) => f.name)).toEqual(['ag']);
  });

  it('a pending text run after a select change applies both', () => {
    const { applied, scheduler } = setup();
    const typed = { ...EMPTY_FILTER, name: 'agu' };
    scheduler.change(typed);
    scheduler.change({ ...typed, level: 3 });
    expect(applied.at(-1)).toMatchObject({ name: 'agu', level: 3 });
    vi.advanceTimersByTime(1400);
    expect(applied.at(-1)).toMatchObject({ name: 'agu', level: 3 });
    expect(applied.every((f) => f.level === 3)).toBe(true);
  });

  it('CLEAR keeps alt arts off and cancels a pending text run', () => {
    const { applied, scheduler } = setup();
    scheduler.change({ ...EMPTY_FILTER, altArts: false });
    scheduler.change({ ...EMPTY_FILTER, altArts: false, name: 'x', level: 4 });
    const cleared = scheduler.clear();
    expect(cleared).toEqual({ ...EMPTY_FILTER, altArts: false });
    expect(applied.at(-1)).toEqual({ ...EMPTY_FILTER, altArts: false });
    vi.advanceTimersByTime(2000);
    expect(applied.at(-1)).toEqual({ ...EMPTY_FILTER, altArts: false });
    expect(applied.some((f) => f.altArts)).toBe(false);
  });
});
