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
