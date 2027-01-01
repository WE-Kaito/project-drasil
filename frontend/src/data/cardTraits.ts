import { cardTraits, type Card } from '@drasil/shared';
import { useSyncExternalStore } from 'react';

/**
 * The traits the loaded card list declares (upstream `type`), for the effect highlighter (human
 * 2026-12-31, divergence #159): set once per card fetch (`useCards.ts`, the upstream cards only,
 * not the custom ones), read by the components that render effect texts. An external store: a
 * text rendered before the cards arrived re-renders once they do. Before that: undefined, the
 * highlighter then knows the fixed list only.
 */
let traits: ReadonlySet<string> | undefined;
const listeners = new Set<() => void>();

export function setCardTraits(cards: readonly Card[]) {
  traits = cardTraits(cards);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => traits;

export const useCardTraits = () => useSyncExternalStore(subscribe, snapshot, snapshot);
