import { describe, expect, it } from 'vitest';
import { FALLBACK_CARD, exportDeck, indexCards, parseDeck, type Card } from '../src';

const card = (id: string, name: string, cardType = 'Digimon'): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0]!,
  name,
  cardType,
});

const index = indexCards([
  card('BT1-009', 'Agumon'),
  card('BT1-009_P1', 'Agumon'),
  card('ST7-09', 'Gallantmon'),
  card('ST1-16', 'Gaia Force', 'Option'),
  card('ST7-01', 'Gigimon', 'Digi-Egg'),
  card('ST1-01', 'Koromon', 'Digi-Egg'),
  card('BT11-061', 'Rulemon'),
]);
const deck = {
  name: 'My Deck',
  main: ['BT1-009_P1', 'BT1-009', 'BT1-009', 'ST1-16'],
  egg: ['ST7-01'],
};
const times = (id: string, n: number) => Array<string>(n).fill(id);

describe('exportDeck', () => {
  it('pd: unique numbers, main first', () => {
    expect(exportDeck(deck, index, 'pd')).toBe(
      '["BT1-009_P1","BT1-009","BT1-009","ST1-16","ST7-01"]',
    );
  });
  it('tts: base numbers', () => {
    expect(exportDeck(deck, index, 'tts')).toBe(
      '["BT1-009","BT1-009","BT1-009","ST1-16","ST7-01"]',
    );
  });
  it('text: name line, counts per base number in first-appearance order', () => {
    expect(exportDeck(deck, index, 'text')).toBe(
      '// My Deck\n\n3 Agumon BT1-009\n1 Gaia Force ST1-16\n1 Gigimon ST7-01',
    );
  });
  it('unknown ids export as the fallback card (old behaviour)', () => {
    expect(exportDeck({ name: 'x', main: ['NOPE-1'], egg: [] }, index, 'pd')).toBe('["1110101"]');
  });
});

describe('parseDeck', () => {
  it.each(['pd', 'tts', 'text'] as const)('%s round-trips (tts loses alt arts)', (format) => {
    const parsed = parseDeck(exportDeck(deck, index, format), format, index);
    expect(parsed.ok).toBe(true);
    expect(parsed.egg).toEqual(['ST7-01']);
    expect(parsed.main).toEqual(
      format === 'pd' ? deck.main : ['BT1-009', 'BT1-009', 'BT1-009', 'ST1-16'],
    );
    if (format === 'text') expect(parsed.name).toBe('My Deck');
    else expect(parsed.name).toBeUndefined();
  });

  it('eggs go to the egg deck in input order', () => {
    const parsed = parseDeck('["ST7-01","BT1-009","ST1-01"]', 'pd', index);
    expect(parsed).toMatchObject({ ok: true, main: ['BT1-009'], egg: ['ST7-01', 'ST1-01'] });
  });

  it('drops an "Exported from" header', () => {
    expect(parseDeck('["Exported from X","BT1-009"]', 'pd', index).main).toEqual(['BT1-009']);
  });

  it.each([
    ['not JSON', '{oops'],
    ['not an array', '{"a":1}'],
    ['non-strings', '[1,2]'],
    ['empty array', '[]'],
    ['only the header', '["Exported from X"]'],
  ])('pd: %s → malformed', (_, text) => {
    expect(parseDeck(text, 'pd', index)).toMatchObject({ ok: false, errors: ['malformed'] });
  });

  it('pd: unknown unique number → unknown_card', () => {
    expect(parseDeck('["BT1-009_P9"]', 'pd', index).errors).toEqual(['unknown_card']);
  });

  it('tts: checked by base number, looked up by unique number', () => {
    expect(parseDeck('["BT1-009_P1"]', 'tts', index).errors).toEqual(['unknown_card']);
    expect(parseDeck('["BT1-009"]', 'tts', index).main).toEqual(['BT1-009']);
  });

  it('text: unknown lines are dropped; nothing known → empty', () => {
    const parsed = parseDeck('2 Agumon BT1-009\n1 Nope NOPE-1\nnot a line', 'text', index);
    expect(parsed).toMatchObject({ ok: true, main: ['BT1-009', 'BT1-009'] });
    expect(parseDeck('1 Nope NOPE-1', 'text', index)).toMatchObject({
      ok: false,
      errors: ['empty'],
    });
  });

  it('text: the name is returned even when the import fails', () => {
    expect(parseDeck('// Named\n\n1 Nope NOPE-1', 'text', index)).toMatchObject({
      ok: false,
      name: 'Named',
    });
  });

  it('text: a count of 0 or a non-number skips the line', () => {
    expect(
      parseDeck('0 Agumon BT1-009\nx Agumon BT1-009\n1 Agumon BT1-009', 'text', index).main,
    ).toEqual(['BT1-009']);
  });

  it('more than 50 main cards → deck_limits', () => {
    const many = JSON.stringify([...times('ST1-16', 4), ...times('BT11-061', 47)]);
    expect(parseDeck(many, 'pd', index).errors).toEqual(['deck_limits']);
  });

  it('more than 5 eggs → deck_limits', () => {
    const eggs = JSON.stringify([...times('ST7-01', 3), ...times('ST1-01', 3)]);
    expect(parseDeck(eggs, 'pd', index).errors).toEqual(['deck_limits']);
  });

  it('more than 4 copies of a base number (alt arts together) → copy_limit', () => {
    const text = JSON.stringify([...times('BT1-009', 4), 'BT1-009_P1']);
    expect(parseDeck(text, 'pd', index).errors).toEqual(['copy_limit']);
  });

  it('rule cards are exempt from the copy limit', () => {
    expect(parseDeck(JSON.stringify(times('BT11-061', 10)), 'pd', index).ok).toBe(true);
  });
});
