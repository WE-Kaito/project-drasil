/**
 * The SFX volume (human 2026-11-08, ADR-077; before: the legacy `sfxEnabled` on/off switch).
 * 0–100 %, default 80 % (= the levels before the slider, see `sfxGainFactor`), 0 % = muted.
 * Remembered in `localStorage` (`drasil.sfxVolume`); a blocked or throwing storage falls back to
 * the in-memory value. Migration: without a stored volume the old `drasil.sfxEnabled` flag decides
 * ("false" → 0 %, anything else → 80 %); the first change writes the volume and drops the flag.
 * External store: only the volume button / popover subscribe (`useSyncExternalStore`); `sfx.ts`
 * reads the value on each play, so a sound never re-renders anything.
 */
import { DEFAULT_SFX_VOLUME, clampPercent, parsePercent } from './volume';

export const SFX_VOLUME_KEY = 'drasil.sfxVolume';
/** The pre-slider on/off flag, only read for the migration. */
export const SFX_ENABLED_KEY = 'drasil.sfxEnabled';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'> &
  Partial<Pick<globalThis.Storage, 'removeItem'>>;

export interface SfxSettings {
  subscribe(listener: () => void): () => void;
  /** 0–100. */
  getVolume(): number;
  setVolume(percent: number): void;
  /** Volume above 0. */
  getEnabled(): boolean;
}

/** Initial volume from storage: the stored percent, else the migrated on/off flag. */
export function readSfxVolume(storage: Pick<Storage, 'getItem'> | undefined): number {
  const stored = storage?.getItem(SFX_VOLUME_KEY);
  if (stored !== null && stored !== undefined) return parsePercent(stored, DEFAULT_SFX_VOLUME);
  return storage?.getItem(SFX_ENABLED_KEY) === 'false' ? 0 : DEFAULT_SFX_VOLUME;
}

export function createSfxSettings(storage: () => Storage | undefined): SfxSettings {
  const listeners = new Set<() => void>();
  let volume: number | null = null;

  const settings: SfxSettings = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getVolume() {
      if (volume === null) {
        try {
          volume = readSfxVolume(storage());
        } catch {
          volume = DEFAULT_SFX_VOLUME;
        }
      }
      return volume;
    },
    setVolume(percent) {
      const next = clampPercent(percent, settings.getVolume());
      if (next === settings.getVolume()) return;
      volume = next;
      try {
        const s = storage();
        s?.setItem(SFX_VOLUME_KEY, String(next));
        s?.removeItem?.(SFX_ENABLED_KEY);
      } catch {
        // Private mode / blocked storage: the choice lasts for this page only.
      }
      for (const listener of listeners) listener();
    },
    getEnabled() {
      return settings.getVolume() > 0;
    },
  };
  return settings;
}

export const sfxSettings = createSfxSettings(() => globalThis.localStorage);
