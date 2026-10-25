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
 * Portrait phones (human 2026-10-25): narrower than 550 px and at least 600 px high (below that
 * the viewport is compact landscape). The game page shows the rotate screen instead of the board;
 * the session keeps running underneath.
 */
export const PORTRAIT_PHONE_QUERY = '(min-height: 600px) and (max-width: 549px)';

export function usePortraitPhone(): boolean {
  return useMediaQuery(PORTRAIT_PHONE_QUERY);
}
