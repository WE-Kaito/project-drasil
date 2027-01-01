import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * The red close button of a `GlassWindow`'s title bar (Vista's close spot), in the build of the
 * title bar's other buttons (`SortButton`: 24 px high, 4 px corners, light top edge), a little
 * wider. Named "Close" unless `aria-label` says otherwise.
 */
export function WindowCloseButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label="Close"
      data-testid="window-close"
      className={cn(
        'inline-flex h-6 w-9 cursor-pointer items-center justify-center rounded-[4px] border border-red-200/60 text-[13px] leading-none text-white select-none',
        'bg-[linear-gradient(to_bottom,rgb(248_113_113/0.9),rgb(185_28_28/0.92))] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-[filter] hover:brightness-125',
        'focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:outline-none',
        className,
      )}
      {...props}
    >
      <FontAwesomeIcon aria-hidden icon={faXmark} />
    </button>
  );
}
