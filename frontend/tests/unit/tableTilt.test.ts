import { describe, expect, it } from 'vitest';
import { projectedHeight, solveTableTilt } from '../../src/components/features/game/tableTilt';

describe('table tilt (compact landscape)', () => {
  it('projects a plane tilted about the edge on the perspective origin', () => {
    expect(projectedHeight(200, 0, 900)).toBeCloseTo(200);
    // h·cos θ · p / (p + h·sin θ)
    expect(projectedHeight(299, 55, 900)).toBeCloseTo(134.8, 1);
    expect(projectedHeight(299, 90, 900)).toBeCloseTo(0);
  });

  it('solves the one angle at which both fields fill the available height', () => {
    // 667×375: 226 px for the opponent half (299) and the own field (194)
    const { tilt, oppProjected } = solveTableTilt(226, 299, 194, 900);
    expect(tilt).toBeGreaterThan(50);
    expect(tilt).toBeLessThan(60);
    expect(oppProjected).toBe(Math.ceil(projectedHeight(299, tilt, 900)));
    const sum = projectedHeight(299, tilt, 900) + projectedHeight(194, tilt, 900);
    expect(Math.abs(sum - 226)).toBeLessThan(0.5);
  });

  it('flattens with more height, stays flat when both fit, caps at 80°', () => {
    expect(solveTableTilt(400, 299, 194, 900).tilt).toBeLessThan(
      solveTableTilt(226, 299, 194, 900).tilt,
    );
    expect(solveTableTilt(600, 299, 194, 900)).toEqual({ tilt: 0, oppProjected: 299 });
    expect(solveTableTilt(10, 299, 194, 900).tilt).toBe(80);
  });
});
