import { describe, expect, it, vi } from 'vitest';
import {
  THEME_KEY,
  bindTheme,
  boardScene,
  createThemeStore,
  sceneOf,
} from '../../src/state/themeStore';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

describe('themeStore', () => {
  it('defaults to digital (dark mode) and stores nothing by itself', () => {
    const storage = memoryStorage();
    expect(createThemeStore(() => storage).getTheme()).toBe('digital');
    expect(storage.data.size).toBe(0);
  });

  it('toggle switches, notifies and is remembered', () => {
    const storage = memoryStorage();
    const store = createThemeStore(() => storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.toggle();
    expect(store.getTheme()).toBe('nature');
    expect(storage.data.get(THEME_KEY)).toBe('nature');
    expect(createThemeStore(() => storage).getTheme()).toBe('nature');
    unsubscribe();
    store.toggle();
    expect(store.getTheme()).toBe('digital');
    expect(createThemeStore(() => storage).getTheme()).toBe('digital');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('a bad stored value is digital', () => {
    for (const bad of ['', 'light', 'NATURE', 'null'])
      expect(createThemeStore(() => memoryStorage({ [THEME_KEY]: bad })).getTheme()).toBe(
        'digital',
      );
  });

  it('a missing or throwing storage still toggles in memory', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    for (const storage of [() => undefined, blocked]) {
      const store = createThemeStore(storage);
      expect(store.getTheme()).toBe('digital');
      store.toggle();
      expect(store.getTheme()).toBe('nature');
    }
  });
});

describe('scene', () => {
  const OTHER = ['/', '/login', '/game', '/game/', '/game/abc', '/decks', '/decks/d1'];

  it('without a board only the playground is the game scene', () => {
    for (const path of ['/playground', '/playground/']) expect(sceneOf(path, false)).toBe('game');
    for (const path of OTHER) expect(sceneOf(path, false)).toBe('menu');
  });

  it('bindTheme follows the route and the board shown by an online game', () => {
    const root = { dataset: {} as Record<string, string> };
    const listeners: (() => void)[] = [];
    const router = {
      state: { location: { pathname: '/game/abc' } },
      subscribe: (l: () => void) => {
        listeners.push(l);
        return () => {};
      },
    };
    bindTheme(root, router);
    expect(root.dataset).toEqual({ theme: 'digital', scene: 'menu' });
    boardScene.set(true);
    expect(root.dataset.scene).toBe('game');
    boardScene.set(false);
    expect(root.dataset.scene).toBe('menu');
    router.state.location.pathname = '/playground';
    listeners.forEach((l) => l());
    expect(root.dataset.scene).toBe('game');
  });
});
