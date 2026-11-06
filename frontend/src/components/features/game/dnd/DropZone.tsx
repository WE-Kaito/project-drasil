import { useDroppable } from '@dnd-kit/core';
import type { ComponentProps } from 'react';
import { dropId, type DragSource, type DropTarget } from './dropModel';

export type DropZoneProps = ComponentProps<'div'> & {
  target: DropTarget;
  /** `false` while the dragged item cannot land here (the zone then shows the "no" hint). */
  accepts?: (source: DragSource) => boolean;
  /**
   * `false` while the dragged item may not land here at all (pile type guard, divergence #95):
   * the zone shows no hint, not even the "no" hint, and the drop is ignored (`dropToAction`).
   */
  allows?: (source: DragSource) => boolean;
};

/**
 * One dnd-kit droppable. Re-renders only itself when the pointer enters / leaves; its children
 * come from the parent and keep their identity, so they do not re-render. While a drag is active
 * it exposes `data-drop="idle|over|invalid"` for the Tailwind hint styles.
 */
export function DropZone({ target, accepts, allows, children, ...props }: DropZoneProps) {
  const { setNodeRef, isOver, active } = useDroppable({ id: dropId(target), data: target });
  const source = active?.data.current as DragSource | undefined;
  const state = !source
    ? undefined
    : allows && !allows(source)
      ? 'idle'
      : isOver
        ? accepts && !accepts(source)
          ? 'invalid'
          : 'over'
        : 'idle';
  return (
    <div ref={setNodeRef} data-drop={state} {...props}>
      {children}
    </div>
  );
}
