import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  STARTER_ID_PREFIX,
  groupStacks,
  isStarterDeckId,
  sortDeck,
  type Card,
} from '../src';

const card = (uniqueCardNumber: string, cardType: string, level: number | null): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber,
  cardNumber: uniqueCardNumber.split('_')[0]!,
  cardType,
  level,
});

const ids = (cards: Card[]) => cards.map((c) => c.uniqueCardNumber);

describe('sortDeck', () => {
  it('type order: Digi-Egg, Option, Tamer, Digimon', () => {
    const sorted = sortDeck([
      card('BT1-001', 'Digimon', 3),
      card('BT1-090', 'Tamer', null),
      card('BT1-100', 'Option', null),
      card('BT1-002', 'Digi-Egg', 2),
    ]);
    expect(ids(sorted)).toEqual(['BT1-002', 'BT1-100', 'BT1-090', 'BT1-001']);
  });

  it('Digimon/Option sorts with Digimon', () => {
    const sorted = sortDeck([
      card('BT1-005', 'Digimon/Option', 4),
      card('BT1-004', 'Digimon', 5),
      card('BT1-100', 'Option', null),
    ]);
    expect(ids(sorted)).toEqual(['BT1-100', 'BT1-005', 'BT1-004']);
  });

  it('within a type: level ascending, null first', () => {
    const sorted = sortDeck([
      card('BT1-010', 'Digimon', 6),
      card('BT1-011', 'Digimon', null),
      card('BT1-012', 'Digimon', 3),
    ]);
    expect(ids(sorted)).toEqual(['BT1-011', 'BT1-012', 'BT1-010']);
  });

  it('within a level: card number string compare (BT10 before BT2)', () => {
    const sorted = sortDeck([
      card('BT2-010', 'Digimon', 4),
      card('BT10-010', 'Digimon', 4),
      card('BT1-099', 'Digimon', 4),
    ]);
    expect(ids(sorted)).toEqual(['BT1-099', 'BT10-010', 'BT2-010']);
  });

  it('stable: alt arts with the same number keep input order', () => {
    const sorted = sortDeck([card('ST1-03_P1', 'Digimon', 3), card('ST1-03', 'Digimon', 3)]);
    expect(ids(sorted)).toEqual(['ST1-03_P1', 'ST1-03']);
  });

  it('unknown type and level 0 compare as equal (old JS semantics)', () => {
    const sorted = sortDeck([card('X-2', 'Weird', 0), card('X-1', 'Digimon', 0)]);
    expect(ids(sorted)).toEqual(['X-1', 'X-2']);
  });

  it('is pure', () => {
    const input = [card('B-2', 'Digimon', 3), card('A-1', 'Digimon', 3)];
    const copy = [...input];
    sortDeck(input);
    expect(input).toEqual(copy);
  });
});

describe('groupStacks', () => {
  it('counts copies per unique card number in first-appearance order', () => {
    const a = card('A-1', 'Digimon', 3);
    const b = card('B-1', 'Digimon', 4);
    const stacks = groupStacks([a, a, b, a]);
    expect(stacks.map((s) => [s.key, s.count])).toEqual([
      ['A-1', 3],
      ['B-1', 1],
    ]);
    expect(stacks[0]!.card).toBe(a);
  });

  it('alt arts are separate stacks', () => {
    const stacks = groupStacks([card('ST1-03', 'Digimon', 3), card('ST1-03_P1', 'Digimon', 3)]);
    expect(stacks).toHaveLength(2);
  });

  it('fallback card keeps its sorted position (divergence #4)', () => {
    const sorted = sortDeck([
      card('BT1-020', 'Digimon', 5),
      FALLBACK_CARD,
      card('ST1-01', 'Digi-Egg', 2),
    ]);
    expect(groupStacks(sorted).map((s) => s.key)).toEqual(['ST1-01', '1110101', 'BT1-020']);
  });

  it('empty deck → no stacks', () => {
    expect(groupStacks([])).toEqual([]);
  });
});

describe('isStarterDeckId', () => {
  it('matches the starter prefix only', () => {
    expect(STARTER_ID_PREFIX).toBe('starter-');
    expect(isStarterDeckId('starter-gallantmon')).toBe(true);
    expect(isStarterDeckId('2f1c0e0a-uuid')).toBe(false);
  });
});
