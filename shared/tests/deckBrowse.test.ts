import { describe, expect, it } from 'vitest';
import {
  BROWSE_PAGE_SIZE,
  EMPTY_BROWSE_FILTER,
  EMPTY_STATISTICS,
  FALLBACK_CARD,
  browsePageCount,
  browseSearchParams,
  cardSetTraits,
  compareBrowseOrder,
  deckTraits,
  indexCards,
  isUnfilteredBrowse,
  matchesBrowseFilter,
  matchesColors,
  parseBrowseQuery,
  traitKey,
  type Card,
} from '../src';

const card = (id: string, digiType: string[]): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0]!,
  digiType,
});

const index = indexCards([
  card('BT1-001', ['Dragon', ' Vaccine ']),
  card('BT1-002', ['dragon', 'Data']),
  card('BT1-003', []),
]);

describe('traits', () => {
  it('traitKey trims and upper-cases', () => {
    expect(traitKey('  Dark Animal ')).toBe('DARK ANIMAL');
  });

  it('deckTraits: unique keys over main and egg, sorted; alt arts resolve to their base', () => {
    expect(deckTraits(['BT1-001', 'BT1-001_P1'], ['BT1-002'], index)).toEqual([
      'DATA',
      'DRAGON',
      'VACCINE',
    ]);
  });

  it('deckTraits: unknown cards (fallback) and trait-less cards add nothing', () => {
    expect(deckTraits(['XX-999', 'BT1-003'], [], index)).toEqual([]);
  });

  it('cardSetTraits: one label per key (first spelling), sorted case-insensitively', () => {
    expect(cardSetTraits([...index.byId.values()])).toEqual(['Data', 'Dragon', 'Vaccine']);
  });
});

describe('matchesColors', () => {
  const stats = { ...EMPTY_STATISTICS, red: 4, blue: 1 };

  it('no colour checked = no filter in both modes', () => {
    expect(matchesColors(stats, [], 'exclude')).toBe(true);
    expect(matchesColors(stats, [], 'include')).toBe(true);
  });

  it('exclude hides decks holding any checked colour', () => {
    expect(matchesColors(stats, ['green'], 'exclude')).toBe(true);
    expect(matchesColors(stats, ['green', 'blue'], 'exclude')).toBe(false);
  });

  it('include needs every checked colour', () => {
    expect(matchesColors(stats, ['red', 'blue'], 'include')).toBe(true);
    expect(matchesColors(stats, ['red', 'green'], 'include')).toBe(false);
  });

  it('a missing count (statistics from before 0005) counts as 0', () => {
    expect(matchesColors({} as typeof stats, ['red'], 'include')).toBe(false);
    expect(matchesColors({} as typeof stats, ['red'], 'exclude')).toBe(true);
  });
});

describe('matchesBrowseFilter', () => {
  const deck = {
    name: 'Red Dragons',
    statistics: { ...EMPTY_STATISTICS, red: 10 },
    traits: ['DRAGON'],
    allowedFormats: ['standard', 'unlimited'],
  };
  const f = (over: Partial<typeof EMPTY_BROWSE_FILTER>) => ({ ...EMPTY_BROWSE_FILTER, ...over });

  it('the empty filter matches everything', () => {
    expect(matchesBrowseFilter(deck, EMPTY_BROWSE_FILTER)).toBe(true);
  });

  it('name: case-insensitive substring', () => {
    expect(matchesBrowseFilter(deck, f({ name: 'd drag' }))).toBe(true);
    expect(matchesBrowseFilter(deck, f({ name: 'blue' }))).toBe(false);
  });

  it('trait: by key; rows without traits yet never match a trait', () => {
    expect(matchesBrowseFilter(deck, f({ trait: 'dragon ' }))).toBe(true);
    expect(matchesBrowseFilter(deck, f({ trait: 'Data' }))).toBe(false);
    expect(matchesBrowseFilter({ ...deck, traits: null }, f({ trait: 'Dragon' }))).toBe(false);
  });

  it('format: among the allowed formats', () => {
    expect(matchesBrowseFilter(deck, f({ format: 'standard' }))).toBe(true);
    expect(matchesBrowseFilter(deck, f({ format: 'pauper' }))).toBe(false);
  });

  it('colours', () => {
    expect(matchesBrowseFilter(deck, f({ colors: ['red'] }))).toBe(false);
    expect(matchesBrowseFilter(deck, f({ colors: ['red'], colorMode: 'include' }))).toBe(true);
  });
});

describe('compareBrowseOrder', () => {
  it('votes desc, then created desc, then id desc', () => {
    const items = [
      { id: 'a', votes: 1, createdAt: '2026-11-01T00:00:00Z' },
      { id: 'b', votes: 3, createdAt: '2026-10-01T00:00:00Z' },
      { id: 'c', votes: 1, createdAt: '2026-11-05T00:00:00Z' },
      { id: 'd', votes: 1, createdAt: '2026-11-05T00:00:00Z' },
    ];
    expect([...items].sort(compareBrowseOrder).map((i) => i.id)).toEqual(['b', 'd', 'c', 'a']);
  });
});

describe('browse query', () => {
  it('parse: defaults', () => {
    expect(parseBrowseQuery({})).toEqual({
      filter: EMPTY_BROWSE_FILTER,
      page: 1,
      pageSize: BROWSE_PAGE_SIZE,
    });
  });

  it('parse: drops unknown values, orders colours, caps the page size', () => {
    const q = parseBrowseQuery({
      name: '  Dra ',
      colors: 'white,red,pink,red',
      colorMode: 'include',
      trait: ' Dragon',
      format: 'pauper',
      page: '3',
      pageSize: '500',
    });
    expect(q).toEqual({
      filter: {
        name: 'Dra',
        colors: ['red', 'white'],
        colorMode: 'include',
        trait: 'Dragon',
        format: 'pauper',
      },
      page: 3,
      pageSize: BROWSE_PAGE_SIZE,
    });
    expect(parseBrowseQuery({ format: 'vintage', page: '0', pageSize: '-1' })).toMatchObject({
      filter: { format: null },
      page: 1,
      pageSize: BROWSE_PAGE_SIZE,
    });
  });

  it('search params round-trip through parse', () => {
    const query = {
      filter: {
        name: 'x',
        colors: ['blue' as const],
        colorMode: 'include' as const,
        trait: 'Data',
        format: 'highlander' as const,
      },
      page: 2,
      pageSize: 10,
    };
    const params = browseSearchParams(query);
    expect(parseBrowseQuery(Object.fromEntries(params))).toEqual(query);
    expect(
      browseSearchParams({ filter: EMPTY_BROWSE_FILTER, page: 1, pageSize: 20 }).toString(),
    ).toBe('page=1&pageSize=20');
  });

  it('page count', () => {
    expect(browsePageCount(0, 20)).toBe(1);
    expect(browsePageCount(41, 20)).toBe(3);
  });
});

describe('isUnfilteredBrowse', () => {
  it('holds for the empty filter, also in the other colour mode or with a blank name', () => {
    expect(isUnfilteredBrowse(EMPTY_BROWSE_FILTER)).toBe(true);
    expect(isUnfilteredBrowse({ ...EMPTY_BROWSE_FILTER, colorMode: 'include' })).toBe(true);
    expect(isUnfilteredBrowse({ ...EMPTY_BROWSE_FILTER, name: '  ' })).toBe(true);
  });
  it('fails as soon as one filter is set', () => {
    expect(isUnfilteredBrowse({ ...EMPTY_BROWSE_FILTER, name: 'x' })).toBe(false);
    expect(isUnfilteredBrowse({ ...EMPTY_BROWSE_FILTER, colors: ['red'] })).toBe(false);
    expect(isUnfilteredBrowse({ ...EMPTY_BROWSE_FILTER, trait: 'Dragon' })).toBe(false);
    expect(isUnfilteredBrowse({ ...EMPTY_BROWSE_FILTER, format: 'pauper' })).toBe(false);
  });
});
