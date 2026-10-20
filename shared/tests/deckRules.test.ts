import { describe, expect, it } from 'vitest';
import {
  CARDS_WITHOUT_LIMIT,
  FALLBACK_CARD,
  MAX_DECKS,
  addCard,
  canAddCard,
  coverCode,
  defaultCover,
  indexCards,
  isOverCopyLimit,
  reconcileCover,
  removeFromDeck,
  removeOne,
  sortDeckIds,
  validateDeck,
  type Card,
} from '../src';

const card = (id: string, cardType = 'Digimon', over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0]!,
  name: id,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType,
  level: cardType === 'Digimon' ? 3 : null,
  ...over,
});

const DIGI = card('BT1-009');
const ALT = card('BT1-009_P1');
const EGG = card('ST7-01', 'Digi-Egg', { level: 2 });
const EGG2 = card('ST1-01', 'Digi-Egg', { level: 2 });
const RULE = card('BT11-061');
const OPTION = card('ST1-16', 'Option');
const TAMER = card('ST7-12', 'Tamer');
const index = indexCards([DIGI, ALT, EGG, EGG2, RULE, OPTION, TAMER]);
const empty = { main: [] as string[], egg: [] as string[] };
const times = (id: string, n: number) => Array<string>(n).fill(id);

describe('canAddCard / addCard', () => {
  it('Digi-Egg goes to the egg deck, at the front', () => {
    const deck = addCard({ main: [], egg: ['ST1-01'] }, EGG, index);
    expect(deck).toEqual({ main: [], egg: ['ST7-01', 'ST1-01'] });
  });

  it('everything else goes to the main deck, at the front', () => {
    const deck = addCard({ main: ['ST1-16'], egg: [] }, DIGI, index);
    expect(deck.main).toEqual(['BT1-009', 'ST1-16']);
    expect(canAddCard(empty, OPTION, index)).toEqual({ ok: true, target: 'main' });
    expect(canAddCard(empty, TAMER, index)).toEqual({ ok: true, target: 'main' });
  });

  it('main deck is full at 50', () => {
    const deck = { main: times('ST1-16', 50), egg: [] };
    expect(canAddCard(deck, DIGI, index)).toEqual({ ok: false, reason: 'main_full' });
    expect(addCard(deck, DIGI, index)).toBe(deck);
  });

  it('egg deck is full at 5', () => {
    const deck = { main: [], egg: [...times('ST1-01', 4), 'ST7-01'] };
    expect(canAddCard(deck, EGG, index)).toEqual({ ok: false, reason: 'egg_full' });
  });

  it('4 copies per base number in the main deck, alt arts count together', () => {
    const deck = { main: [...times('BT1-009', 3), 'BT1-009_P1'], egg: [] };
    expect(canAddCard(deck, DIGI, index)).toEqual({ ok: false, reason: 'copy_limit' });
    expect(canAddCard(deck, ALT, index)).toEqual({ ok: false, reason: 'copy_limit' });
    expect(canAddCard({ main: times('BT1-009', 3), egg: [] }, ALT, index).ok).toBe(true);
  });

  it('4 copies per base number in the egg deck', () => {
    const deck = { main: [], egg: times('ST7-01', 4) };
    expect(canAddCard(deck, EGG, index)).toEqual({ ok: false, reason: 'copy_limit' });
    expect(canAddCard(deck, EGG2, index).ok).toBe(true);
  });

  it('copies are counted within the target list only', () => {
    const deck = { main: times('ST7-01', 4), egg: [] };
    expect(canAddCard(deck, EGG, index).ok).toBe(true);
  });

  it('cards without limit are exempt in the main deck', () => {
    expect(CARDS_WITHOUT_LIMIT.has('BT11-061')).toBe(true);
    const deck = { main: times('BT11-061', 10), egg: [] };
    expect(canAddCard(deck, RULE, index).ok).toBe(true);
  });

  it('cards without limit are not exempt in the egg deck', () => {
    const ruleEgg = card('EX2-046', 'Digi-Egg');
    const idx = indexCards([ruleEgg]);
    expect(canAddCard({ main: [], egg: times('EX2-046', 4) }, ruleEgg, idx)).toEqual({
      ok: false,
      reason: 'copy_limit',
    });
  });

  it('the fallback card is exempt', () => {
    const deck = { main: times('NOPE-1', 6), egg: [] };
    expect(canAddCard(deck, FALLBACK_CARD, index).ok).toBe(true);
  });

  it('unknown ids count as fallback cards, not as their base number', () => {
    const deck = { main: times('BT1-009_P9', 4), egg: [] };
    expect(canAddCard(deck, DIGI, index).ok).toBe(true);
  });

  it('banned cards are not blocked', () => {
    const banned = card('BT5-109');
    expect(canAddCard(empty, banned, indexCards([banned])).ok).toBe(true);
  });

  it('keeps extra fields of the deck object', () => {
    const deck = { main: [], egg: [], name: 'x' };
    expect(addCard(deck, DIGI, index).name).toBe('x');
  });
});

describe('removeOne / removeFromDeck', () => {
  it('removes the last copy only', () => {
    expect(removeOne(['A', 'B', 'A', 'C'], 'A')).toEqual(['A', 'B', 'C']);
  });

  it('returns the same list when absent', () => {
    const list = ['A'];
    expect(removeOne(list, 'B')).toBe(list);
  });

  it('main deck first, then the egg deck', () => {
    expect(removeFromDeck({ main: ['A'], egg: ['A'] }, 'A')).toEqual({ main: [], egg: ['A'] });
    expect(removeFromDeck({ main: ['B'], egg: ['A'] }, 'A')).toEqual({ main: ['B'], egg: [] });
  });

  it('returns the same deck when absent', () => {
    const deck = { main: ['B'], egg: [] };
    expect(removeFromDeck(deck, 'A')).toBe(deck);
  });
});

describe('isOverCopyLimit', () => {
  it('more than 4 of a base number in the main deck', () => {
    expect(isOverCopyLimit(DIGI, { main: times('BT1-009', 4), egg: [] }, index)).toBe(false);
    expect(
      isOverCopyLimit(DIGI, { main: [...times('BT1-009', 4), 'BT1-009_P1'], egg: [] }, index),
    ).toBe(true);
  });

  it('exempt cards never glow in the main deck', () => {
    expect(isOverCopyLimit(RULE, { main: times('BT11-061', 9), egg: [] }, index)).toBe(false);
  });

  it('the fallback card never glows', () => {
    expect(isOverCopyLimit(FALLBACK_CARD, { main: times('X', 9), egg: [] }, index)).toBe(false);
  });

  it('egg deck over 4', () => {
    expect(isOverCopyLimit(EGG, { main: [], egg: times('ST7-01', 5) }, index)).toBe(true);
  });
});

describe('validateDeck', () => {
  const ok = { name: 'Deck', main: ['A'], egg: [] };
  it('valid deck', () => expect(validateDeck(ok)).toEqual([]));
  it('empty or blank name', () => {
    expect(validateDeck({ ...ok, name: '' })).toEqual(['name']);
    expect(validateDeck({ ...ok, name: '   ' })).toEqual(['name']);
  });
  it('name up to 35 characters, spaces included', () => {
    expect(validateDeck({ ...ok, name: 'x'.repeat(35) })).toEqual([]);
    expect(validateDeck({ ...ok, name: ` ${'x'.repeat(34)}` })).toEqual([]);
    expect(validateDeck({ ...ok, name: ` ${'x'.repeat(35)}` })).toEqual(['name']);
    expect(validateDeck({ ...ok, name: 'x'.repeat(36) })).toEqual(['name']);
  });
  it('main deck 1..50', () => {
    expect(validateDeck({ ...ok, main: [] })).toEqual(['main_size']);
    expect(validateDeck({ ...ok, main: times('A', 50) })).toEqual([]);
    expect(validateDeck({ ...ok, main: times('A', 51) })).toEqual(['main_size']);
  });
  it('egg deck 0..5', () => {
    expect(validateDeck({ ...ok, egg: times('E', 5) })).toEqual([]);
    expect(validateDeck({ ...ok, egg: times('E', 6) })).toEqual(['egg_size']);
  });
  it('reports every issue', () => {
    expect(validateDeck({ name: '', main: [], egg: times('E', 6) })).toEqual([
      'name',
      'main_size',
      'egg_size',
    ]);
  });
  it('32 decks per account', () => expect(MAX_DECKS).toBe(32));
});

describe('sortDeckIds / defaultCover / coverCode', () => {
  it('sorts by type, then level, then number; unknown ids keep their id', () => {
    const high = card('BT1-100', 'Digimon', { level: 6 });
    const idx = indexCards([DIGI, OPTION, TAMER, high]);
    expect(sortDeckIds(['BT1-100', 'BT1-009', 'NOPE-1', 'ST7-12', 'ST1-16'], idx)).toEqual([
      'ST1-16',
      'ST7-12',
      'NOPE-1',
      'BT1-009',
      'BT1-100',
    ]);
  });

  it('cover code is the image code of the card', () => {
    expect(coverCode(card('P-038_P4'))).toBe('P-038_P4');
    expect(
      coverCode(
        card('P-038_P4', 'Digimon', { imgUrl: 'https://web-garage.takaotaku.de/P-038_P4-J.webp' }),
      ),
    ).toBe('P-038_P4-J');
    expect(coverCode(FALLBACK_CARD)).toBe(FALLBACK_CARD.uniqueCardNumber);
  });

  it('default cover: last card of the sorted main deck', () => {
    const high = card('BT1-100', 'Digimon', { level: 6 });
    const idx = indexCards([DIGI, OPTION, high, EGG]);
    expect(defaultCover(['BT1-100', 'ST1-16', 'BT1-009'], ['ST7-01'], idx)).toBe('BT1-100');
  });

  it('default cover: else the last egg, else none', () => {
    expect(defaultCover([], ['ST7-01'], index)).toBe('ST7-01');
    expect(defaultCover([], [], index)).toBeNull();
  });
});

describe('reconcileCover', () => {
  const high = card('BT1-100', 'Digimon', { level: 6 });
  const idx = indexCards([DIGI, OPTION, high, EGG]);
  it('kept while a copy is still in the deck', () => {
    expect(reconcileCover({ main: ['ST1-16'], egg: [], coverCardNumber: 'ST1-16' }, idx)).toBe(
      'ST1-16',
    );
  });
  it('kept when the cover is in the egg deck', () => {
    expect(reconcileCover({ main: [], egg: ['ST7-01'], coverCardNumber: 'ST7-01' }, idx)).toBe(
      'ST7-01',
    );
  });
  it('replaced by the default cover when gone', () => {
    const deck = { main: ['BT1-100', 'ST1-16', 'BT1-009'], egg: [], coverCardNumber: 'ST7-09' };
    expect(reconcileCover(deck, idx)).toBe('BT1-100');
  });
  it('falls back to the last egg, else none', () => {
    expect(reconcileCover({ main: [], egg: ['ST7-01'], coverCardNumber: 'X' }, idx)).toBe('ST7-01');
    expect(reconcileCover({ main: [], egg: [], coverCardNumber: 'X' }, idx)).toBeNull();
  });
  it('an unchosen cover stays unchosen', () => {
    expect(reconcileCover({ main: ['ST1-16'], egg: [], coverCardNumber: null }, idx)).toBeNull();
  });
});
