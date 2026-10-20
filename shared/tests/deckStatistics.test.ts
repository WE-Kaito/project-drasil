import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  EMPTY_STATISTICS,
  FALLBACK_CARD,
  colorStripe,
  colorStripeFromCounts,
  deckStatistics,
  indexCards,
  isDeckStatistics,
  parseDraft,
  serializeDraft,
  statisticsColors,
  statisticsLevels,
  type Card,
} from '../src';

const card = (id: string, cardType: string, color: string[], level: number | null): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0]!,
  cardType,
  color,
  level,
});

const cards = [
  card('D3', 'Digimon', ['Red'], 3),
  card('D5', 'Digimon', ['Red', 'Blue'], 5),
  card('D7', 'Digimon', ['White'], 7),
  card('T', 'Tamer', ['Yellow'], null),
  card('O', 'Option', ['Purple'], null),
  card('E', 'Digi-Egg', ['Green', 'Black'], 2),
  card('DO', 'Digimon/Option', ['Red'], 4),
];
const index = indexCards(cards);

describe('deckStatistics', () => {
  it('empty deck', () => expect(deckStatistics([], [], index)).toEqual(EMPTY_STATISTICS));

  it('counts sizes, types, levels and colours', () => {
    const stats = deckStatistics(['D3', 'D3', 'D5', 'D7', 'T', 'O', 'DO'], ['E', 'E'], index);
    expect(stats).toEqual({
      main: 7,
      egg: 2,
      digimon: 4,
      tamer: 1,
      option: 1,
      lv3: 2,
      lv4: 0,
      lv5: 1,
      lv6: 0,
      lv7: 1,
      red: 4,
      blue: 1,
      green: 2,
      yellow: 1,
      purple: 1,
      black: 2,
      white: 1,
    });
  });

  it('Digimon/Option is not a type count and not in the level chart', () => {
    const stats = deckStatistics(['DO'], [], index);
    expect(stats.digimon + stats.option + stats.tamer).toBe(0);
    expect(stats.lv4).toBe(0);
  });

  it('types and levels from the main deck only, colours from both', () => {
    const stats = deckStatistics([], ['D3'], index);
    expect(stats.digimon).toBe(0);
    expect(stats.lv3).toBe(0);
    expect(stats.red).toBe(1);
    expect(stats.egg).toBe(1);
  });

  it('unknown ids: base art, else the fallback card (a Digimon without colour)', () => {
    const stats = deckStatistics(['D3_P9', 'NOPE-1'], [], index);
    expect(stats.digimon).toBe(2);
    expect(stats.lv3).toBe(1);
    expect(stats.red).toBe(1);
  });

  it('matches the card-based stripe', () => {
    const main = ['D3', 'D5', 'D7', 'T'];
    const egg = ['E'];
    const resolved = [...main, ...egg].map((id) => index.byId.get(id)!);
    expect(colorStripeFromCounts(statisticsColors(deckStatistics(main, egg, index)))).toEqual(
      colorStripe(resolved),
    );
  });

  it('level list in chart order', () => {
    expect(statisticsLevels({ ...EMPTY_STATISTICS, lv3: 1, lv7: 4 })).toEqual([1, 0, 0, 0, 4]);
  });
});

describe('isDeckStatistics', () => {
  it('accepts complete statistics', () => expect(isDeckStatistics(EMPTY_STATISTICS)).toBe(true));
  it('rejects the column default {}', () => expect(isDeckStatistics({})).toBe(false));
  it('rejects non-integers and negatives', () => {
    expect(isDeckStatistics({ ...EMPTY_STATISTICS, red: 1.5 })).toBe(false);
    expect(isDeckStatistics({ ...EMPTY_STATISTICS, red: -1 })).toBe(false);
    expect(isDeckStatistics(null)).toBe(false);
  });
});

describe('deck draft', () => {
  const draft = {
    name: 'Draft',
    main: ['BT1-009', 'BT1-009'],
    egg: ['ST7-01'],
    coverCardNumber: 'BT1-009',
    mainSleeveId: 'guilmon',
    eggSleeveId: 'koromon',
  };

  it('round-trips', () => expect(parseDraft(serializeDraft(draft))).toEqual(draft));
  it('missing → null', () => expect(parseDraft(null)).toBeNull());
  it('not JSON → null', () => expect(parseDraft('{oops')).toBeNull());
  it('not an object → null', () => {
    expect(parseDraft('[]')).toBeNull();
    expect(parseDraft('"x"')).toBeNull();
  });
  it('malformed lists → null', () => {
    expect(parseDraft(JSON.stringify({ ...draft, main: 'x' }))).toBeNull();
    expect(parseDraft(JSON.stringify({ ...draft, egg: [1] }))).toBeNull();
    expect(parseDraft(JSON.stringify({ ...draft, main: Array(51).fill('A') }))).toBeNull();
  });
  it('a name is required', () =>
    expect(parseDraft(JSON.stringify({ ...draft, name: 3 }))).toBeNull());
  it('unknown sleeves fall back to the defaults, missing cover to null', () => {
    const parsed = parseDraft(
      JSON.stringify({ ...draft, mainSleeveId: 'nope', eggSleeveId: 7, coverCardNumber: '' }),
    );
    expect(parsed).toMatchObject({
      mainSleeveId: 'default',
      eggSleeveId: 'default',
      coverCardNumber: null,
    });
  });
  it('cuts an over-long name', () =>
    expect(parseDraft(JSON.stringify({ ...draft, name: 'x'.repeat(50) }))?.name).toHaveLength(35));
  it('empty draft is a "New Deck"', () => expect(EMPTY_DRAFT.name).toBe('New Deck'));
});
