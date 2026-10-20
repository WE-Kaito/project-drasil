import type { Card } from '../types/card';

export interface TypeCounts {
  digimon: number;
  tamer: number;
  option: number;
}

/** Digimon / Tamer / Option counts (the panel feeds the main deck only). */
export function typeCounts(cards: readonly Card[]): TypeCounts {
  const counts: TypeCounts = { digimon: 0, tamer: 0, option: 0 };
  for (const card of cards) {
    if (card.cardType === 'Digimon') counts.digimon++;
    else if (card.cardType === 'Tamer') counts.tamer++;
    else if (card.cardType === 'Option') counts.option++;
  }
  return counts;
}

/** Levels shown in the level chart. */
export const CHART_LEVELS = [3, 4, 5, 6, 7] as const;

/** Count of Digimon cards per level 3..7, in `CHART_LEVELS` order. */
export function levelCounts(cards: readonly Card[]): number[] {
  const digimon = cards.filter((card) => card.cardType === 'Digimon');
  return CHART_LEVELS.map((level) => digimon.filter((card) => card.level === level).length);
}

/** Bar heights in px (max 18, non-zero counts at least 2, zero stays 0). */
export function levelBarHeights(counts: readonly number[]): number[] {
  const max = Math.max(...counts);
  return counts.map((count) => (count > 0 ? Math.max(2, (count / max) * 18) : 0));
}

/** Colour stripe colours with their hex value (alpha suffix as in the old app). */
export const COLOR_HEX = {
  Blue: '#3486E3FF',
  Green: '#25AB3BFF',
  Red: '#AB2530FF',
  Yellow: '#AB9925FF',
  Purple: '#9135AFFF',
  Black: '#212121FF',
  White: '#B2B2B2FF',
} as const;

export type StripeColor = keyof typeof COLOR_HEX;

/** Every stripe colour. */
export const STRIPE_COLORS = Object.keys(COLOR_HEX) as readonly StripeColor[];

/** Tie order of the stripe: equal counts keep this order. */
const STRIPE_ORDER: readonly StripeColor[] = [
  'Blue',
  'White',
  'Green',
  'Purple',
  'Black',
  'Red',
  'Yellow',
];

export interface StripeSegment {
  color: StripeColor;
  count: number;
}

/**
 * Colour counts over the given cards (a multi-colour card counts once per colour; unknown colours
 * are ignored), non-zero only, sorted by count descending.
 */
export function colorStripe(cards: readonly Card[]): StripeSegment[] {
  const counts = new Map<StripeColor, number>(STRIPE_ORDER.map((color) => [color, 0]));
  for (const card of cards) {
    for (const color of card.color) {
      const current = counts.get(color as StripeColor);
      if (current !== undefined) counts.set(color as StripeColor, current + 1);
    }
  }
  return colorStripeFromCounts(Object.fromEntries(counts) as Record<StripeColor, number>);
}

/** The stripe of precomputed colour counts (deck statistics): non-zero only, by count descending. */
export function colorStripeFromCounts(
  counts: Readonly<Record<StripeColor, number>>,
): StripeSegment[] {
  return STRIPE_ORDER.map((color) => ({ color, count: counts[color] }))
    .filter((segment) => segment.count > 0)
    .sort((a, b) => b.count - a.count);
}

/**
 * Hard-stop 90° gradient of the stripe, byte-identical to the old app. Only when all seven colours
 * are present is the last stop forced to 100%; otherwise it ends at the summed percentage. An empty
 * stripe yields `linear-gradient(90deg, )`, which browsers ignore (no background), as before.
 */
export function colorStripeGradient(stripe: readonly StripeSegment[]): string {
  const total = stripe.reduce((sum, segment) => sum + segment.count, 0);
  const parts: string[] = [];
  let accumulated = 0;
  stripe.forEach(({ color, count }, index) => {
    const share = (count / total) * 100;
    const start = accumulated;
    let end = accumulated + share;
    if (index === STRIPE_ORDER.length - 1) end = 100;
    parts.push(`${COLOR_HEX[color]} ${start.toFixed(2)}%`);
    parts.push(`${COLOR_HEX[color]} ${end.toFixed(2)}%`);
    accumulated += share;
  });
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}
