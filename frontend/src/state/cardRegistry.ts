/**
 * Card uid → DOM element, outside React state. `GameCard` fills it from its ref callback; the
 * `IndicatorLayer` reads positions from it and subscribes to hear when elements come and go (a card
 * moved to another zone re-registers under the same uid) or change place. Never a store hook,
 * never React state.
 */
const elements = new Map<string, HTMLElement>();
const listeners = new Set<() => void>();
let notifyQueued = false;

/** Listeners run once per microtask, however many cards (un)registered in one commit. */
function notify() {
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => {
    notifyQueued = false;
    for (const listener of listeners) listener();
  });
}

export const cardRegistry = {
  /** Ref callback target: `el` registers, `null` unregisters (only if `el` is still the entry). */
  register(uid: string, el: HTMLElement | null, previous?: HTMLElement | null) {
    if (el) {
      if (elements.get(uid) === el) return;
      elements.set(uid, el);
    } else {
      if (previous && elements.get(uid) !== previous) return;
      if (!elements.delete(uid)) return;
    }
    notify();
  },
  get: (uid: string): HTMLElement | undefined => elements.get(uid),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  /** Registered cards changed place without re-registering (the compact hand's two states). */
  moved: notify,
  /** Test helper: number of registered cards. */
  size: () => elements.size,
};

/**
 * Ref callback factory for one uid (React 19 cleanup form): registers on attach, unregisters the
 * same element on detach, so a card that remounted elsewhere is never removed by its old instance.
 */
export function registerCardRef(uid: string) {
  return (el: HTMLElement | null) => {
    if (!el) return;
    cardRegistry.register(uid, el);
    return () => cardRegistry.register(uid, null, el);
  };
}
