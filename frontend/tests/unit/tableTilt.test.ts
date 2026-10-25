import { describe, expect, it } from 'vitest';
import {
  MIN_TABLE_TILT,
  farEdgeScale,
  projectedHeight,
  solveTable,
  solveTableTilt,
} from '../../src/components/features/game/tableTiltMath';

describe('table tilt (compact landscape)', () => {
  it('projects a plane tilted about its bottom edge on the perspective origin', () => {
    expect(projectedHeight(200, 0, 900)).toBeCloseTo(200);
    // h·cos θ · p / (p + h·sin θ)
    expect(projectedHeight(299, 55, 900)).toBeCloseTo(134.8, 1);
    expect(projectedHeight(299, 90, 900)).toBeCloseTo(0);
  });

  it('solves the one angle at which the continuous plane fills the available height', () => {
    // 667×375: opponent half 299 + gap 4 + own field 194 = 497 px of plane, 322 px above the pivot
    const tilt = solveTableTilt(322, 497, 900);
    expect(tilt).toBeGreaterThan(30);
    expect(tilt).toBeLessThan(36);
    expect(Math.abs(projectedHeight(497, tilt, 900) - 322)).toBeLessThan(0.5);
  });

  it('a continuous plane is shorter than two separately tilted fields: the far part shrinks more', () => {
    const tilt = 50;
    const joint = projectedHeight(497, tilt, 900);
    const separate = projectedHeight(299, tilt, 900) + projectedHeight(194, tilt, 900);
    expect(joint).toBeLessThan(separate);
  });

  it('flattens with more height, stays flat when it fits, caps at 80°', () => {
    expect(solveTableTilt(400, 497, 900)).toBeLessThan(solveTableTilt(322, 497, 900));
    expect(solveTableTilt(600, 497, 900)).toBe(0);
    expect(solveTableTilt(10, 497, 900)).toBe(80);
  });

  it('keeps the natural fields while the solved angle is at least the minimum', () => {
    // 667×375: 2 × 194 + 4 = 392 px of plane, 291 px between the pivot and the top strip
    const r = solveTable(291, 194, 4, 900);
    expect(r.field).toBe(194);
    expect(r.tilt).toBeGreaterThan(MIN_TABLE_TILT);
    expect(Math.abs(projectedHeight(392, r.tilt, 900) - 291)).toBeLessThan(0.5);
  });

  it('above that holds the minimum tilt and grows both fields until the plane fills the height', () => {
    // 1366×599: 515 px available — flat would fit, so the fields grow at 20°
    const r = solveTable(515, 194, 4, 900);
    expect(r.tilt).toBe(MIN_TABLE_TILT);
    expect(r.field).toBeGreaterThan(194);
    expect(Math.abs(projectedHeight(2 * r.field + 4, MIN_TABLE_TILT, 900) - 515)).toBeLessThan(2);
  });

  it('scales the far edge by p / (p + h·sin θ): 1 flat, smaller the steeper and longer', () => {
    expect(farEdgeScale(392, 0, 900)).toBe(1);
    expect(farEdgeScale(392, 30, 900)).toBeCloseTo(900 / (900 + 196), 5);
    expect(farEdgeScale(392, 40, 900)).toBeLessThan(farEdgeScale(392, 30, 900));
    expect(farEdgeScale(500, 30, 900)).toBeLessThan(farEdgeScale(392, 30, 900));
  });
});
