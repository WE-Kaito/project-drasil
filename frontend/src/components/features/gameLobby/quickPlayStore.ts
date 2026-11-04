import { deckReadiness } from '@drasil/shared';
import { create } from 'zustand';

/** Quick Play formats (human 2026-11-04). */
export type QuickPlayFormat = 'standard' | 'starter';

export const QUICK_PLAY_FORMATS: readonly { value: QuickPlayFormat; label: string }[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'starter', label: 'Starter Deck only' },
];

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
}

export type QuickPlayStatus = 'idle' | 'searching' | 'matched';

interface QuickPlayState {
  status: QuickPlayStatus;
  /** Format and deck of the running search (`null` while idle). */
  format: QuickPlayFormat | null;
  deck: QuickPlayDeck | null;
}

/**
 * Why `deck` may not start a `format` search, or `null` when it may (human 2026-11-04):
 * Standard needs a complete deck that keeps the ban / restriction list (`deckReadiness` =
 * `ready`); "Starter Deck only" needs one of the starter decks.
 */
export function searchBlocker(
  format: QuickPlayFormat,
  deck: Pick<QuickPlayDeck, 'kind' | 'main' | 'egg'> | undefined,
): string | null {
  if (format === 'starter') return deck?.kind === 'starter' ? null : 'Pick a starter deck';
  return deck && deckReadiness(deck.main, deck.egg) === 'ready'
    ? null
    : 'Pick a complete, ban-list-legal deck';
}

/**
 * Quick Play search state, outside React: the Play view and (later) the matchmaking adapter read
 * it with primitive selectors.
 */
export const useQuickPlayStore = create<QuickPlayState>()(() => ({
  status: 'idle',
  format: null,
  deck: null,
}));

/**
 * Enter the Quick Play queue with `deck` in `format`. Ignored while a search runs or when the deck
 * does not qualify.
 *
 * Seam for the matchmaking backend: this is the single place a search starts. The Colyseus queue
 * join belongs here as a call into `colyseus/adapter.ts` (components never import Colyseus); the
 * adapter then reports back through `useQuickPlayStore.setState` — `matched` once the server pairs
 * two players — and `cancelSearch` below leaves the queue the same way. Until then both functions
 * only flip local state.
 */
export function startSearch(deck: QuickPlayDeck, format: QuickPlayFormat): void {
  if (useQuickPlayStore.getState().status !== 'idle') return;
  if (searchBlocker(format, deck) !== null) return;
  useQuickPlayStore.setState({ status: 'searching', format, deck });
}

/** Leave the Quick Play queue (no-op unless searching). See `startSearch` for the seam. */
export function cancelSearch(): void {
  if (useQuickPlayStore.getState().status !== 'searching') return;
  useQuickPlayStore.setState({ status: 'idle', format: null, deck: null });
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
      format: parsed.format === 'starter' ? 'starter' : 'standard',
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
