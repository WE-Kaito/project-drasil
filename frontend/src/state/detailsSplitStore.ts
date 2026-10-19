/**
 * Height share (percent, 10..90, default 50) of the image box in the desktop card details split
 * column, persisted in `localStorage` under `drasil.cardDetailsSplit` (divergence #12). External
 * store read with `useSyncExternalStore`; the separator writes only on commit (pointer up, key),
 * never per pointer move.
 */
export const SPLIT_KEY = 'drasil.cardDetailsSplit';
export const SPLIT_MIN = 10;
export const SPLIT_MAX = 90;
export const SPLIT_DEFAULT = 50;

export const clampSplit = (value: number) =>
  Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(value)));

function read(): number {
  try {
    const raw = globalThis.localStorage?.getItem(SPLIT_KEY);
    if (raw == null) return SPLIT_DEFAULT;
    const value = Number(raw);
    return Number.isFinite(value) ? clampSplit(value) : SPLIT_DEFAULT;
  } catch {
    return SPLIT_DEFAULT;
  }
}

let split = read();
const listeners = new Set<() => void>();

export const detailsSplitStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  getSnapshot: (): number => split,
  set(value: number) {
    const next = clampSplit(value);
    if (next === split) return;
    split = next;
    try {
      globalThis.localStorage?.setItem(SPLIT_KEY, String(next));
    } catch {
      // storage unavailable (private mode, quota): keep the value for this session only
    }
    for (const listener of listeners) listener();
  },
};
