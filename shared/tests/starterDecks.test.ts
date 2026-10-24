import { describe, expect, it } from 'vitest';
import { STARTER_DECKS, expandDeck, isEggSleeveId, isSleeveId } from '../src';

describe('STARTER_DECKS', () => {
  it('contains the legacy starter decks and has unique ids', () => {
    const ids = STARTER_DECKS.map((d) => d.id);
    for (const legacy of [
      'starter-gallantmon',
      'starter-beelzemon',
      'starter-dragon-of-courage',
      'starter-vortex-warriors',
    ]) {
      expect(ids).toContain(legacy);
    }
    expect(new Set(STARTER_DECKS.map((d) => d.id)).size).toBe(STARTER_DECKS.length);
  });

  it.each(STARTER_DECKS.map((d) => [d.name, d] as const))(
    '%s expands to 50 main + 4 egg',
    (_name, deck) => {
      expect(expandDeck(deck.main)).toHaveLength(50);
      expect(expandDeck(deck.egg)).toHaveLength(4);
      for (const entry of [...deck.main, ...deck.egg]) expect(entry.count).toBeGreaterThan(0);
    },
  );

  it('sleeves exist', () => {
    for (const deck of STARTER_DECKS) {
      expect(isSleeveId(deck.mainSleeveId)).toBe(true);
      expect(isEggSleeveId(deck.eggSleeveId)).toBe(true);
    }
  });

  it('covers come from the deck (base number before `_`, image variants like -J allowed)', () => {
    for (const deck of STARTER_DECKS) {
      const bases = new Set(expandDeck(deck.main).map((id) => id.split('_')[0]));
      expect(bases.has(deck.coverCardNumber.split('_')[0]!)).toBe(true);
    }
  });

  it('keeps the old card order, including alt arts', () => {
    const doc = STARTER_DECKS.find((d) => d.id === 'starter-dragon-of-courage')!;
    expect(expandDeck(doc.main).slice(0, 6)).toEqual([
      'ST15-02_P1',
      'ST15-12_P1',
      'ST15-11_P1',
      'ST15-11_P1',
      'ST15-02',
      'ST15-03',
    ]);
    const vortex = STARTER_DECKS.find((d) => d.id === 'starter-vortex-warriors')!;
    expect(expandDeck(vortex.main).slice(0, 2)).toEqual(['P-038_P4', 'P-038_P4']);
    expect(vortex.coverCardNumber).toBe('P-038_P4-J');
  });
});

describe('expandDeck', () => {
  it('repeats each id count times, in order', () => {
    expect(
      expandDeck([
        { card: 'A', count: 2 },
        { card: 'B', count: 1 },
      ]),
    ).toEqual(['A', 'A', 'B']);
    expect(expandDeck([])).toEqual([]);
  });
});
