/**
 * Height share (percent, 10..90, default 50) of the upper pane of a split column, persisted in
 * `localStorage`: the desktop card details (image box, `drasil.cardDetailsSplit`, divergence #12)
 * and the game page's log / chat column (log pane, `drasil.logChatSplit`, divergence #67), each
 * under its own key. External stores read with `useSyncExternalStore`; the separator writes only
 * on commit (pointer up, key), never per pointer move.
 */
export const SPLIT_KEY = 'drasil.cardDetailsSplit';
export const LOG_CHAT_SPLIT_KEY = 'drasil.logChatSplit';
export const SPLIT_MIN = 10;
export const SPLIT_MAX = 90;
export const SPLIT_DEFAULT = 50;

export const clampSplit = (value: number) =>
  Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(value)));

export interface SplitStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): number;
  set(value: number): void;
}

function read(key: string): number {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw == null) return SPLIT_DEFAULT;
    const value = Number(raw);
    return Number.isFinite(value) ? clampSplit(value) : SPLIT_DEFAULT;
  } catch {
    return SPLIT_DEFAULT;
  }
}

export function createSplitStore(key: string): SplitStore {
  let split = read(key);
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => split,
    set(value) {
      const next = clampSplit(value);
      if (next === split) return;
      split = next;
      try {
        globalThis.localStorage?.setItem(key, String(next));
      } catch {
        // storage unavailable (private mode, quota): keep the value for this session only
      }
      for (const listener of listeners) listener();
    },
  };
}

export const detailsSplitStore = createSplitStore(SPLIT_KEY);
export const logChatSplitStore = createSplitStore(LOG_CHAT_SPLIT_KEY);
