import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { findLocalStack, useGameStore } from '../../../../state/gameStore';
import { hoverStore } from '../../../../state/hoverStore';
import { fitsPile } from '../cardFace';
import { isLinkableSource } from '../zones/StackView';
import { pilePeek } from '../pilePeek';
import { useGameRelay, useGameSession } from '../useGameRelay';
import { buildPreview, DragPreview, markGhosts, type DragPreviewData } from './dragPreview';
import { COMPACT_QUERY } from '../../../../state/compact';
import { dropId, dropToAction, insertIndex, type DragSource, type DropTarget } from './dropModel';

/** Mouse / pen only; touch goes through the delayed TouchSensor (a hold, not a swipe, drags). */
class MousePenSensor extends PointerSensor {
  static activators = [
    {
      eventName: 'onPointerDown' as const,
      handler: ({ nativeEvent: e }: ReactPointerEvent) =>
        e.pointerType !== 'touch' && e.isPrimary && e.button === 0,
    },
  ];
}

const HAND_DROP = dropId({ kind: 'pile', zone: 'hand', position: 'top' });

/**
 * Compact landscape (human 2026-10-26): the hand's drop target is the whole flat strip below the
 * own battle area — its rendered (projected) rect's span, from its bottom edge down to the screen
 * bottom — wherever the arch puts the cards and however many there are. Above that edge the hand
 * is never a target (the battle area / stacks underneath win, also over a raised hand card); the
 * columns beside the battle area keep their own zones. Measured once per drag (`handStrip`).
 */
let handStrip: { left: number; right: number; top: number } | null = null;

function inHandStrip(point: { x: number; y: number } | null): boolean {
  if (!point) return false;
  if (!handStrip) {
    const battle = document.querySelector('[data-cell="battle"]');
    if (!battle) return false;
    const r = battle.getBoundingClientRect();
    handStrip = { left: r.left, right: r.right, top: r.bottom };
  }
  return point.y >= handStrip.top && point.x >= handStrip.left && point.x <= handStrip.right;
}

/** The most specific droppable under the pointer (smallest rect): stack edge zones beat the stack, the stack beats the battle area. */
const smallestUnderPointer: CollisionDetection = (args) => {
  let hits = pointerWithin(args);
  if (window.matchMedia(COMPACT_QUERY).matches) {
    if (inHandStrip(args.pointerCoordinates)) {
      const hand = args.droppableContainers.find((c) => c.id === HAND_DROP);
      return hand ? [{ id: HAND_DROP, data: { droppableContainer: hand, value: 0 } }] : [];
    }
    hits = hits.filter((h) => h.id !== HAND_DROP);
  }
  const area = (id: string | number) => {
    const r = args.droppableRects.get(id);
    return r ? r.width * r.height : Infinity;
  };
  return [...hits].sort((a, b) => area(a.id) - area(b.id));
};

function pointerAt(
  event: Event | null,
  delta: { x: number; y: number },
): { x: number; y: number } | null {
  if (!event) return null;
  if ('clientX' in event && typeof event.clientX === 'number')
    return { x: event.clientX + delta.x, y: (event as MouseEvent).clientY + delta.y };
  const touch = (event as TouchEvent).touches?.[0] ?? (event as TouchEvent).changedTouches?.[0];
  return touch ? { x: touch.clientX + delta.x, y: touch.clientY + delta.y } : null;
}

const centerX = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};

/** Insert index from the pointer among the battle-area stacks / hand cards in the DOM (compact hand: right → left). */
function pointerIndex(
  target: DropTarget,
  source: DragSource,
  x: number | null,
): number | undefined {
  if (x === null) return undefined;
  if (target.kind === 'battle') {
    const els = [...document.querySelectorAll('[data-testid="battle-row"] > [data-stack-id]')];
    const ids = els.map((el) => el.getAttribute('data-stack-id'));
    // A lone card dragged off its own stack moves that stack (reducer reorder): exclude it. With
    // linked cards it is a whole-stack move instead (new stack inserted before the source leaves).
    let self = -1;
    if (source.kind === 'card' && source.stackId && !source.linked) {
      const stack = useGameStore.getState().battleArea.find((s) => s.id === source.stackId);
      if (stack && stack.cards.length === 1 && stack.linked.length === 0)
        self = ids.indexOf(source.stackId);
    }
    return insertIndex(els.map(centerX), x, self);
  }
  if (target.kind === 'pile' && target.zone === 'hand') {
    const els = [...document.querySelectorAll('[data-testid="hand"] > [data-uid]')];
    const self =
      source.kind === 'card' && source.zone === 'hand'
        ? els.findIndex((el) => el.getAttribute('data-uid') === source.uid)
        : -1;
    // Compact: the hand runs right → left on screen (human 2026-11-05): count the cards right of
    // the pointer (negated x), so the index stays a hand-array index. Desktop: left → right.
    if (window.matchMedia(COMPACT_QUERY).matches)
      return insertIndex(
        els.map((el) => -centerX(el)),
        -x,
        self,
      );
    return insertIndex(els.map(centerX), x, self);
  }
  return undefined;
}

/** Grabbing cursor on the whole page while a drag runs (`html[data-dragging]` in cursors.css). */
function setPageDragging(dragging: boolean) {
  if (dragging) document.documentElement.dataset.dragging = 'true';
  else delete document.documentElement.dataset.dragging;
}

/**
 * Finger travel that turns a touch on a card into a drag (human 2026-10-25: was a 150 ms hold,
 * which made every long press start a drag first). Mouse / pen keep 6 px.
 */
export const TOUCH_DRAG_DISTANCE = 12;

/** How long a card drag must stay over its own stack to pick up the slice. */
export const STACK_PICKUP_MS = 800;

/**
 * The slice a held stack-card drag picks up (reducer `sliceIndex`): the dragged card and every card
 * under it; from the top card that is the whole stack, and only then the linked cards go along
 * (reducer). Null when nothing would come along (the bottom card, also a lone card, non-stack
 * zones) and ALWAYS for a linked card: it never picks up a stack, a linked drag moves only that
 * card (human 2026-10-26). A lone card with linked cards needs no pick-up: its plain card drag
 * already takes them along (reducer `moveLoneWithLinked`, divergence #65).
 */
function pickupSource(source: DragSource): DragSource | null {
  if (source.kind !== 'card' || !source.stackId || source.linked) return null;
  const stack = findLocalStack(source.stackId);
  const index = stack ? stack.cards.findIndex((c) => c.uid === source.uid) : -1;
  if (!stack || index <= 0) return null;
  return { kind: 'stack', stackId: stack.id, sliceIndex: index, topUid: source.uid };
}

interface Hold {
  /**
   * The source stack element (progress ring) and the main stack's box at drag start: the "onto"
   * zone, one card wide, so the linked cards' peek is not part of it (ghosts keep the layout).
   */
  el: HTMLElement;
  rect: DOMRect;
  pickup: DragSource;
}

const inside = (r: DOMRect, p: { x: number; y: number } | null) =>
  !!p && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

const NO_SENSORS: ReturnType<typeof useSensors> = [];

/**
 * One DndContext for the whole board (ADR-038): mouse/pen after 6 px, touch after 12 px of travel
 * (`TOUCH_DRAG_DISTANCE`; a still finger is a long press for the menu). Cards are `touch-action: none`, so a touch on a card never pans: swipes scroll
 * the battle row / main only from outside the cards. Drag start pauses the background wave via
 * `hoverStore.dragging`. The drop is turned into an action by the pure `dropToAction`.
 *
 * Stack pick-up: every drag starts as a card drag. While the pointer stays over the source stack's
 * box for `STACK_PICKUP_MS` (one timeout, restarted on re-entry, cleared on leave / drop / cancel)
 * the payload becomes the slice `cards[0..index]`: the overlay and the ghosts switch once, then it
 * stays a stack drag. `data-picking` on the stack shows the progress ring (`game.css`).
 */
export function BoardDnd({ children }: { children: ReactNode }) {
  const { sendAction } = useGameRelay();
  const sensors = useSensors(
    useSensor(MousePenSensor, { activationConstraint: { distance: 6 } }),
    // Touch: a 12 px move starts the drag (no hold delay: a finger held still is a long press
    // for the context menu, `useContextMenu`, whose 8 px tolerance gives up first).
    useSensor(TouchSensor, { activationConstraint: { distance: TOUCH_DRAG_DISTANCE } }),
  );

  // Spectators are read-only: no sensors, no drags.
  const spectator = useGameSession((s) => s.spectator);
  const [preview, setPreview] = useState<DragPreviewData | null>(null);
  const clearGhosts = useRef<(() => void) | null>(null);
  /** What the drop moves: the dragged card, or the picked-up slice. */
  const payload = useRef<DragSource | null>(null);
  const hold = useRef<Hold | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopHoldTimer = () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    hold.current?.el.removeAttribute('data-picking');
  };

  const pickUp = () => {
    holdTimer.current = null;
    const h = hold.current;
    if (!h) return;
    h.el.removeAttribute('data-picking');
    hold.current = null;
    payload.current = h.pickup;
    clearGhosts.current?.();
    clearGhosts.current = markGhosts(h.pickup);
    setPreview(buildPreview(h.pickup));
  };

  /** Starts the pick-up timer while the pointer is over the source stack, stops it outside. */
  const trackHold = (point: { x: number; y: number } | null) => {
    const h = hold.current;
    if (!h) return;
    const over = inside(h.rect, point);
    if (over && holdTimer.current === null) {
      h.el.setAttribute('data-picking', 'true');
      holdTimer.current = setTimeout(pickUp, STACK_PICKUP_MS);
    } else if (!over && holdTimer.current !== null) {
      stopHoldTimer();
    }
  };

  // Leaving the board mid-drag (also the rotate screen swapping it out) must not leave the page
  // stuck on the grabbing cursor, a timer, a paused wave or a hovered card.
  useEffect(
    () => () => {
      setPageDragging(false);
      hoverStore.setDragging(false);
      hoverStore.setHovered(null);
      if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    },
    [],
  );

  const endDrag = () => {
    handStrip = null;
    stopHoldTimer();
    hold.current = null;
    payload.current = null;
    hoverStore.setDragging(false);
    setPageDragging(false);
    clearGhosts.current?.();
    clearGhosts.current = null;
    setPreview(null);
  };

  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    handStrip = null;
    hoverStore.setDragging(true);
    setPageDragging(true);
    hoverStore.setHovered(null);
    const source = active.data.current as DragSource | undefined;
    if (!source) return;
    payload.current = source;
    setPreview(buildPreview(source));
    clearGhosts.current = markGhosts(source);
    const pickup = pickupSource(source);
    const el =
      pickup?.kind === 'stack'
        ? document.querySelector<HTMLElement>(`[data-stack-id="${CSS.escape(pickup.stackId)}"]`)
        : null;
    if (!pickup || !el) return;
    const main = el.querySelector(':scope > [data-testid="drop-onto"]') ?? el;
    hold.current = { el, rect: main.getBoundingClientRect(), pickup };
    trackHold(pointerAt(activatorEvent, { x: 0, y: 0 }));
  };

  const onDragMove = ({ activatorEvent, delta }: DragMoveEvent) => {
    trackHold(pointerAt(activatorEvent, delta));
  };

  const onDragEnd = ({ over, activatorEvent, delta }: DragEndEvent) => {
    const source = payload.current;
    endDrag();
    const target = over?.data.current as DropTarget | undefined;
    if (!source || !target) return;
    // The looked-at top card dropped back onto its own pile (human 2026-11-12): the same as
    // "Stop looking" — the look ends, the card stays on top, no action. Its bottom zone still
    // moves it to the bottom as usual.
    if (
      source.kind === 'card' &&
      target.kind === 'pile' &&
      target.position === 'top' &&
      (target.zone === 'deck' || target.zone === 'eggDeck') &&
      source.zone === target.zone &&
      pilePeek.isPeeked(source.uid)
    ) {
      pilePeek.stop(target.zone);
      return;
    }
    const at = pointerAt(activatorEvent, delta);
    const result = dropToAction(source, target, {
      seat: useGameStore.getState().seat,
      index: pointerIndex(target, source, at?.x ?? null),
      linkable: isLinkableSource(source),
      fits: (zone) => source.kind !== 'card' || fitsPile([source.uid], zone),
    });
    if (!result) return;
    if (result.kind === 'action') {
      sendAction(result.action);
    } else {
      console.debug('[board] drop not accepted', result.reason);
    }
  };

  return (
    <DndContext
      sensors={spectator ? NO_SENSORS : sensors}
      collisionDetection={smallestUnderPointer}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragCancel={endDrag}
      onDragEnd={onDragEnd}
    >
      {children}
      <DragOverlay dropAnimation={null}>{preview && <DragPreview preview={preview} />}</DragOverlay>
    </DndContext>
  );
}
