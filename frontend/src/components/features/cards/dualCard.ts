import type { Card } from '@drasil/shared';
import { CARD_COLORS } from './cardColors';

/** A dual card: Digimon and Option in one ("A / B": the Digimon's name, then the Option's). */
export const isDualCard = (card: Pick<Card, 'cardType'>) => card.cardType === 'Digimon/Option';

/**
 * The two names in a dual card's name, split at the first "/" (human 2026-12-25): the Digimon's,
 * then the Option's. A name without a "/" stays one name.
 */
export function dualNames(name: string): string[] {
  const at = name.indexOf('/');
  const [first, second] = at < 0 ? [name, ''] : [name.slice(0, at), name.slice(at + 1)];
  const names = [first.trim(), second.trim()].filter((n) => n !== '');
  return names.length > 0 ? names : [name];
}

/**
 * Colours of a dual card's Option side: the colour words of its option colour requirement (read
 * like the custom card frames read it), else the card's colours.
 */
export function optionSideColors(
  card: Pick<Card, 'color' | 'optionCardColorRequirement'>,
): string[] {
  const named = (card.optionCardColorRequirement ?? '')
    .split(/[^A-Za-z]+/)
    .map((w) => Object.keys(CARD_COLORS).find((c) => c.toLowerCase() === w.toLowerCase()))
    .filter((c): c is string => !!c);
  return named.length > 0 ? [...new Set(named)] : card.color;
}
