import type { Card } from '../types/card';
import { resolveCard, type CardIndex } from './resolveCard';
import { CHART_LEVELS, STRIPE_COLORS, levelCounts, typeCounts, type StripeColor } from './stats';

/**
 * Everything the deck panel shows that depends on card data, computed when a deck is saved (and
 * for the starter decks) so `/decks` needs no card list (ADR-034). Counts are integers.
 */
export interface DeckStatistics {
  main: number;
  egg: number;
  /** Type counts of the main deck. */
  digimon: number;
  tamer: number;
  option: number;
  /** Digimon of the main deck per level. */
  lv3: number;
  lv4: number;
  lv5: number;
  lv6: number;
  lv7: number;
  /** Colour counts over main and egg deck (a multi-colour card counts once per colour). */
  red: number;
  blue: number;
  green: number;
  yellow: number;
  purple: number;
  black: number;
  white: number;
}

export const EMPTY_STATISTICS: DeckStatistics = {
  main: 0,
  egg: 0,
  digimon: 0,
  tamer: 0,
  option: 0,
  lv3: 0,
  lv4: 0,
  lv5: 0,
  lv6: 0,
  lv7: 0,
  red: 0,
  blue: 0,
  green: 0,
  yellow: 0,
  purple: 0,
  black: 0,
  white: 0,
};

const KEYS = Object.keys(EMPTY_STATISTICS) as (keyof DeckStatistics)[];

const LEVEL_KEYS = [
  'lv3',
  'lv4',
  'lv5',
  'lv6',
  'lv7',
] as const satisfies readonly (keyof DeckStatistics)[];

const colorKey = (color: StripeColor) => color.toLowerCase() as Lowercase<StripeColor>;

/**
 * Statistics of a deck as the deck panel resolves it (`resolveCard`: exact id, else the base art,
 * else the fallback card, which counts as a Digimon without colour).
 */
export function deckStatistics(
  main: readonly string[],
  egg: readonly string[],
  index: CardIndex,
): DeckStatistics {
  const mainCards = main.map((id) => resolveCard(index, id));
  const eggCards = egg.map((id) => resolveCard(index, id));
  const types = typeCounts(mainCards);
  const levels = levelCounts(mainCards);
  const stats: DeckStatistics = {
    ...EMPTY_STATISTICS,
    main: main.length,
    egg: egg.length,
    ...types,
  };
  CHART_LEVELS.forEach((_, i) => (stats[LEVEL_KEYS[i]!] = levels[i]!));
  const known = new Set<string>(STRIPE_COLORS);
  const count = (cards: readonly Card[]) => {
    for (const card of cards) {
      for (const color of card.color) {
        if (known.has(color)) stats[colorKey(color as StripeColor)]++;
      }
    }
  };
  count(mainCards);
  count(eggCards);
  return stats;
}

/** True for a complete statistics object (every field a non-negative integer). */
export function isDeckStatistics(value: unknown): value is DeckStatistics {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return KEYS.every((key) => Number.isInteger(record[key]) && (record[key] as number) >= 0);
}

/** Level chart counts (levels 3..7) of the statistics. */
export const statisticsLevels = (stats: DeckStatistics): number[] =>
  LEVEL_KEYS.map((key) => stats[key]);

/** Colour counts of the statistics, keyed like the stripe colours. */
export const statisticsColors = (stats: DeckStatistics): Record<StripeColor, number> => ({
  Blue: stats.blue,
  Green: stats.green,
  Red: stats.red,
  Yellow: stats.yellow,
  Purple: stats.purple,
  Black: stats.black,
  White: stats.white,
});
