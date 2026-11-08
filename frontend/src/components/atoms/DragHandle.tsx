import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type DragHandleProps = ComponentProps<'button'> & {
  /** The item it moves is being dragged: the handle shrinks to 70% (old app). */
  dragging?: boolean;
};

/**
 * The old sortable deck panel's handle: a small dark pill with ":::" for the top-right corner of a
 * `relative` parent (34×20, 8px corners, 2px from the top, 5px from the right). Dumb: the caller
 * spreads its drag listeners / attributes and passes the activator ref. `touch-none` so a touch
 * drag on the handle never scrolls the page; `data-sfx` keeps the UI click sound off it (the old
 * handle was a silent `div`).
 */
export function DragHandle({ dragging = false, className, children, ...props }: DragHandleProps) {
  return (
    <button
      type="button"
      data-sfx="none"
      data-dragging={dragging}
      className={cn(
        'absolute top-[2px] right-[5px] z-[2] flex h-[20px] w-[34px] cursor-grab touch-none items-center justify-center rounded-[8px] tracking-[2px] text-[lightgray] transition-all duration-300 ease-[ease] select-none',
        'bg-[linear-gradient(60deg,rgba(20,20,20,0.3),rgba(30,30,30,0.2))]',
        'hover:bg-[linear-gradient(60deg,rgba(30,30,30,0.5),rgba(60,60,60,0.6))] hover:opacity-80',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#57abff]',
        'data-[dragging=true]:scale-70 data-[dragging=true]:cursor-grabbing',
        className,
      )}
      {...props}
    >
      {children ?? ':::'}
    </button>
  );
}
