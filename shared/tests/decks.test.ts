import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  colorStripe,
  colorStripeGradient,
  deckReadiness,
  indexCards,
  levelBarHeights,
  levelCounts,
  missingCount,
  resolveCard,
  typeCounts,
  violatesRestrictions,
  type Card,
} from '../src';

const card = (over: Partial<Card>): Card => ({ ...FALLBACK_CARD, ...over });

describe('resolveCard', () => {
  const base = card({ uniqueCardNumber: 'ST15-02', cardNumber: 'ST15-02', name: 'Agumon' });
  const alt = card({ uniqueCardNumber: 'ST15-02_P1', cardNumber: 'ST15-02', name: 'Agumon alt' });
  const index = indexCards([base, alt]);

  it('exact unique number first', () => {
    expect(resolveCard(index, 'ST15-02_P1')).toBe(alt);
    expect(resolveCard(index, 'ST15-02')).toBe(base);
  });

  it('unknown alt art → first card with the base number', () => {
    expect(resolveCard(index, 'ST15-02_P9')).toBe(base);
  });

  it('base lookup matches cardNumber, not uniqueCardNumber', () => {
    const onlyAlt = indexCards([alt]);
    expect(resolveCard(onlyAlt, 'ST15-02')).toBe(alt);
  });

  it('unknown id → FALLBACK_CARD, counted as missing', () => {
    const resolved = ['NOPE-1', 'ST15-02'].map((id) => resolveCard(index, id));
    expect(resolved[0]).toBe(FALLBACK_CARD);
    expect(missingCount(resolved)).toBe(1);
  });
});

describe('deckReadiness', () => {
  const filler = (n: number) => Array.from({ length: n }, (_, i) => `ST1-${i}`);

  it('incomplete when main ≠ 50 (egg size ignored)', () => {
    expect(deckReadiness(filler(49), [])).toBe('incomplete');
    expect(deckReadiness(filler(51), [])).toBe('incomplete');
    expect(deckReadiness(filler(50), [])).toBe('ready');
    expect(deckReadiness(filler(50), filler(9))).toBe('ready');
  });

  it('incomplete wins over restricted', () => {
    expect(deckReadiness(['BT5-109'], [])).toBe('incomplete');
  });

  it('banned card → restricted, also in the egg deck', () => {
    expect(deckReadiness([...filler(49), 'BT5-109'], [])).toBe('restricted');
    expect(deckReadiness(filler(50), ['EX5-065'])).toBe('restricted');
  });

  it('limited-to-one: two copies → restricted, counting alt arts by base number', () => {
    expect(deckReadiness([...filler(49), 'BT16-011'], [])).toBe('ready');
    expect(deckReadiness([...filler(48), 'BT16-011', 'BT16-011_P1'], [])).toBe('restricted');
  });

  it('strips any `_` suffix for bans', () => {
    expect(violatesRestrictions(['BT2-090_P3'], [])).toBe(true);
  });

  it('choice restrictions', () => {
    expect(violatesRestrictions(['EX2-007'], [])).toBe(false);
    expect(violatesRestrictions(['EX2-007', 'EX7-064'], [])).toBe(true);
    expect(violatesRestrictions(['BT20-037'], [])).toBe(false);
    expect(violatesRestrictions(['BT20-037', 'BT17-035'], [])).toBe(true);
    expect(violatesRestrictions(['BT20-037', 'EX8-037'], [])).toBe(true);
    expect(violatesRestrictions(['BT17-035', 'EX8-037'], [])).toBe(false);
  });
});

describe('typeCounts / levelCounts', () => {
  const cards = [
    card({ cardType: 'Digimon', level: 3 }),
    card({ cardType: 'Digimon', level: 3 }),
    card({ cardType: 'Digimon', level: 7 }),
    card({ cardType: 'Digimon', level: 2 }),
    card({ cardType: 'Tamer', level: 4 }),
    card({ cardType: 'Option', level: null }),
    card({ cardType: 'Digi-Egg', level: 2 }),
  ];

  it('counts Digimon, Tamer, Option', () => {
    expect(typeCounts(cards)).toEqual({ digimon: 4, tamer: 1, option: 1 });
  });

  it('levels 3..7 of Digimon only', () => {
    expect(levelCounts(cards)).toEqual([2, 0, 0, 0, 1]);
  });

  it('bar heights: max 18, min 2, zero stays 0', () => {
    expect(levelBarHeights([2, 0, 0, 0, 1])).toEqual([18, 0, 0, 0, 9]);
    expect(levelBarHeights([100, 1, 0, 0, 0])).toEqual([18, 2, 0, 0, 0]);
    expect(levelBarHeights([0, 0, 0, 0, 0])).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('colorStripe', () => {
  it('counts each colour of a multi-colour card, ignores unknown, sorts desc, ties in old order', () => {
    const stripe = colorStripe([
      card({ color: ['Red'] }),
      card({ color: ['Red', 'Blue'] }),
      card({ color: ['Yellow'] }),
      card({ color: ['Green'] }),
      card({ color: ['Unknown'] }),
    ]);
    expect(stripe).toEqual([
      { color: 'Red', count: 2 },
      { color: 'Blue', count: 1 },
      { color: 'Green', count: 1 },
      { color: 'Yellow', count: 1 },
    ]);
  });

  it('hard-stop gradient string identical to the old app', () => {
    expect(
      colorStripeGradient([
        { color: 'Red', count: 2 },
        { color: 'Blue', count: 1 },
      ]),
    ).toBe(
      'linear-gradient(90deg, #AB2530FF 0.00%, #AB2530FF 66.67%, #3486E3FF 66.67%, #3486E3FF 100.00%)',
    );
  });

  it('forces 100% only on the seventh colour', () => {
    const seven = colorStripe(
      ['Blue', 'White', 'Green', 'Purple', 'Black', 'Red', 'Yellow'].map((c) =>
        card({ color: [c] }),
      ),
    );
    expect(colorStripeGradient(seven)).toMatch(/#AB9925FF 85\.71%, #AB9925FF 100\.00%\)$/);
    const two = colorStripeGradient([
      { color: 'Blue', count: 1 },
      { color: 'Red', count: 2 },
    ]);
    expect(two).toMatch(/#AB2530FF 100\.00%\)$/);
  });

  it('empty → the old (ignored) empty gradient', () => {
    expect(colorStripeGradient(colorStripe([]))).toBe('linear-gradient(90deg, )');
  });
});
