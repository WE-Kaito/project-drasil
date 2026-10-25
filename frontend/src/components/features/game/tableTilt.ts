import { useEffect, type RefObject } from 'react';
import { useCompact } from '../../../state/compact';
import { solveTableTilt } from './tableTiltMath';

/**
 * Compact landscape (ADR-041): the board as one 3D table. The opponent half and the own field are
 * two parts of ONE plane (the opponent's layout box sits right above the own field's), both
 * transformed by `perspective(--table-perspective) rotateX(--table-tilt)` about the same point (the
 * own field's bottom edge), so they meet without a seam. Solves the angle at which the whole plane
 * projects onto the height above that pivot and writes `--table-tilt` on the board. Runs only on
 * resize (ResizeObserver; layout offsets ignore transforms, so the write never feeds back).
 */
export function useTableTilt(boardRef: RefObject<HTMLDivElement | null>) {
  const compact = useCompact();
  useEffect(() => {
    const board = boardRef.current;
    if (!board || !compact) return;
    const opp = board.querySelector<HTMLElement>('[data-half="opponent"]');
    const own = board.querySelector<HTMLElement>('[data-testid="own-field"]');
    if (!opp || !own) return;
    const fit = () => {
      const p = parseFloat(getComputedStyle(board).getPropertyValue('--table-perspective')) || 900;
      // Both are absolutely positioned in the board (their offset parent): layout coordinates.
      const pivot = own.offsetTop + own.offsetHeight;
      const tilt = `${solveTableTilt(pivot, pivot - opp.offsetTop, p)}deg`;
      if (board.style.getPropertyValue('--table-tilt') !== tilt)
        board.style.setProperty('--table-tilt', tilt);
    };
    const observer = new ResizeObserver(fit);
    for (const el of [board, opp, own]) observer.observe(el);
    fit();
    return () => {
      observer.disconnect();
      board.style.removeProperty('--table-tilt');
    };
  }, [boardRef, compact]);
}
