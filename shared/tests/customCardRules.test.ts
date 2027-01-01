import { describe, expect, it } from 'vitest';
import {
  CARD_TYPES,
  CUSTOM_CARDS_NOT_ALLOWED,
  CUSTOM_CARD_NAME_MAX,
  CUSTOM_CARD_TEXT_MAX,
  EMPTY_FILTER,
  FALLBACK_CARD,
  MAX_COPIES,
  MAX_CUSTOM_CARDS,
  buildSearchIndex,
  canAddCard,
  exportDeck,
  exportOmitsCustomCards,
  customCardArtRotation,
  customCardImagePath,
  customCardImageSizeOk,
  customCardLimitReached,
  customCardNumber,
  deckHasCustomCards,
  filterCards,
  indexCards,
  isCustomCardId,
  isFilterEmpty,
  lobbyDeckEligible,
  lobbyStartBlocker,
  normalizeEffectText,
  normalizeEffectTexts,
  parseCustomCard,
  parseCustomCardArt,
  parseCustomCardNumber,
  quickPlayBlocker,
  type Card,
} from '../src/index';

/* Custom cards saved, approved and played (ADR-091). */

const draft = (over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: 'CUSTOM-XXX',
  cardNumber: 'CUSTOM-XXX',
  name: 'Greymon',
  imgUrl: 'https://evil.example/art.png',
  cardType: 'Digimon',
  color: ['Red'],
  attribute: 'Vaccine',
  digivolveConditions: [{ color: 'Red', cost: 2, level: '3' }],
  stage: 'Champion',
  digiType: ['Dinosaur'],
  dp: 4000,
  playCost: 5,
  level: 4,
  mainEffect: '[When Digivolving] Delete 1 Digimon.',
  restrictions: null,
  illustrator: 'Artist',
  rarity: 'R',
  ...over,
});

describe('custom card numbers', () => {
  it('pads to three digits and grows beyond 999', () => {
    expect(customCardNumber(1)).toBe('CUSTOM-001');
    expect(customCardNumber(42)).toBe('CUSTOM-042');
    expect(customCardNumber(999)).toBe('CUSTOM-999');
    expect(customCardNumber(1000)).toBe('CUSTOM-1000');
    expect(() => customCardNumber(0)).toThrow();
    expect(() => customCardNumber(1.5)).toThrow();
  });

  it('parses only canonical numbers', () => {
    expect(parseCustomCardNumber('CUSTOM-001')).toBe(1);
    expect(parseCustomCardNumber('CUSTOM-1000')).toBe(1000);
    for (const id of [
      'CUSTOM-01',
      'CUSTOM-0001',
      'CUSTOM-000',
      'CUSTOM-XXX',
      'custom-001',
      'BT1-001',
    ])
      expect(parseCustomCardNumber(id), id).toBeNull();
    expect(isCustomCardId('CUSTOM-007')).toBe(true);
    expect(isCustomCardId('BT1-009_P1')).toBe(false);
  });

  it('finds custom cards in either list of a deck', () => {
    expect(deckHasCustomCards({ main: ['BT1-001'], egg: [] })).toBe(false);
    expect(deckHasCustomCards({ main: ['BT1-001', 'CUSTOM-002'], egg: [] })).toBe(true);
    expect(deckHasCustomCards({ main: [], egg: ['CUSTOM-010'] })).toBe(true);
  });

  it('image path, versioned or not', () => {
    expect(customCardImagePath('CUSTOM-001')).toBe('/api/custom-cards/image/CUSTOM-001');
    expect(customCardImagePath('CUSTOM-001', 123)).toBe('/api/custom-cards/image/CUSTOM-001?v=123');
  });
});

describe('quota', () => {
  it('ten cards per user', () => {
    expect(MAX_CUSTOM_CARDS).toBe(10);
    expect(customCardLimitReached(9)).toBe(false);
    expect(customCardLimitReached(10)).toBe(true);
  });
});

describe('parseCustomCard', () => {
  it('keeps the card, forces number, image and restrictions', () => {
    const card = parseCustomCard(
      { ...draft(), restrictions: { english: 'x' }, extra: 1 },
      'CUSTOM-005',
    );
    expect(card).not.toBeNull();
    expect(card!.uniqueCardNumber).toBe('CUSTOM-005');
    expect(card!.cardNumber).toBe('CUSTOM-005');
    expect(card!.imgUrl).toBe('');
    expect(card!.restrictions).toBeNull();
    expect(card!.illustrator).toBe('Artist');
    expect(card).not.toHaveProperty('extra');
    expect(card!.digivolveConditions).toEqual([{ color: 'Red', cost: 2, level: '3' }]);
  });

  it('rejects wrong shapes and over-long values', () => {
    const bad: unknown[] = [
      null,
      'card',
      draft({ name: '' }),
      draft({ name: '   ' }),
      draft({ name: 'x'.repeat(CUSTOM_CARD_NAME_MAX + 1) }),
      draft({ mainEffect: 'x'.repeat(CUSTOM_CARD_TEXT_MAX + 1) }),
      draft({ cardType: 'Boss' }),
      draft({ color: [] }),
      draft({ color: ['Pink'] }),
      draft({ color: ['Red', 'Blue', 'Green', 'Black'] }),
      draft({ dp: 1.5 }),
      draft({ dp: -1 }),
      draft({ level: '4' as unknown as number }),
      draft({ rarity: 'UR' as Card['rarity'] }),
      draft({ digiType: Array.from({ length: 7 }, () => 'T') }),
      draft({ digivolveConditions: [{ color: 'Pink', cost: 1, level: '2' }] }),
      { ...draft(), mainEffect: 42 },
    ];
    for (const raw of bad)
      expect(parseCustomCard(raw), JSON.stringify(raw)?.slice(0, 80)).toBeNull();
  });

  it('accepts a length-limit name and a null level condition', () => {
    const card = parseCustomCard(
      draft({
        name: 'x'.repeat(CUSTOM_CARD_NAME_MAX),
        digivolveConditions: [{ color: 'All', cost: 0, level: null }],
      }),
    );
    expect(card?.name).toHaveLength(CUSTOM_CARD_NAME_MAX);
  });

  it('a condition level is text from "0" to "99"; a number of an older client becomes text', () => {
    const levels = (...raw: unknown[]) =>
      parseCustomCard(
        draft({
          digivolveConditions: raw.map((level) => ({
            color: 'Red',
            cost: 1,
            level,
          })) as Card['digivolveConditions'],
        }),
      )?.digivolveConditions.map((condition) => condition.level);
    expect(levels('3', 4, '0', 99)).toEqual(['3', '4', '0', '99']);
    expect(levels(null)).toEqual([null]);
    expect(levels('04')).toEqual(['4']);
    for (const bad of ['Ult.', '100', 100, -1, 2.5, '', ' 3', true])
      expect(levels(bad), String(bad)).toBeUndefined();
  });

  it('takes up to three colours, for every card type (human 2026-12-31)', () => {
    const color = ['Red', 'Blue', 'Green'];
    for (const cardType of CARD_TYPES) {
      expect(parseCustomCard(draft({ cardType, color }))?.color, cardType).toEqual(color);
      expect(parseCustomCard(draft({ cardType, color: [...color, 'Black'] })), cardType).toBeNull();
    }
  });

  it('art view within the editor ranges', () => {
    expect(parseCustomCardArt({ x: 0, y: -50, scale: 300 })).toEqual({ x: 0, y: -50, scale: 300 });
    expect(parseCustomCardArt({ x: 51, y: 0, scale: 100 })).toBeNull();
    expect(parseCustomCardArt({ x: 0, y: 0, scale: 49 })).toBeNull();
    expect(parseCustomCardArt({ x: Number.NaN, y: 0, scale: 100 })).toBeNull();
    expect(parseCustomCardArt(null)).toBeNull();
  });

  it('art rotation: whole degrees from -180 to 180, missing = 0, 0 is not kept', () => {
    const art = { x: 1, y: 2, scale: 100 };
    expect(parseCustomCardArt(art)).toStrictEqual(art);
    for (const rotation of [0, -0])
      expect(parseCustomCardArt({ ...art, rotation })).toStrictEqual(art);
    for (const rotation of [-180, -35, -1, 1, 90, 180])
      expect(parseCustomCardArt({ ...art, rotation })).toEqual({ ...art, rotation });
    for (const rotation of [181, -181, 360, 12.5, Number.NaN, '90', '270', null])
      expect(parseCustomCardArt({ ...art, rotation }), String(rotation)).toBeNull();
  });

  it('art crop: -40 to 40 each way, missing = 0, 0 is not kept', () => {
    const art = { x: 0, y: 0, scale: 100 };
    expect(parseCustomCardArt({ ...art, cropX: 0, cropY: -0 })).toStrictEqual(art);
    for (const crop of [-40, -12.5, 1, 40]) {
      expect(parseCustomCardArt({ ...art, cropX: crop })).toStrictEqual({ ...art, cropX: crop });
      expect(parseCustomCardArt({ ...art, cropY: crop })).toStrictEqual({ ...art, cropY: crop });
    }
    expect(parseCustomCardArt({ ...art, rotation: 90, cropX: 5, cropY: -5 })).toStrictEqual({
      ...art,
      rotation: 90,
      cropX: 5,
      cropY: -5,
    });
    for (const crop of [40.5, -41, Number.NaN, Infinity, '5', null]) {
      expect(parseCustomCardArt({ ...art, cropX: crop }), String(crop)).toBeNull();
      expect(parseCustomCardArt({ ...art, cropY: crop }), String(crop)).toBeNull();
    }
  });

  it('art rotation: the old left quarter turn 270 is -90', () => {
    const art = { x: 1, y: 2, scale: 100 };
    expect(parseCustomCardArt({ ...art, rotation: 270 })).toEqual({ ...art, rotation: -90 });
    expect(customCardArtRotation(270)).toBe(-90);
    expect(customCardArtRotation(undefined)).toBe(0);
    expect(customCardArtRotation(-35)).toBe(-35);
  });

  it('image size check', () => {
    expect(customCardImageSizeOk(630, 880)).toBe(true);
    expect(customCardImageSizeOk(1260, 1760)).toBe(true);
    expect(customCardImageSizeOk(630, 630)).toBe(false);
    expect(customCardImageSizeOk(100, 140)).toBe(false);
    expect(customCardImageSizeOk(5000, 6984)).toBe(false);
  });
});

describe('effect text normalisation (2026-12-07)', () => {
  it('trims every line and drops blank lines', () => {
    expect(normalizeEffectText('   [On Play] Draw 1.   ')).toBe('[On Play] Draw 1.');
    expect(normalizeEffectText('\n\nline one\n\n\nline two\n\n')).toBe('line one\nline two');
    expect(normalizeEffectText('a\n   \n\t\t\n \t \nb')).toBe('a\nb');
    expect(normalizeEffectText('\tindented\t\n  also  ')).toBe('indented\nalso');
  });

  it('treats CRLF and CR as line breaks', () => {
    expect(normalizeEffectText('one\r\n\r\n two \rthree\r\n')).toBe('one\ntwo\nthree');
  });

  it('keeps blanks inside a line', () => {
    expect(normalizeEffectText('  a  b  ')).toBe('a  b');
  });

  it('is idempotent', () => {
    for (const text of ['  x \n\n y ', 'a\r\nb', '', '   ', 'plain'])
      expect(normalizeEffectText(normalizeEffectText(text))).toBe(normalizeEffectText(text));
  });

  it('an all-blank text becomes empty', () => {
    expect(normalizeEffectText('')).toBe('');
    expect(normalizeEffectText(' \n\t\r\n  ')).toBe('');
  });

  it('normalises every effect field of a card, null stays null', () => {
    const card = normalizeEffectTexts(
      draft({ mainEffect: ' a \n\n b ', inheritedEffect: '  ', rule: null }),
    );
    expect(card.mainEffect).toBe('a\nb');
    expect(card.inheritedEffect).toBe('');
    expect(card.rule).toBeNull();
    expect(card.name).toBe('Greymon');
  });
});

describe('parseCustomCard stores normalised effect texts', () => {
  it('trims and drops blank lines in every effect field', () => {
    const card = parseCustomCard(
      draft({
        mainEffect: '  [On Play] Draw 1.  \r\n\r\n   \n  Trash 1. ',
        inheritedEffect: '\n [Your Turn] +1000 DP. \n',
        securityEffect: '   ',
        rule: null,
      }),
    );
    expect(card?.mainEffect).toBe('[On Play] Draw 1.\nTrash 1.');
    expect(card?.inheritedEffect).toBe('[Your Turn] +1000 DP.');
    expect(card?.securityEffect).toBe('');
    expect(card?.rule).toBeNull();
  });

  it('applies the length limit after normalising', () => {
    const full = 'x'.repeat(CUSTOM_CARD_TEXT_MAX);
    // blanks around a text of the maximum length do not count
    expect(parseCustomCard(draft({ mainEffect: `   ${full}\n\n   ` }))?.mainEffect).toBe(full);
    expect(parseCustomCard(draft({ mainEffect: `${full}x` }))).toBeNull();
  });
});

describe('deck rules count custom cards by their number', () => {
  const custom = draft({ uniqueCardNumber: 'CUSTOM-001', cardNumber: 'CUSTOM-001' });
  const index = indexCards([custom]);

  it('copy limit', () => {
    const four = Array.from({ length: MAX_COPIES }, () => 'CUSTOM-001');
    expect(canAddCard({ main: four.slice(1), egg: [] }, custom, index).ok).toBe(true);
    expect(canAddCard({ main: four, egg: [] }, custom, index)).toEqual({
      ok: false,
      reason: 'copy_limit',
    });
  });

  it('search hides custom cards unless the Custom filter is on (default off)', () => {
    const real = draft({ uniqueCardNumber: 'BT1-010', cardNumber: 'BT1-010' });
    const search = buildSearchIndex([real, custom]);
    expect(EMPTY_FILTER.custom).toBe(false);
    expect(isFilterEmpty({ ...EMPTY_FILTER, custom: true })).toBe(false);
    const ids = (custom: boolean) =>
      filterCards(search, { ...EMPTY_FILTER, name: 'grey', custom }).map((c) => c.uniqueCardNumber);
    expect(ids(false)).toEqual(['BT1-010']);
    expect(ids(true)).toEqual(['BT1-010', 'CUSTOM-001']);
  });
});

describe('rooms (ADR-091)', () => {
  const plain = { allowedFormats: ['standard' as const], hasCustomCards: false };
  const customDeck = { allowedFormats: ['standard' as const], hasCustomCards: true };

  it('a custom deck is eligible only where custom cards are allowed', () => {
    expect(lobbyDeckEligible('standard', customDeck, false)).toBe(false);
    expect(lobbyDeckEligible('standard', customDeck, true)).toBe(true);
    expect(lobbyDeckEligible('standard', plain, false)).toBe(true);
    expect(lobbyDeckEligible('starter', customDeck, false)).toBe(true);
    // Playground and other callers without a room rule: allowed.
    expect(lobbyDeckEligible('standard', customDeck)).toBe(true);
  });

  it('start blocked while a player has a custom deck in a room without custom cards', () => {
    const lobby = (customCardsAllowed: boolean) => ({
      format: 'standard' as const,
      customCardsAllowed,
      participants: [
        { role: 'player' as const, deck: plain },
        { role: 'player' as const, deck: customDeck },
      ],
    });
    expect(lobbyStartBlocker(lobby(false))).toBe(CUSTOM_CARDS_NOT_ALLOWED);
    expect(lobbyStartBlocker(lobby(true))).toBeNull();
  });

  it('Quick Play never takes custom cards', () => {
    expect(quickPlayBlocker('standard', customDeck)).toMatch(/Custom cards/);
    expect(
      quickPlayBlocker('standard', { allowedFormats: ['standard'], main: ['CUSTOM-001'], egg: [] }),
    ).toMatch(/Custom cards/);
    expect(quickPlayBlocker('standard', plain)).toBeNull();
    expect(quickPlayBlocker('starter', customDeck)).toBeNull();
  });
});

describe('exports (ADR-091)', () => {
  const custom = draft({ uniqueCardNumber: 'CUSTOM-001', cardNumber: 'CUSTOM-001', name: 'Mine' });
  const real = draft({ uniqueCardNumber: 'BT1-010', cardNumber: 'BT1-010', name: 'Agumon' });
  const index = indexCards([real, custom]);
  const deck = { name: 'D', main: ['BT1-010', 'CUSTOM-001'], egg: [] };

  it('PD keeps custom cards, TTS and Text leave them out', () => {
    expect(exportOmitsCustomCards('pd')).toBe(false);
    expect(JSON.parse(exportDeck(deck, index, 'pd'))).toEqual(['BT1-010', 'CUSTOM-001']);
    expect(JSON.parse(exportDeck(deck, index, 'tts'))).toEqual(['BT1-010']);
    expect(exportDeck(deck, index, 'text')).toBe('// D\n\n1 Agumon BT1-010');
  });
});
