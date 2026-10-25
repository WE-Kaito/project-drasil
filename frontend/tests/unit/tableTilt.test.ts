import { describe, expect, it } from 'vitest';
import { projectedHeight, solveTableTilt } from '../../src/components/features/game/tableTiltMath';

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
});
