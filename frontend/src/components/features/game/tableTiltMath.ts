/*
 * The table tilt's pure geometry (ADR-041), kept free of React and the DOM: the unit test imports
 * it into the Node test project (`tsconfig.node.json`, lib ES2023 only). Importing the hook module
 * there would load `@types/react`, whose global DOM stubs (`interface HTMLElement {}` …) turn the
 * e2e specs' `el` parameters into empty types.
 */

/**
 * Projected height of a plane of layout height `h` tilted by `deg` about its bottom edge, seen
 * through `perspective(p)` with the origin on that edge (`transform-origin` on the pivot line).
 */
export function projectedHeight(h: number, deg: number, p: number): number {
  const rad = (deg * Math.PI) / 180;
  return (h * Math.cos(rad) * p) / (p + h * Math.sin(rad));
}

/**
 * The one angle at which the table plane — own field + gap + opponent half, one continuous plane
 * tilted about the own field's bottom edge — projects to exactly `available` px (bisection; the
 * projection shrinks monotonically with the angle). Flat when it fits untilted, at most 80° when
 * nothing fits. Rounded to 0.1°.
 */
export function solveTableTilt(available: number, plane: number, p: number): number {
  let lo = 0;
  let hi = 80;
  if (projectedHeight(plane, lo, p) <= available) hi = 0;
  else if (projectedHeight(plane, hi, p) > available) lo = 80;
  else
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (projectedHeight(plane, mid, p) > available) lo = mid;
      else hi = mid;
    }
  return Math.round(hi * 10) / 10;
}

/** The flattest the table gets: above this the fields grow instead (upper end of compact). */
export const MIN_TABLE_TILT = 20;

/**
 * The table for the available height: the angle for fields of their natural height `field`
 * (`solveTableTilt`); where that angle would drop below `minTilt` (taller compact viewports, the
 * plane nearly fits flat), the tilt stays at `minTilt` and both fields grow to the height at which
 * the plane (2 fields + gap) fills the available height exactly at that angle:
 * P = A·p / (p·cos θ − A·sin θ). `field` in the result is the field height to use.
 */
export function solveTable(
  available: number,
  field: number,
  gap: number,
  p: number,
  minTilt = MIN_TABLE_TILT,
): { tilt: number; field: number } {
  const tilt = solveTableTilt(available, 2 * field + gap, p);
  if (tilt >= minTilt) return { tilt, field };
  const rad = (minTilt * Math.PI) / 180;
  const plane = (available * p) / (p * Math.cos(rad) - available * Math.sin(rad));
  return { tilt: minTilt, field: Math.floor(Math.max(field, (plane - gap) / 2)) };
}

/**
 * Horizontal scale of the plane's far (top) edge under the perspective: a plane of layout height
 * `h` tilted by `deg` about its bottom edge puts that edge `h·sin θ` behind the pivot, so lengths
 * there shrink by p / (p + h·sin θ) towards the perspective origin (the plane's centre line).
 * The flat overlays at the far edge (opponent hand and avatar) use it to stay over the projected
 * opponent battle area.
 */
export function farEdgeScale(h: number, deg: number, p: number): number {
  const rad = (deg * Math.PI) / 180;
  return p / (p + h * Math.sin(rad));
}
