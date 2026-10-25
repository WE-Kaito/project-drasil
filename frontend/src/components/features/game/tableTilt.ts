import { useEffect, type RefObject } from 'react';
import { useCompact } from '../../../state/compact';

/**
 * Projected height of a plane of layout height `h` tilted by `deg` about the edge that lies on the
 * perspective origin's line (`perspective-origin` on the pivot edge), viewed with `perspective` p.
 */
export function projectedHeight(h: number, deg: number, p: number): number {
  const rad = (deg * Math.PI) / 180;
  return (h * Math.cos(rad) * p) / (p + h * Math.sin(rad));
}

export interface TableTilt {
  /** The shared tilt angle of both fields, degrees. */
  tilt: number;
  /** Projected height of the opponent half (its wrapper's height); the own field gets the rest. */
  oppProjected: number;
}

/**
 * The one angle at which the opponent half (`opp`) and the own field (`own`), both tilted by it,
 * fill `available` px together (bisection; the projection shrinks monotonically with the angle).
 * Flat when both fit untilted, at most 80° when nothing fits.
 */
export function solveTableTilt(available: number, opp: number, own: number, p: number): TableTilt {
  const total = (deg: number) => projectedHeight(opp, deg, p) + projectedHeight(own, deg, p);
  let lo = 0;
  let hi = 80;
  if (total(lo) <= available) hi = 0;
  else if (total(hi) > available) lo = 80;
  else
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (total(mid) > available) lo = mid;
      else hi = mid;
    }
  const tilt = Math.round(hi * 10) / 10;
  return { tilt, oppProjected: Math.ceil(projectedHeight(opp, tilt, p)) };
}

/**
 * Compact landscape (ADR-041): the board as one 3D table. Both fields share one tilt angle, solved
 * from the height the two perspective wrappers have together (the own field's wrapper is `flex-1`,
 * so the sum stays the same when the opponent's height changes); writes `--table-tilt` and
 * `--opp-projected` on the board. Runs only on resize (ResizeObserver), never per frame.
 */
export function useTableTilt(boardRef: RefObject<HTMLDivElement | null>) {
  const compact = useCompact();
  useEffect(() => {
    const board = boardRef.current;
    if (!board || !compact) return;
    const q = (sel: string) => board.querySelector<HTMLElement>(sel);
    const oppWrap = q('[data-testid="opp-perspective"]');
    const ownWrap = q('[data-testid="own-perspective"]');
    const opp = q('[data-half="opponent"]');
    const own = q('[data-testid="own-field"]');
    if (!oppWrap || !ownWrap || !opp || !own) return;
    const fit = () => {
      const p = parseFloat(getComputedStyle(board).getPropertyValue('--table-perspective')) || 900;
      const available = oppWrap.offsetHeight + ownWrap.offsetHeight;
      const { tilt, oppProjected } = solveTableTilt(
        available,
        opp.offsetHeight,
        own.offsetHeight,
        p,
      );
      // Only on change: the write resizes the wrappers, which reports back to the observer.
      if (board.style.getPropertyValue('--table-tilt') !== `${tilt}deg`)
        board.style.setProperty('--table-tilt', `${tilt}deg`);
      if (board.style.getPropertyValue('--opp-projected') !== `${oppProjected}px`)
        board.style.setProperty('--opp-projected', `${oppProjected}px`);
    };
    const observer = new ResizeObserver(fit);
    for (const el of [oppWrap, ownWrap, opp, own]) observer.observe(el);
    fit();
    return () => {
      observer.disconnect();
      board.style.removeProperty('--table-tilt');
      board.style.removeProperty('--opp-projected');
    };
  }, [boardRef, compact]);
}
