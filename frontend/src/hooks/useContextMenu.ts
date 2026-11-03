import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';

export interface MenuAt<T> {
  target: T;
  x: number;
  y: number;
  /** Opened by touch (long press): submenus drill down instead of flying out. */
  touch: boolean;
}

/** Long-press duration on touch (legacy `useLongPress`). */
export const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE_PX = 8;

/**
 * dnd-kit's pointer/touch sensors cancel a pending or active drag on Escape: after a long press
 * the still-pending touch sensor is dropped, so moving the finger afterwards cannot start a drag.
 */
function cancelActiveDrag() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
}

/**
 * React portals bubble synthetic events through the React tree: only DOM descendants of the
 * container count (the open menu itself is portalled elsewhere).
 */
const inside = (event: { currentTarget: EventTarget; target: EventTarget }) =>
  event.currentTarget instanceof Node &&
  event.target instanceof Node &&
  event.currentTarget.contains(event.target);

/**
 * Context menu trigger for a whole container (event delegation): right-click, or a 500 ms long
 * press on touch, on an element that `resolve` maps to a menu target. The click that ends a long
 * press is swallowed. Spread `handlers` on the container; render the menu from `menu`.
 * `suppressed` (e.g. while a drag runs) blocks both triggers; `cancelPress` drops a pending long
 * press (call it when a drag starts).
 */
export function useContextMenu<T>(
  resolve: (el: Element) => T | null,
  suppressed: () => boolean = () => false,
) {
  const [menu, setMenu] = useState<MenuAt<T> | null>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const swallowUntil = useRef(0);

  const clearPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };

  const handlers = {
    onContextMenu(event: MouseEvent) {
      if (!inside(event) || !(event.target instanceof Element)) return;
      if (suppressed()) {
        event.preventDefault();
        return;
      }
      const target = resolve(event.target);
      if (target === null) return;
      event.preventDefault();
      // Android also fires `contextmenu` on a long press the timer already handled.
      if (performance.now() < swallowUntil.current) return;
      const touch = 'pointerType' in event.nativeEvent && event.nativeEvent.pointerType === 'touch';
      setMenu({ target, x: event.clientX, y: event.clientY, touch });
    },
    onPointerDown(event: PointerEvent) {
      if (event.pointerType !== 'touch' || !inside(event) || !(event.target instanceof Element))
        return;
      const el = event.target;
      const { clientX: x, clientY: y } = event;
      clearPress();
      press.current = {
        x,
        y,
        timer: setTimeout(() => {
          press.current = null;
          if (suppressed()) return;
          const target = resolve(el);
          if (target === null) return;
          cancelActiveDrag();
          swallowUntil.current = performance.now() + 700;
          setMenu({ target, x, y, touch: true });
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove(event: PointerEvent) {
      const p = press.current;
      if (!p) return;
      if (Math.hypot(event.clientX - p.x, event.clientY - p.y) > MOVE_TOLERANCE_PX) clearPress();
    },
    onPointerUp: clearPress,
    onPointerCancel: clearPress,
    onClickCapture(event: MouseEvent) {
      if (inside(event) && performance.now() < swallowUntil.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };

  return { menu, close: () => setMenu(null), cancelPress: clearPress, handlers };
}
