import { useEffect, useRef, type RefObject } from 'react';

/**
 * Infinite scroll: calls `onReach` whenever the returned sentinel element (put after the list's
 * last row) scrolls into view inside `root` (the list's scroll area), with a little lead. Only
 * while `enabled` (a next page exists and none is loading). One IntersectionObserver, no scroll
 * listener.
 */
export function useInfiniteSentinel(
  root: RefObject<HTMLElement | null>,
  onReach: () => void,
  enabled: boolean,
): RefObject<HTMLLIElement | null> {
  const sentinel = useRef<HTMLLIElement | null>(null);
  const reach = useRef(onReach);
  useEffect(() => {
    reach.current = onReach;
  });
  useEffect(() => {
    const el = sentinel.current;
    if (!enabled || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) reach.current();
      },
      { root: root.current, rootMargin: '0px 0px 48px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, root]);
  return sentinel;
}
