import {
  indicatorTargets,
  isBattleTopCard,
  isZoneMarker,
  zoneMarkerId,
  type Indicator,
} from '@drasil/shared';
import { useEffect, useRef } from 'react';
import type { ClientAction } from '../../../../colyseus/relayTypes';
import { cardRegistry } from '../../../../state/cardRegistry';
import { useGameStore } from '../../../../state/gameStore';

export type TargetingKind = Indicator['kind'];

export interface Targeting {
  kind: TargetingKind;
  /** The own battle-area top card the arrow starts from. */
  sourceUid: string;
}

let current: Targeting | null = null;
const listeners = new Set<() => void>();

function set(next: Targeting | null) {
  if (current === next) return;
  current = next;
  for (const listener of listeners) listener();
}

/**
 * Attack / effect targeting mode (human 2026-10-27, ADR-048): board UI state outside React, like
 * `hoverStore`. Only the cancel chip subscribes (`useSyncExternalStore`); everything else — the
 * cursor (`html[data-targeting]`), the valid-target marks and the input capture — is done on the
 * DOM by `useTargeting`, so entering, hovering and leaving the mode commit no `Card`.
 */
export const targetingStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  getSnapshot: (): Targeting | null => current,
  start: (kind: TargetingKind, sourceUid: string) => set({ kind, sourceUid }),
  cancel: () => set(null),
};

/** The element a target id highlights / is clicked on: a zone's own element, a card's wrapper. */
export function targetElement(id: string): HTMLElement | null {
  const el = cardRegistry.get(id);
  if (!el) return null;
  return isZoneMarker(id) ? el : el.parentElement;
}

/**
 * Drives the targeting mode while `targetingStore` holds one. On start it sets
 * `html[data-targeting="attack|effect"]` (crosshair cursor, `cursors.css`), marks every valid
 * target element with `data-target-id` (cards: their wrapper; zones: the element registered under
 * the zone marker) and the source wrapper with `data-target-source`, and re-marks on every game
 * state / registry change (one rAF). While it runs it captures input on the document before React
 * sees it: pointer / touch / mouse down are stopped (no drag, no long-press menu), `contextmenu`
 * (right-click) and Escape cancel, a click on a valid target commits the indicator, any other
 * click cancels (the cancel chip, the source card, empty space). Clicks inside the board are
 * swallowed; clicks outside it cancel and pass through. An attack on the opponent's empty
 * security also sends `finishingBlow` (ADR-063); the "GAME" marker on that zone is pure CSS.
 */
export function useTargeting(send: (action: ClientAction) => void) {
  // The latest sender, so a re-render with a new function never restarts (cancels) the mode.
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    let stop: (() => void) | null = null;
    const sync = () => {
      stop?.();
      stop = null;
      const t = targetingStore.getSnapshot();
      if (t) stop = run(t, (action) => sendRef.current(action));
    };
    const off = targetingStore.subscribe(sync);
    sync();
    return () => {
      off();
      stop?.();
      targetingStore.cancel();
    };
  }, []);
}

function run(t: Targeting, send: (action: ClientAction) => void): () => void {
  const root = document.documentElement;
  root.dataset.targeting = t.kind;
  let marked: HTMLElement[] = [];
  let source: HTMLElement | null = null;
  let valid = new Set<string>();
  let frame = 0;

  const unmark = () => {
    for (const el of marked) {
      delete el.dataset.targetId;
      delete el.dataset.targetZone;
    }
    marked = [];
    if (source) delete source.dataset.targetSource;
    source = null;
  };

  const mark = () => {
    frame = 0;
    const s = useGameStore.getState();
    // The source left the battle area (or lost its top place): nothing to aim from any more.
    if (!isBattleTopCard(s.game, s.seat, t.sourceUid)) {
      targetingStore.cancel();
      return;
    }
    unmark();
    valid = new Set(indicatorTargets(s.game, s.seat, t.kind, t.sourceUid));
    for (const id of valid) {
      const el = targetElement(id);
      if (!el) continue;
      el.dataset.targetId = id;
      if (isZoneMarker(id)) el.dataset.targetZone = 'true';
      marked.push(el);
    }
    source = targetElement(t.sourceUid);
    if (source) source.dataset.targetSource = t.kind;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(mark);
  };
  mark();

  const block = (e: Event) => {
    e.stopPropagation();
  };
  const cancel = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    targetingStore.cancel();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') cancel(e);
  };
  const onClick = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target : null;
    const hit = el?.closest<HTMLElement>('[data-target-id]');
    const id = hit?.dataset.targetId;
    const inBoard = !!el?.closest('.game-board, [data-targeting-chip]');
    if (inBoard) {
      e.preventDefault();
      e.stopPropagation();
    }
    // The source itself cancels (touch: tap it again), even inside a zone that is a target.
    if (id && valid.has(id) && !el?.closest('[data-target-source]')) {
      const { seat, game } = useGameStore.getState();
      const opp = seat === 0 ? 1 : 0;
      targetingStore.cancel();
      send({ type: 'addIndicator', seat, fromCardId: t.sourceUid, toCardId: id, kind: t.kind });
      // An attack on the empty security is a finishing blow (human 2026-11-07, ADR-063) — only
      // while the game has no result; afterwards it is a plain attack.
      if (
        t.kind === 'attack' &&
        game.result === null &&
        id === zoneMarkerId(opp, 'security') &&
        game.players[opp].security.length === 0
      )
        send({ type: 'finishingBlow', seat });
      return;
    }
    targetingStore.cancel();
  };

  const opts = { capture: true } as const;
  for (const type of ['pointerdown', 'mousedown', 'touchstart'] as const)
    document.addEventListener(type, block, opts);
  document.addEventListener('contextmenu', cancel, opts);
  document.addEventListener('click', onClick, opts);
  window.addEventListener('keydown', onKey, opts);
  const offStore = useGameStore.subscribe((s, prev) => {
    if (s.game !== prev.game) schedule();
  });
  const offRegistry = cardRegistry.subscribe(schedule);

  return () => {
    cancelAnimationFrame(frame);
    unmark();
    delete root.dataset.targeting;
    for (const type of ['pointerdown', 'mousedown', 'touchstart'] as const)
      document.removeEventListener(type, block, opts);
    document.removeEventListener('contextmenu', cancel, opts);
    document.removeEventListener('click', onClick, opts);
    window.removeEventListener('keydown', onKey, opts);
    offStore();
    offRegistry();
  };
}
