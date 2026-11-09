import { faCirclePlay, faCircleStop } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { GLASS_ROW_SURFACE } from '../atoms/GlassRow';

export type SearchButtonProps = Omit<ComponentProps<'button'>, 'children' | 'type'> & {
  /** `true`: stop icon and text, the spinner runs, the name becomes `stopLabel`. */
  searching: boolean;
  startLabel?: string;
  stopLabel?: string;
};

/**
 * Quick Play start / stop pill (human 2026-11-08): the home menu rows' clear-glass look
 * (`GLASS_ROW_SURFACE`, no backdrop blur: it sits on a pane), 44 px high with a fixed width, so
 * it never changes size; icon + "Find Game" / "Cancel" centred (human 2026-11-09). Hover and keyboard focus glow like a
 * home row. While `searching` a spinner ring sits in the right round end (36 px = the 42 px
 * inner height minus a 3 px inset all round, centred in the right semicircle); the side padding
 * keeps the text clear of it. Under `prefers-reduced-motion` the ring stands still. Dumb: native
 * button props spread.
 */
export function SearchButton({
  searching,
  startLabel = 'Find Game',
  stopLabel = 'Cancel search',
  className,
  ...props
}: SearchButtonProps) {
  return (
    <button
      type="button"
      aria-label={searching ? stopLabel : startLabel}
      data-searching={searching}
      className={cn(
        GLASS_ROW_SURFACE,
        'flex h-11 w-[220px] max-w-full cursor-pointer items-center justify-center gap-2 rounded-full px-12 text-base font-semibold tracking-wide text-sky-100 outline-none',
        'enabled:hover:border-[color:var(--glass-border-glow)] enabled:hover:text-[ghostwhite] enabled:hover:shadow-(--glass-row-glow)',
        'focus-visible:border-[color:var(--glass-border-glow)] focus-visible:shadow-(--glass-row-glow)',
        'disabled:cursor-not-allowed disabled:text-neutral-500',
        className,
      )}
      {...props}
    >
      <FontAwesomeIcon
        icon={searching ? faCircleStop : faCirclePlay}
        aria-hidden
        data-testid="search-icon"
        className="text-lg"
      />
      <span aria-hidden>{searching ? 'Cancel' : 'Find Game'}</span>
      {searching && (
        <span
          aria-hidden
          data-testid="search-spinner"
          className="pointer-events-none absolute top-[3px] right-[3px] size-9 animate-spin rounded-full border-[3px] border-white/10 border-t-[color:var(--glass-border-glow)] shadow-[0_0_10px_-2px_var(--glass-glow)] [animation-duration:1.1s] motion-reduce:animate-none"
        />
      )}
    </button>
  );
}
