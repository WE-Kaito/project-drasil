import { useMediaQuery } from './useMediaQuery';

/**
 * Compact landscape mode (ADR-041, e.g. iPhone SE landscape 667×375): the viewport is lower than
 * 600 px. CSS uses the `compact:` variant (index.css, same query); this hook is only for the few
 * places React must branch (collapsible page bar, table tilt).
 */
export const COMPACT_QUERY = '(max-height: 599px)';

export function useCompact(): boolean {
  return useMediaQuery(COMPACT_QUERY);
}

/**
 * A phone held sideways (human 2026-12-25): the compact height in landscape. The card details
 * dialog shows image and details side by side there (`CardDetailsDialog`).
 */
export const LANDSCAPE_PHONE_QUERY = '(max-height: 599px) and (orientation: landscape)';

/**
 * Rotate screen (human 2026-10-25; revised 2026-11-05): every viewport narrower than 600 px and
 * at least 600 px high, regardless of touch or pointer (portrait phones, narrow windows); lower
 * viewports keep the compact board, which breaks otherwise. The game page shows
 * the rotate screen instead of the board; the session keeps running underneath.
 */
/**
 * Board cards at their two smallest sizes, 61×85 or 57×80 (`game.css` `.game-sizes`: the base
 * below 391 px width, and every viewport up to 752 px high). Keep in sync with those media rules.
 */
export const SMALL_CARDS_QUERY = '(max-width: 390px), (max-height: 752px)';

export function useSmallCards(): boolean {
  return useMediaQuery(SMALL_CARDS_QUERY);
}

export const PORTRAIT_PHONE_QUERY = '(min-height: 600px) and (max-width: 599px)';

export function usePortraitPhone(): boolean {
  return useMediaQuery(PORTRAIT_PHONE_QUERY);
}
