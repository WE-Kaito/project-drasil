import { describe, expect, it } from 'vitest';
import {
  clampPercent,
  musicElementVolume,
  parsePercent,
  sfxGainFactor,
  volumeLevel,
} from '../../src/sound/volume';

describe('volume helpers (ADR-077)', () => {
  it('SFX gain: × 1 at the 80 % default, 0 at 0 %, × 1.25 at 100 %, linear between', () => {
    expect(sfxGainFactor(80)).toBe(1);
    expect(sfxGainFactor(0)).toBe(0);
    expect(sfxGainFactor(100)).toBe(1.25);
    expect(sfxGainFactor(40)).toBe(0.5);
    // a sound's effective gain = its legacy volume × the factor
    expect(0.25 * sfxGainFactor(80)).toBe(0.25);
  });

  it('music: the slider × the legacy 0.75 headroom', () => {
    expect(musicElementVolume(50)).toBe(0.375);
    expect(musicElementVolume(100)).toBe(0.75);
    expect(musicElementVolume(0)).toBe(0);
  });

  it('clamps and parses whole percents', () => {
    expect(clampPercent(42.4, 80)).toBe(42);
    expect(clampPercent(120, 80)).toBe(100);
    expect(clampPercent(-1, 80)).toBe(0);
    expect(clampPercent(Number.NaN, 80)).toBe(80);
    expect(parsePercent(null, 80)).toBe(80);
    expect(parsePercent('', 80)).toBe(80);
    expect(parsePercent('abc', 80)).toBe(80);
    expect(parsePercent('65', 80)).toBe(65);
  });

  it('icon level: off at 0, low below 50, high from 50', () => {
    expect(volumeLevel(0)).toBe('off');
    expect(volumeLevel(1)).toBe('low');
    expect(volumeLevel(49)).toBe('low');
    expect(volumeLevel(50)).toBe('high');
    expect(volumeLevel(100)).toBe('high');
  });
});
