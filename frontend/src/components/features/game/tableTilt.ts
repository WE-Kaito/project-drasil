import { useEffect, type RefObject } from 'react';
import { useCompact } from '../../../state/compact';
import { farEdgeScale, solveTable } from './tableTiltMath';

/**
 * Compact landscape (ADR-041): the board as one 3D table. The opponent field and the own field are
 * two parts of ONE plane (the opponent's layout box sits right above the own field's), both
 * transformed by `perspective(--table-perspective) rotateX(--table-tilt)` about the same point (the
 * own field's bottom edge), so they meet without a seam. Solves the angle at which the whole plane
 * projects onto the height between that pivot and the opponent hand's strip at the top
 * (`--opp-hand-reserve`) and writes `--table-tilt` on the board. Where that angle would fall
 * below `MIN_TABLE_TILT` (the upper end of the compact range), the tilt stays there and both fields
 * grow instead (`--field-h` on the board), so the table always fills the height. Also writes
 * `--far-scale`, the horizontal scale of the plane's far edge (`farEdgeScale`), so the flat
 * opponent hand and avatar can line up with the projected opponent battle area. Runs only on
 * resize (ResizeObserver; layout offsets ignore transforms, so the write never feeds back).
 */
export function useTableTilt(boardRef: RefObject<HTMLDivElement | null>) {
  const compact = useCompact();
  useEffect(() => {
    const board = boardRef.current;
    if (!board || !compact) return;
    const opp = board.querySelector<HTMLElement>('[data-testid="opp-field"]');
    const own = board.querySelector<HTMLElement>('[data-testid="own-field"]');
    if (!opp || !own) return;
    const fit = () => {
      const style = getComputedStyle(board);
      const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
      const p = px('--table-perspective') || 900;
      // Natural field height (`--field-h` in game.css: 1.6 cards + 58 px), before any growth.
      const natural = px('--card-h') * 1.6 + 58;
      // The own field is absolutely positioned in the board (its offset parent): layout coordinates.
      const pivot = own.offsetTop + own.offsetHeight;
      const gap = px('--plane-gap');
      const { tilt, field } = solveTable(pivot - px('--opp-hand-reserve'), natural, gap, p);
      const set = (name: string, value: string | null) => {
        if (board.style.getPropertyValue(name) === (value ?? '')) return;
        if (value === null) board.style.removeProperty(name);
        else board.style.setProperty(name, value);
      };
      set('--table-tilt', `${tilt}deg`);
      set('--field-h', field > natural ? `${field}px` : null);
      set('--far-scale', farEdgeScale(2 * field + gap, tilt, p).toFixed(4));
    };
    const observer = new ResizeObserver(fit);
    for (const el of [board, opp, own]) observer.observe(el);
    fit();
    return () => {
      observer.disconnect();
      board.style.removeProperty('--table-tilt');
      board.style.removeProperty('--field-h');
      board.style.removeProperty('--far-scale');
    };
  }, [boardRef, compact]);
}
