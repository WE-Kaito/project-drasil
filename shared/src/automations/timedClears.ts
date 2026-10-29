/**
 * Timed clears of transient game state (legacy timeouts): an indicator disappears 3.5 s after it
 * was added, an effect highlight after 2.6 s (`cardIdWithEffect`), a target highlight after 3.5 s
 * (`cardIdWithTarget`; "Target Card" is back in the card-list dialogs only, human 2026-10-29). The relay (local today, `GameRoom` later) owns the clock: after each
 * applied action it asks `timedClearFor` and schedules the returned clear under `key`, replacing
 * any pending timer with the same key. So re-triggering a highlight cancels its old clear and
 * starts a fresh full-length one. When the timer fires it commits the clear only if
 * `timedClearApplies` (the target is still there). The clear is targeted (card + kind, indicator
 * id), so a clear scheduled for one highlight never removes another one.
 */
import type { Action } from '../types/actions';
import type { GameState } from '../types/state';

export const INDICATOR_CLEAR_MS = 3500;
export const EFFECT_HIGHLIGHT_CLEAR_MS = 2600;
/** Legacy `cardIdWithTarget`: "Target Card" (card-list dialogs only since 2026-10-29). */
export const TARGET_HIGHLIGHT_CLEAR_MS = 3500;

export interface TimedClear {
  /** Timer key: one pending clear per key; a new one replaces (cancels) the old. */
  key: string;
  delayMs: number;
  action: Action;
}

/** The clear that `action` (just applied) schedules, or null. */
export function timedClearFor(action: Action): TimedClear | null {
  switch (action.type) {
    case 'addIndicator':
      return {
        key: `indicator:${action.id}`,
        delayMs: INDICATOR_CLEAR_MS,
        action: { type: 'clearIndicator', seat: action.seat, id: action.id },
      };
    case 'addHighlight':
      return {
        key: `highlight:${action.kind}:${action.cardId}`,
        delayMs: action.kind === 'effect' ? EFFECT_HIGHLIGHT_CLEAR_MS : TARGET_HIGHLIGHT_CLEAR_MS,
        action: {
          type: 'clearHighlight',
          seat: action.seat,
          cardId: action.cardId,
          kind: action.kind,
        },
      };
    default:
      return null;
  }
}

/** True when the timed `clear` still has something to remove in `state`. */
export function timedClearApplies(state: GameState, clear: Action): boolean {
  switch (clear.type) {
    case 'clearIndicator':
      return state.indicators.some((i) => i.id === clear.id);
    case 'clearHighlight':
      return state.highlights.some(
        (h) => h.cardId === clear.cardId && (clear.kind === undefined || h.kind === clear.kind),
      );
    default:
      return true;
  }
}
