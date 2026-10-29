/**
 * The SFX on/off switch (legacy `sfxEnabled` + "Mute / Unmute SFX" button). On by default (human
 * 2026-10-29; legacy defaulted to off): only a stored "false" mutes. Remembered in `localStorage`
 * (`drasil.sfxEnabled`); a blocked or throwing storage falls back to the in-memory value.
 * External store: only the toggle button subscribes (`useSyncExternalStore`).
 */
export const SFX_ENABLED_KEY = 'drasil.sfxEnabled';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export interface SfxSettings {
  subscribe(listener: () => void): () => void;
  getEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  toggle(): void;
}

export function createSfxSettings(storage: () => Storage | undefined): SfxSettings {
  const listeners = new Set<() => void>();
  let enabled: boolean | null = null;

  const read = (): boolean => {
    try {
      return storage()?.getItem(SFX_ENABLED_KEY) !== 'false';
    } catch {
      return true;
    }
  };

  const settings: SfxSettings = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getEnabled() {
      if (enabled === null) enabled = read();
      return enabled;
    },
    setEnabled(next) {
      if (next === settings.getEnabled()) return;
      enabled = next;
      try {
        storage()?.setItem(SFX_ENABLED_KEY, String(next));
      } catch {
        // Private mode / blocked storage: the choice lasts for this page only.
      }
      for (const listener of listeners) listener();
    },
    toggle() {
      settings.setEnabled(!settings.getEnabled());
    },
  };
  return settings;
}

export const sfxSettings = createSfxSettings(() => globalThis.localStorage);
