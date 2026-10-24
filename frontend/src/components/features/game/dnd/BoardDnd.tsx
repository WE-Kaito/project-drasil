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
import { boardUi, useBoardUi } from '../boardUiStore';
import { isLinkableSource } from '../zones/StackView';
import { useGameRelay } from '../useGameRelay';
import { buildPreview, DragPreview, markGhosts, type DragPreviewData } from './dragPreview';
import { dropToAction, insertIndex, type DragSource, type DropTarget } from './dropModel';

/** Mouse / pen only; touch goes through the delayed TouchSensor so swipes still scroll. */
class MousePenSensor extends PointerSensor {
  static activators = [
    {
      eventName: 'onPointerDown' as const,
      handler: ({ nativeEvent: e }: ReactPointerEvent) =>
        e.pointerType !== 'touch' && e.isPrimary && e.button === 0,
    },
  ];
}

/** The most specific droppable under the pointer (smallest rect): stack edge zones beat the stack, the stack beats the battle area. */
const smallestUnderPointer: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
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

/** Insert index from the pointer among the battle-area stacks / hand cards in the DOM. */
function pointerIndex(
  target: DropTarget,
  source: DragSource,
  x: number | null,
): number | undefined {
  if (x === null) return undefined;
  if (target.kind === 'battle') {
    const els = [...document.querySelectorAll('[data-testid="battle-row"] > [data-stack-id]')];
    const ids = els.map((el) => el.getAttribute('data-stack-id'));
    // A lone card dragged off its own stack moves that stack (reducer reorder): exclude it.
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
    return insertIndex(els.map(centerX), x, self);
  }
  return undefined;
}

/** Grabbing cursor on the whole page while a drag runs (`html[data-dragging]` in cursors.css). */
function setPageDragging(dragging: boolean) {
  if (dragging) document.documentElement.dataset.dragging = 'true';
  else delete document.documentElement.dataset.dragging;
}

/** How long a card drag must stay over its own stack to pick up the slice. */
export const STACK_PICKUP_MS = 1000;

/**
 * The slice a held stack-card drag picks up (reducer `sliceIndex`): the dragged card and every card
 * under it. Null when nothing lies under it (bottom card, lone card, linked card, non-stack zones).
 */
function pickupSource(source: DragSource): DragSource | null {
  if (source.kind !== 'card' || !source.stackId || source.linked) return null;
  const stack = findLocalStack(source.stackId);
  const index = stack ? stack.cards.findIndex((c) => c.uid === source.uid) : -1;
  if (!stack || index < 1) return null;
  return { kind: 'stack', stackId: stack.id, sliceIndex: index, topUid: source.uid };
}

interface Hold {
  /** The source stack element and its box at drag start (ghosts keep the layout unchanged). */
  el: HTMLElement;
  rect: DOMRect;
  pickup: DragSource;
}

const inside = (r: DOMRect, p: { x: number; y: number } | null) =>
  !!p && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

/**
 * One DndContext for the whole board (ADR-038): mouse/pen after 6 px, touch after a 150 ms hold
 * (swipes keep scrolling the hand / battle row). Drag start pauses the background wave via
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
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );

  const [preview, setPreview] = useState<DragPreviewData | null>(null);
  const clearGhosts = useRef<(() => void) | null>(null);
  /** What the drop moves: the dragged card, or the picked-up slice. */
  const payload = useRef<DragSource | null>(null);
  const hold = useRef<Hold | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The compact peek sheet was expanded by this drag (collapses again on drop / cancel). */
  const sheetByDrag = useRef(false);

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

  // Leaving the board mid-drag must not leave the page stuck on the grabbing cursor or a timer.
  useEffect(
    () => () => {
      setPageDragging(false);
      if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    },
    [],
  );

  const endDrag = () => {
    if (sheetByDrag.current) boardUi.set({ sheetOpen: false });
    sheetByDrag.current = false;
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
    hoverStore.setDragging(true);
    setPageDragging(true);
    hoverStore.setHovered(null);
    const source = active.data.current as DragSource | undefined;
    if (!source) return;
    payload.current = source;
    // Compact landscape: a drag out of the peeking bottom row expands the sheet while it runs.
    if (
      source.kind === 'card' &&
      (source.zone === 'hand' || source.zone === 'security') &&
      !useBoardUi.getState().sheetOpen
    ) {
      boardUi.set({ sheetOpen: true });
      sheetByDrag.current = true;
    }
    setPreview(buildPreview(source));
    clearGhosts.current = markGhosts(source);
    const pickup = pickupSource(source);
    const el =
      pickup?.kind === 'stack'
        ? document.querySelector<HTMLElement>(`[data-stack-id="${CSS.escape(pickup.stackId)}"]`)
        : null;
    if (!pickup || !el) return;
    hold.current = { el, rect: el.getBoundingClientRect(), pickup };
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
    const at = pointerAt(activatorEvent, delta);
    const result = dropToAction(source, target, {
      seat: useGameStore.getState().seat,
      index: pointerIndex(target, source, at?.x ?? null),
      linkable: isLinkableSource(source),
    });
    if (!result) return;
    if (result.kind === 'action') {
      // TODO(sounds): playPlaceCardSfx / playTrashCardSfx / playDrawCardSfx by target
      sendAction(result.action);
    } else {
      console.debug('[board] drop not accepted', result.reason);
    }
  };

  return (
    <DndContext
      sensors={sensors}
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
