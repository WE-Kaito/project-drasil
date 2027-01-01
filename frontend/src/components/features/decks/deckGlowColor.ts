import { colorStripeFromCounts, statisticsColors, type DeckStatistics } from '@drasil/shared';

/**
 * The deck's primary card colour (most copies; stripe tie order) in lower case, the value of
 * `data-deck-color` (`deckPick.css`); `null` for a deck without coloured cards.
 */
export const deckGlowColor = (statistics: DeckStatistics): string | null =>
  colorStripeFromCounts(statisticsColors(statistics))[0]?.color.toLowerCase() ?? null;
