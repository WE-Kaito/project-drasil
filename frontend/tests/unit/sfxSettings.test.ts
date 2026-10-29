import { describe, expect, it, vi } from 'vitest';
import { SFX_ENABLED_KEY, createSfxSettings } from '../../src/sound/sfxSettings';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

describe('sfxSettings', () => {
  it('is on by default (human 2026-10-29; legacy was off)', () => {
    expect(createSfxSettings(() => memoryStorage()).getEnabled()).toBe(true);
  });

  it('reads the stored value; only an explicit "false" mutes', () => {
    expect(createSfxSettings(() => memoryStorage({ [SFX_ENABLED_KEY]: 'true' })).getEnabled()).toBe(
      true,
    );
    expect(
      createSfxSettings(() => memoryStorage({ [SFX_ENABLED_KEY]: 'false' })).getEnabled(),
    ).toBe(false);
  });

  it('persists toggles and notifies subscribers', () => {
    const storage = memoryStorage();
    const settings = createSfxSettings(() => storage);
    const listener = vi.fn();
    settings.subscribe(listener);
    settings.toggle();
    expect(settings.getEnabled()).toBe(false);
    expect(storage.data.get(SFX_ENABLED_KEY)).toBe('false');
    // A fresh instance (next page load) sees the stored choice.
    expect(createSfxSettings(() => storage).getEnabled()).toBe(false);
    settings.setEnabled(true);
    expect(storage.data.get(SFX_ENABLED_KEY)).toBe('true');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('setting the current value does not write or notify', () => {
    const storage = memoryStorage();
    const settings = createSfxSettings(() => storage);
    const listener = vi.fn();
    settings.subscribe(listener);
    settings.setEnabled(true);
    expect(listener).not.toHaveBeenCalled();
    expect(storage.data.has(SFX_ENABLED_KEY)).toBe(false);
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
    expect(settings.getEnabled()).toBe(true);
    settings.toggle();
    expect(settings.getEnabled()).toBe(false);
    const none = createSfxSettings(() => undefined);
    expect(none.getEnabled()).toBe(true);
    none.toggle();
    expect(none.getEnabled()).toBe(false);
  });
});
