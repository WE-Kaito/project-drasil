/**
 * Pure volume helpers for the SFX slider and the radio (human 2026-11-08, ADR-077). Volumes are
 * whole percents 0–100.
 */

/** SFX slider default: 80 % plays every sound at exactly its pre-slider level. */
export const DEFAULT_SFX_VOLUME = 80;
/** Radio slider default (legacy `musicVolume` default 0.5). */
export const DEFAULT_MUSIC_VOLUME = 50;
/** Legacy `music.volume = musicVolume * 0.75`: the radio never plays louder than 75 %. */
export const MUSIC_HEADROOM = 0.75;

/** Clamps to a whole percent 0–100; anything non-finite becomes `fallback`. */
export function clampPercent(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** A stored percent ("80"); missing / garbage → `fallback`. */
export function parsePercent(raw: string | null | undefined, fallback: number): number {
  if (raw === null || raw === undefined || raw.trim() === '') return fallback;
  return clampPercent(Number(raw), fallback);
}

/**
 * Multiplier on each sound's own gain (`SOUNDS[id].volume`): 1 at the 80 % default (today's level),
 * 0 at 0 %, 1.25 at 100 % (a Web Audio GainNode may exceed 1).
 */
export function sfxGainFactor(percent: number): number {
  return clampPercent(percent, DEFAULT_SFX_VOLUME) / DEFAULT_SFX_VOLUME;
}

/** `HTMLMediaElement.volume` (0–1) for the radio at `percent`, with the legacy 0.75 headroom. */
export function musicElementVolume(percent: number): number {
  return (clampPercent(percent, DEFAULT_MUSIC_VOLUME) / 100) * MUSIC_HEADROOM;
}

export type VolumeLevel = 'off' | 'low' | 'high';

/** Speaker icon state: 0 → off (crossed, legacy red), below 50 → low, else high. */
export function volumeLevel(percent: number): VolumeLevel {
  if (percent <= 0) return 'off';
  return percent < 50 ? 'low' : 'high';
}
