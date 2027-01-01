import { describe, expect, it } from 'vitest';
import {
  DECK_FORMATS,
  FALLBACK_CARD,
  STARTER_DECKS,
  allowedFormats,
  deckReadiness,
  expandDeck,
  formatBlock,
  formatBlockReason,
  hasDuplicateNumbers,
  indexCards,
  isDeckFormat,
  normalizeFormats,
  quickPlayBlocker,
  type Card,
  type CardRarity,
} from '../src';

const card = (id: string, rarity: CardRarity | null, over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0]!,
  name: id,
  rarity,
  ...over,
});

/** 50 distinct commons C-1 … C-50 and an uncommon egg. */
const commons = Array.from({ length: 50 }, (_, i) => `C-${i + 1}`);
const cards: Card[] = [
  ...commons.map((id) => card(id, 'C')),
  card('U-1', 'U'),
  card('U-1_P1', 'U'),
  card('R-1', 'R'),
  card('SR-1', 'SR'),
  card('SEC-1', 'SEC'),
  card('P-1', 'P'),
  card('X-1', null),
  card('EGG-1', 'U', { cardType: 'Digi-Egg' }),
  card('EGG-2', 'R', { cardType: 'Digi-Egg' }),
  // Ban / restriction list entries with a common rarity, so only the list decides.
  card('BT5-109', 'C'),
  card('BT16-011', 'C'),
  card('BT16-011_P1', 'C'),
  card('EX2-007', 'C'),
  card('EX7-064', 'C'),
];
const index = indexCards(cards);

/** `commons` with the last `ids.length` entries replaced by `ids`. */
const main = (...ids: string[]) => [...commons.slice(0, 50 - ids.length), ...ids];

describe('allowedFormats', () => {
  it('50 distinct commons: every format', () => {
    expect(allowedFormats({ main: commons, egg: ['EGG-1'] }, index)).toEqual([...DECK_FORMATS]);
  });

  it('order is always DECK_FORMATS order', () => {
    expect(DECK_FORMATS).toEqual(['standard', 'unlimited', 'highlander', 'pauper']);
  });

  it('main deck not exactly 50 cards: nothing (the base rule of every format)', () => {
    expect(allowedFormats({ main: commons.slice(1), egg: [] }, index)).toEqual([]);
    expect(allowedFormats({ main: [...commons, 'C-1'], egg: [] }, index)).toEqual([]);
    expect(allowedFormats({ main: [], egg: [] }, index)).toEqual([]);
  });

  it('the egg deck size is not a format rule (a save rule)', () => {
    const egg = ['EGG-1', 'EGG-1', 'EGG-1', 'EGG-1', 'EGG-1', 'EGG-1'];
    expect(allowedFormats({ main: commons, egg }, index)).toEqual([
      'standard',
      'unlimited',
      'pauper',
    ]);
  });

  it('a banned card: unlimited only (pauper and highlander keep the ban list)', () => {
    expect(allowedFormats({ main: main('BT5-109'), egg: [] }, index)).toEqual(['unlimited']);
    expect(allowedFormats({ main: commons, egg: ['BT5-109'] }, index)).toEqual(['unlimited']);
  });

  it('a one-copy card twice (also as alt art): unlimited only', () => {
    expect(allowedFormats({ main: main('BT16-011', 'BT16-011_P1'), egg: [] }, index)).toEqual([
      'unlimited',
    ]);
    // once is fine everywhere
    expect(allowedFormats({ main: main('BT16-011'), egg: [] }, index)).toEqual([...DECK_FORMATS]);
  });

  it('a choice restriction pair: unlimited only', () => {
    expect(allowedFormats({ main: main('EX2-007', 'EX7-064'), egg: [] }, index)).toEqual([
      'unlimited',
    ]);
  });

  it('highlander: a second copy of a card number (alt art too, main or egg) blocks it', () => {
    const twice = { main: main('C-1'), egg: [] };
    expect(allowedFormats(twice, index)).toEqual(['standard', 'unlimited', 'pauper']);
    const alt = { main: main('U-1', 'U-1_P1'), egg: [] };
    expect(allowedFormats(alt, index)).toEqual(['standard', 'unlimited', 'pauper']);
    const eggs = { main: commons, egg: ['EGG-1', 'EGG-1'] };
    expect(formatBlock('highlander', eggs, index)).toBe('duplicates');
  });

  it('highlander has no exemption for "any number of copies" cards', () => {
    expect(hasDuplicateNumbers({ main: ['BT11-061', 'BT11-061'], egg: [] })).toBe(true);
  });

  it('pauper: every main and egg entry must be C or U', () => {
    for (const id of ['R-1', 'SR-1', 'SEC-1', 'P-1']) {
      expect(allowedFormats({ main: main(id), egg: [] }, index), id).toEqual([
        'standard',
        'unlimited',
        'highlander',
      ]);
    }
    expect(formatBlock('pauper', { main: commons, egg: ['EGG-2'] }, index)).toBe('rarity');
    expect(formatBlock('pauper', { main: main('U-1'), egg: ['EGG-1'] }, index)).toBeNull();
  });

  it('pauper: no rarity or an unknown card fails; an unknown alt art takes its base art', () => {
    expect(formatBlock('pauper', { main: main('X-1'), egg: [] }, index)).toBe('rarity');
    expect(formatBlock('pauper', { main: main('NOPE-9'), egg: [] }, index)).toBe('rarity');
    expect(formatBlock('pauper', { main: main('U-1_P7'), egg: [] }, index)).toBeNull();
  });

  it('a card stored before the rarity mapping (no rarity key) fails pauper', () => {
    const { rarity: _drop, ...old } = card('OLD-1', 'C');
    const idx = indexCards([...cards, old as Card]);
    expect(formatBlock('pauper', { main: main('OLD-1'), egg: [] }, idx)).toBe('rarity');
  });

  it('checks in order: incomplete, ban list, duplicates, rarity', () => {
    const all = { main: [...commons.slice(0, 46), 'BT5-109', 'R-1', 'R-1'], egg: [] };
    expect(formatBlock('highlander', all, index)).toBe('incomplete');
    const full = { main: [...commons.slice(0, 47), 'BT5-109', 'R-1', 'R-1'], egg: [] };
    expect(formatBlock('highlander', full, index)).toBe('banlist');
    expect(formatBlock('pauper', full, index)).toBe('banlist');
    expect(formatBlock('unlimited', full, index)).toBeNull();
    const dupRare = { main: main('R-1', 'R-1'), egg: [] };
    expect(formatBlock('highlander', dupRare, index)).toBe('duplicates');
    expect(formatBlock('pauper', dupRare, index)).toBe('rarity');
  });

  it('a deck with a custom card in either list plays no format (ADR-096)', () => {
    for (const deck of [
      { main: main('CUSTOM-001'), egg: [] },
      { main: commons, egg: ['CUSTOM-999'] },
      { main: [...commons.slice(5), 'CUSTOM-001'], egg: [] },
    ]) {
      expect(allowedFormats(deck, index)).toEqual([]);
      for (const format of DECK_FORMATS) {
        expect(formatBlock(format, deck, index)).toBe('custom');
        expect(formatBlockReason(format, deck, [])).toBe('custom');
      }
    }
    // the card's data (approved, in the card set) makes no difference
    const known = indexCards([...cards, { ...cards[0]!, uniqueCardNumber: 'CUSTOM-001' }]);
    expect(allowedFormats({ main: main('CUSTOM-001'), egg: [] }, known)).toEqual([]);
  });

  it('standard is exactly the old ready check', () => {
    const decks = [
      { main: commons, egg: [] },
      { main: commons.slice(3), egg: [] },
      { main: main('BT5-109'), egg: [] },
      { main: main('R-1', 'R-1'), egg: ['EGG-2'] },
      { main: main('EX2-007', 'EX7-064'), egg: [] },
    ];
    for (const deck of decks) {
      expect(allowedFormats(deck, index).includes('standard')).toBe(
        deckReadiness(deck.main, deck.egg) === 'ready',
      );
      // and the Quick Play rule follows it
      expect(quickPlayBlocker('standard', { allowedFormats: allowedFormats(deck, index) })).toBe(
        deckReadiness(deck.main, deck.egg) === 'ready'
          ? null
          : 'Pick a complete, ban-list-legal deck',
      );
    }
  });

  it('starter decks: always Unlimited, Standard as the old ready check (ST-8 / ST-9 are not)', () => {
    const empty = indexCards([]);
    for (const deck of STARTER_DECKS) {
      const lists = { main: expandDeck(deck.main), egg: expandDeck(deck.egg) };
      const formats = allowedFormats(lists, empty);
      expect(formats, deck.name).toContain('unlimited');
      expect(formats.includes('standard'), deck.name).toBe(
        deckReadiness(lists.main, lists.egg) === 'ready',
      );
      // no rarities known → never pauper
      expect(formats, deck.name).not.toContain('pauper');
    }
  });
});

describe('formatBlockReason (deck tiles, no card set)', () => {
  it('null when allowed', () => {
    expect(formatBlockReason('pauper', { main: commons, egg: [] }, ['pauper'])).toBeNull();
  });

  it('the first failing list check, else rarity for pauper', () => {
    const short = { main: commons.slice(1), egg: [] };
    expect(formatBlockReason('standard', short, [])).toBe('incomplete');
    const banned = { main: main('BT5-109'), egg: [] };
    expect(formatBlockReason('standard', banned, ['unlimited'])).toBe('banlist');
    expect(formatBlockReason('highlander', banned, ['unlimited'])).toBe('banlist');
    const dup = { main: main('C-1'), egg: [] };
    expect(formatBlockReason('highlander', dup, ['standard', 'unlimited'])).toBe('duplicates');
    expect(formatBlockReason('pauper', { main: commons, egg: [] }, ['standard'])).toBe('rarity');
  });

  it('agrees with formatBlock for every format', () => {
    const decks = [
      { main: commons, egg: ['EGG-2'] },
      { main: main('BT5-109', 'R-1'), egg: [] },
      { main: main('C-2', 'SEC-1'), egg: [] },
      { main: commons.slice(9), egg: [] },
    ];
    for (const deck of decks) {
      const allowed = allowedFormats(deck, index);
      for (const format of DECK_FORMATS) {
        expect(formatBlockReason(format, deck, allowed)).toBe(formatBlock(format, deck, index));
      }
    }
  });
});

describe('format lists', () => {
  it('isDeckFormat', () => {
    expect(isDeckFormat('pauper')).toBe(true);
    expect(isDeckFormat('starter')).toBe(false);
    expect(isDeckFormat(1)).toBe(false);
  });

  it('normalizeFormats: known formats once, in order', () => {
    expect(normalizeFormats(['pauper', 'x', 'standard', 'pauper'])).toEqual(['standard', 'pauper']);
    expect(normalizeFormats(null)).toEqual([]);
  });
});
