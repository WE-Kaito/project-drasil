import { useMediaQuery } from './useMediaQuery';

/**
 * Compact landscape mode (ADR-041, e.g. iPhone SE landscape 667×375): the viewport is lower than
 * 450 px. CSS uses the `compact:` variant (index.css, same query); this hook is only for the few
 * places React must branch (collapsible page bar, opponent strip, peek sheet).
 */
export const COMPACT_QUERY = '(max-height: 449px)';

export function useCompact(): boolean {
  return useMediaQuery(COMPACT_QUERY);
}
