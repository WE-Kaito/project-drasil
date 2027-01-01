import {
  QUICK_PLAY_FORMATS,
  isQuickPlayFormat,
  lobbyFormatDescription,
  lobbyFormatLabel,
  quickPlayBlocker,
  type DeckFormat,
  type QuickPlayFormat,
} from '@drasil/shared';
import { create } from 'zustand';
import { RoomJoinError, joinQuickPlay, type QuickPlaySearch } from '../../../colyseus/adapter';

export type { QuickPlayFormat };

/**
 * Quick Play's modes with their one-line description (the Mode select): the Create room card's
 * formats without "Unlimited + Custom Cards" (ADR-096) — Standard, Unlimited, Highlander, Pauper with their rule, Starter Matchups last with
 * "Random starter deck pair" (human 2026-11-09).
 */
export const QUICK_PLAY_MODES: readonly {
  value: QuickPlayFormat;
  label: string;
  description: string;
}[] = QUICK_PLAY_FORMATS.map((format) => ({
  value: format,
  label: lobbyFormatLabel(format),
  description: format === 'starter' ? 'Random starter deck pair' : lobbyFormatDescription(format),
}));

/** The deck a search runs with: everything the game room needs to set up this seat. */
export interface QuickPlayDeck {
  /** `mine:<id>` / `starter:<id>` (the deck select's value). */
  key: string;
  kind: 'mine' | 'starter';
  name: string;
  main: readonly string[];
  egg: readonly string[];
  mainSleeveId: string;
  eggSleeveId: string;
  /** The deck's server-computed formats (ADR-080). */
  allowedFormats: readonly DeckFormat[];
}

/**
 * `joining`: waiting for the server to accept the queue join (inputs locked, no "searching" yet —
 * legacy showed searching only after the server's acknowledgement); `searching`: in the queue;
 * `matched`: paired, `gameId` set, the countdown runs.
 */
export type QuickPlayStatus = 'idle' | 'joining' | 'searching' | 'matched';

interface QuickPlayState {
  status: QuickPlayStatus;
  /** Format and deck of the running search (`null` while idle; the deck also for Starter). */
  format: QuickPlayFormat | null;
  deck: QuickPlayDeck | null;
  /** Users in the queue (self included) while searching; null before the server said. */
  queueCount: number | null;
  /** The game room once matched. */
  gameId: string | null;
  /** Why the last search ended or failed (shown in the Play view); cleared by the next start. */
  error: string | null;
}

/**
 * Why `deck` may not start a `format` search, or `null` when it may (human 2026-11-04 /
 * 2026-11-09): a deck format needs a deck whose server-computed `allowedFormats` (ADR-080) hold it
 * ("This deck is not Pauper-legal"; Standard keeps "Pick a complete, ban-list-legal deck");
 * "Starter Matchups" needs no deck: both players pick from a fixed matchup in the game room
 * (human 2026-11-07, ADR-066).
 */
export function searchBlocker(
  format: QuickPlayFormat,
  deck:
    | (Pick<QuickPlayDeck, 'allowedFormats'> & Partial<Pick<QuickPlayDeck, 'main' | 'egg'>>)
    | undefined,
): string | null {
  // Custom cards never play in Quick Play (ADR-091): the shared rule reads the lists.
  // The queue room checks the server-loaded deck with the same shared rule.
  return quickPlayBlocker(format, deck);
}

const IDLE = {
  status: 'idle',
  format: null,
  deck: null,
  queueCount: null,
  gameId: null,
} as const satisfies Omit<QuickPlayState, 'error'>;

/**
 * Quick Play search state, outside React: the Play view and the countdown read it with primitive
 * selectors; only the functions below change it, the adapter reports back through them.
 */
export const useQuickPlayStore = create<QuickPlayState>()(() => ({ ...IDLE, error: null }));

/** The running queue connection; null while idle or matched. */
let search: QuickPlaySearch | null = null;
/** Bumped by every start / cancel: a late join result of an older search is discarded. */
let attempt = 0;

const set = (patch: Partial<QuickPlayState>) => useQuickPlayStore.setState(patch);

function failure(error: unknown): string {
  const code = error instanceof RoomJoinError ? error.code : 0;
  if (code === 422) return 'This deck cannot search in this format.';
  if (code === 404) return 'This deck was not found.';
  if (code === 503) return 'Card data is still loading. Try again in a moment.';
  if (code === 401 || code === 403) return 'Your session has ended. Sign in again.';
  return 'Could not reach the server. Try again.';
}

/**
 * Enter the Quick Play queue with `deck` in `format`. Ignored while a search runs or when the deck
 * does not qualify. The single place a search starts (ADR-059): it joins the format's queue room
 * through `colyseus/adapter.ts` with the deck key (the server loads and checks the deck) and
 * shows `searching` only once the server accepted the join. A Starter search carries no deck
 * (ADR-066): the decks are picked in the game room.
 */
export function startSearch(deck: QuickPlayDeck | null | undefined, format: QuickPlayFormat): void {
  if (useQuickPlayStore.getState().status !== 'idle') return;
  if (searchBlocker(format, deck ?? undefined) !== null) return;
  const deckKey = format === 'starter' ? null : (deck?.key ?? null);
  if (format !== 'starter' && deckKey === null) return;
  const mine = ++attempt;
  set({
    ...IDLE,
    status: 'joining',
    format,
    deck: format === 'starter' ? null : (deck ?? null),
    error: null,
  });
  const live = () => mine === attempt;
  joinQuickPlay(format, deckKey, {
    onQueued: (count) => {
      if (live()) set({ queueCount: count });
    },
    onMatched: (gameId) => {
      if (!live()) return;
      search = null;
      set({ status: 'matched', gameId });
    },
    onEnded: (reason) => {
      if (!live()) return;
      search = null;
      set({
        ...IDLE,
        error:
          reason === 'replaced'
            ? 'The search continues in another tab.'
            : 'The connection to the queue was lost.',
      });
    },
  }).then(
    (handle) => {
      if (!live()) {
        handle.cancel(); // cancelled (or the page was left) while joining
        return;
      }
      if (useQuickPlayStore.getState().status !== 'joining') return; // matched / ended already
      search = handle;
      set({ status: 'searching' });
    },
    (error: unknown) => {
      if (!live()) return;
      console.debug('[quick play] join refused', error);
      set({ ...IDLE, error: failure(error) });
    },
  );
}

/** Leave the Quick Play queue (while joining or searching; no-op otherwise). */
export function cancelSearch(): void {
  const { status } = useQuickPlayStore.getState();
  if (status !== 'joining' && status !== 'searching') return;
  attempt += 1;
  search?.cancel();
  search = null;
  set({ ...IDLE, error: null });
}

/** Back to idle from any state (the lobby page unmounts: also ends a match countdown). */
export function resetQuickPlay(): void {
  cancelSearch();
  attempt += 1;
  set({ ...IDLE, error: null });
}

/** Last chosen format and deck, per user (`drasil.quickPlay.<userId>`). */
export interface QuickPlayPrefs {
  format: QuickPlayFormat;
  deckKey: string | null;
}

const prefsKey = (userId: string) => `drasil.quickPlay.${userId}`;

export function readQuickPlayPrefs(userId: string): QuickPlayPrefs {
  try {
    const raw = globalThis.localStorage.getItem(prefsKey(userId));
    const parsed = raw ? (JSON.parse(raw) as Partial<QuickPlayPrefs>) : {};
    return {
      // Older values (`standard` / `starter`) stay valid; anything unknown falls back.
      format: isQuickPlayFormat(parsed.format) ? parsed.format : 'standard',
      deckKey: typeof parsed.deckKey === 'string' ? parsed.deckKey : null,
    };
  } catch {
    return { format: 'standard', deckKey: null };
  }
}

export function writeQuickPlayPrefs(userId: string, prefs: QuickPlayPrefs): void {
  try {
    globalThis.localStorage.setItem(prefsKey(userId), JSON.stringify(prefs));
  } catch {
    // Storage unavailable (private mode, blocked): the choice is simply not remembered.
  }
}
