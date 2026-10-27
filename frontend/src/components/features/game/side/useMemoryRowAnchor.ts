import { useEffect, type RefObject } from 'react';

/**
 * Writes `--memrow-y` on `root`: the control row's (memory bar's) centre, measured from the top
 * of `root`, so the side panels' pull tabs (children of `root`'s row) sit at that row. Updated
 * by a ResizeObserver on the root and the row; never through React.
 */
export function useMemoryRowAnchor(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const row = el.querySelector<HTMLElement>('[data-testid="board-controls"]');
    const update = () => {
      if (!row) return;
      const r = row.getBoundingClientRect();
      // `display: contents` (compact) has no box: keep the last value, the tabs are hidden there.
      if (r.height === 0) return;
      const top = el.getBoundingClientRect().top;
      el.style.setProperty('--memrow-y', `${Math.round(r.top - top + r.height / 2)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (row) observer.observe(row);
    return () => observer.disconnect();
  }, [root]);
}
