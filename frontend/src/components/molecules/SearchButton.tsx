import { faCirclePlay, faCircleStop } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type SearchButtonProps = Omit<ComponentProps<'button'>, 'children' | 'type'> & {
  /** `true`: stop icon, the spinner ring runs around it, the name becomes `stopLabel`. */
  searching: boolean;
  startLabel?: string;
  stopLabel?: string;
};

/**
 * Big icon-only start / stop button (Quick Play): just the circle icon, no pill around it; the
 * icon stands out of the glass neumorphically (light / dark drop-shadow pair). Hover
 * and keyboard focus make it glow like the home menu rows (`--glass-glow`, `--glass-border-glow`).
 * While `searching` a thin ring spins around the icon's edge; under `prefers-reduced-motion` the
 * ring stands still (a full dim circle with a bright arc). Dumb: native button props spread.
 */
export function SearchButton({
  searching,
  startLabel = 'Start search',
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
        'group relative grid size-[94px] cursor-pointer place-items-center rounded-full outline-none',
        'text-sky-100 transition-[color,filter] duration-200 ease-out motion-reduce:transition-none',
        'enabled:hover:text-[color:var(--glass-border-glow)] enabled:hover:drop-shadow-[0_0_14px_var(--glass-glow)]',
        'focus-visible:text-[color:var(--glass-border-glow)] focus-visible:drop-shadow-[0_0_14px_var(--glass-glow)] focus-visible:ring-1 focus-visible:ring-[color:var(--glass-border-glow)]',
        'disabled:cursor-not-allowed disabled:text-neutral-500',
        className,
      )}
      {...props}
    >
      <FontAwesomeIcon
        icon={searching ? faCircleStop : faCirclePlay}
        aria-hidden
        data-testid="search-icon"
        // Neumorphic: the icon steps out of the glass with a soft light (top left) and dark
        // (bottom right) shadow pair; flatter while disabled.
        className="h-[80px]! w-[80px]! [filter:drop-shadow(-2px_-2px_3px_rgba(255,255,255,0.22))_drop-shadow(3px_4px_6px_rgba(0,0,0,0.6))] group-disabled:[filter:drop-shadow(1px_2px_3px_rgba(0,0,0,0.45))]"
      />
      {searching && (
        <span
          aria-hidden
          data-testid="search-spinner"
          className="pointer-events-none absolute inset-0 animate-spin rounded-full border-[3px] border-white/10 border-t-[color:var(--glass-border-glow)] shadow-[0_0_12px_-2px_var(--glass-glow)] [animation-duration:1.1s] motion-reduce:animate-none"
        />
      )}
    </button>
  );
}
