import type { GameState, Highlight, Indicator } from '@drasil/shared';

/**
 * Indicators and highlights that arrived with a snapshot (join, reload, reconnect, resync) rather
 * than with a live relayed action. Their short finite animations (meteor run, aimed-ring pulse,
 * target glow) must not replay: they appear in their final, static state. Keyed by object
 * identity: the reducer shares structure, so a snapshot's objects stay the same until an action
 * replaces them, and every live `addIndicator` / `addHighlight` puts a new object into the state.
 * A plain module (no React state): only the indicator layer and `useEffectBeams` read it.
 */
const settled = new WeakSet<Indicator | Highlight>();

/** Marks every indicator and highlight of a snapshot's state as settled. */
export function settleSnapshot(state: GameState) {
  for (const i of state.indicators) settled.add(i);
  for (const h of state.highlights) settled.add(h);
}

/** True for an indicator / highlight that came with a snapshot (no animation). */
export function isSettled(effect: Indicator | Highlight): boolean {
  return settled.has(effect);
}
