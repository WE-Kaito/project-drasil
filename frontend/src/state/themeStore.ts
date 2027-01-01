/**
 * The two themes (human 2027-01-01): `digital` = dark mode, the default, and `nature` = light mode.
 * Both keep light text on glass and Tailwind's `.dark` class on <html>; they differ in the page
 * background (index.css) and the glass shade (tokens.css), keyed on `html[data-theme]`.
 * Remembered in `localStorage` (`drasil.theme`); a blocked or throwing storage falls back to the
 * in-memory value. External store: only the theme button subscribes.
 */
export type Theme = 'digital' | 'nature';
/** `game`: a board is shown, over the playmat variant of the theme's background. */
export type Scene = 'menu' | 'game';

export const THEME_KEY = 'drasil.theme';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export interface ThemeStore {
  subscribe(listener: () => void): () => void;
  getTheme(): Theme;
  toggle(): void;
}

export function createThemeStore(storage: () => Storage | undefined): ThemeStore {
  const listeners = new Set<() => void>();
  let theme: Theme | null = null;

  const store: ThemeStore = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getTheme() {
      if (theme === null) {
        try {
          theme = storage()?.getItem(THEME_KEY) === 'nature' ? 'nature' : 'digital';
        } catch {
          theme = 'digital';
        }
      }
      return theme;
    },
    toggle() {
      theme = store.getTheme() === 'digital' ? 'nature' : 'digital';
      try {
        storage()?.setItem(THEME_KEY, theme);
      } catch {
        // Private mode / blocked storage: the choice lasts for this page only.
      }
      for (const listener of listeners) listener();
    },
  };
  return store;
}

export const themeStore = createThemeStore(() => globalThis.localStorage);

/**
 * Whether an online game shows its board right now (`useBoardScene`): set by the page, because the
 * stages before it (lobby, deck pick, rock-paper-scissors) share its route.
 */
export const boardScene = createFlag();

function createFlag() {
  const listeners = new Set<() => void>();
  let on = false;
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => on,
    set(next: boolean) {
      if (on === next) return;
      on = next;
      for (const listener of listeners) listener();
    },
  };
}

/** `/playground` is always the board; an online game only while it shows one. */
export function sceneOf(pathname: string, boardShown: boolean): Scene {
  return boardShown || /^\/playground\/?$/i.test(pathname) ? 'game' : 'menu';
}

interface Root {
  dataset: Partial<Record<string, string>>;
}
interface PathSource {
  state: { location: { pathname: string } };
  subscribe(listener: () => void): () => void;
}

/**
 * Keeps `data-theme` and `data-scene` on `root` (<html>) in step with the theme, the router and the
 * board. Called once in main.tsx before React renders, so a stored light mode never shows the dark
 * one first.
 */
export function bindTheme(root: Root, router: PathSource) {
  const apply = () => {
    root.dataset.theme = themeStore.getTheme();
    root.dataset.scene = sceneOf(router.state.location.pathname, boardScene.get());
  };
  apply();
  themeStore.subscribe(apply);
  boardScene.subscribe(apply);
  router.subscribe(apply);
}
