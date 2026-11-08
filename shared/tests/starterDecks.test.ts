import { describe, expect, it } from 'vitest';
import { STARTER_DECKS, deckReadiness, expandDeck, isEggSleeveId, isSleeveId } from '../src';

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

  it('lists the decks newest first: Seven Code, Gaiamon, then ST-24 down to ST-7 (human 2026-11-08)', () => {
    const labels = STARTER_DECKS.map((d) => d.name.match(/\(ST-(\d+)\)/)?.[1] ?? d.name);
    expect(labels).toEqual([
      'Seven Code',
      'Gaiamon',
      ...['24', '23', '22', '21', '20', '19', '18', '17', '16', '15', '14', '13', '12', '10', '9'],
      ...['8', '7'],
    ]);
  });

  it('Seven Code and Gaiamon pass the deck rules (ready)', () => {
    for (const id of ['starter-seven-code', 'starter-gaiamon']) {
      const deck = STARTER_DECKS.find((d) => d.id === id)!;
      expect(deckReadiness(expandDeck(deck.main), expandDeck(deck.egg)), deck.name).toBe('ready');
    }
  });

  it('Seven Code and Gaiamon: sleeves, covers and Digi-Egg decks (human 2026-11-08)', () => {
    const seven = STARTER_DECKS.find((d) => d.id === 'starter-seven-code')!;
    expect(seven).toMatchObject({ name: 'Seven Code', mainSleeveId: 'rainbow' });
    expect(seven.coverCardNumber).toBe('BT26-086');
    expect(seven.egg).toEqual([{ card: 'BT26-007', count: 4 }]);
    const gaia = STARTER_DECKS.find((d) => d.id === 'starter-gaiamon')!;
    expect(gaia).toMatchObject({ name: 'Gaiamon', mainSleeveId: 'recomon' });
    expect(gaia.coverCardNumber).toBe('BT21-101');
    expect(gaia.egg).toEqual([{ card: 'BT21-005', count: 4 }]);
  });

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
