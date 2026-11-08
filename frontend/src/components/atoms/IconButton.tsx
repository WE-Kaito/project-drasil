import type { ComponentProps, MouseEvent } from 'react';
import { cn } from '@/lib/utils';

export type IconButtonProps = ComponentProps<'button'> & {
  /**
   * Looks disabled and ignores clicks but stays focusable, so its `title` (e.g. why it is
   * unavailable) still shows on hover and is announced. Rendered as `aria-disabled`.
   */
  unavailable?: boolean;
};

/**
 * A small borderless icon button for rows on a glass pane (no surface of its own: one glass
 * layer). 32 px, 40 px below `sm`. Needs an `aria-label`. Dumb: native props spread.
 */
export function IconButton({ className, unavailable, onClick, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-disabled={unavailable || undefined}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        if (unavailable) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(
        'grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-sm text-sky-100/90 outline-none max-sm:size-10',
        'hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-sky-300',
        'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
        'aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent',
        className,
      )}
      {...props}
    />
  );
}
