import { describe, expect, it, vi } from 'vitest';
import {
  SFX_ENABLED_KEY,
  SFX_VOLUME_KEY,
  createSfxSettings,
  readSfxVolume,
} from '../../src/sound/sfxSettings';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

describe('sfxSettings (volume, ADR-077)', () => {
  it('defaults to 80 % (= the levels before the slider)', () => {
    const settings = createSfxSettings(() => memoryStorage());
    expect(settings.getVolume()).toBe(80);
    expect(settings.getEnabled()).toBe(true);
  });

  it('migrates the old on/off flag: "false" → 0 (muted), "true" → 80', () => {
    expect(readSfxVolume(memoryStorage({ [SFX_ENABLED_KEY]: 'false' }))).toBe(0);
    expect(readSfxVolume(memoryStorage({ [SFX_ENABLED_KEY]: 'true' }))).toBe(80);
    const muted = createSfxSettings(() => memoryStorage({ [SFX_ENABLED_KEY]: 'false' }));
    expect(muted.getEnabled()).toBe(false);
  });

  it('a stored volume wins over the old flag; garbage falls back to 80, out of range clamps', () => {
    expect(
      readSfxVolume(memoryStorage({ [SFX_VOLUME_KEY]: '35', [SFX_ENABLED_KEY]: 'false' })),
    ).toBe(35);
    expect(readSfxVolume(memoryStorage({ [SFX_VOLUME_KEY]: 'loud' }))).toBe(80);
    expect(readSfxVolume(memoryStorage({ [SFX_VOLUME_KEY]: '140' }))).toBe(100);
    expect(readSfxVolume(memoryStorage({ [SFX_VOLUME_KEY]: '-3' }))).toBe(0);
  });

  it('persists changes, drops the old flag and notifies subscribers', () => {
    const storage = memoryStorage({ [SFX_ENABLED_KEY]: 'false' });
    const settings = createSfxSettings(() => storage);
    const listener = vi.fn();
    settings.subscribe(listener);
    settings.setVolume(42);
    expect(settings.getVolume()).toBe(42);
    expect(storage.data.get(SFX_VOLUME_KEY)).toBe('42');
    expect(storage.data.has(SFX_ENABLED_KEY)).toBe(false);
    // A fresh instance (next page load) sees the stored choice.
    expect(createSfxSettings(() => storage).getVolume()).toBe(42);
    settings.setVolume(0);
    expect(settings.getEnabled()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('setting the current value does not write or notify', () => {
    const storage = memoryStorage();
    const settings = createSfxSettings(() => storage);
    const listener = vi.fn();
    settings.subscribe(listener);
    settings.setVolume(80);
    expect(listener).not.toHaveBeenCalled();
    expect(storage.data.has(SFX_VOLUME_KEY)).toBe(false);
  });

  it('survives a throwing or missing storage (in-memory only)', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const settings = createSfxSettings(() => throwing);
    expect(settings.getVolume()).toBe(80);
    settings.setVolume(10);
    expect(settings.getVolume()).toBe(10);
    const none = createSfxSettings(() => undefined);
    expect(none.getVolume()).toBe(80);
    none.setVolume(0);
    expect(none.getEnabled()).toBe(false);
  });
});
