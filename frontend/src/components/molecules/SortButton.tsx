import { faCaretDown, faCaretUp, faGenderless } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type SortDirection = 'asc' | 'desc' | null;

export type SortButtonProps = Omit<ComponentProps<'button'>, 'children' | 'aria-pressed'> & {
  label: string;
  /** Current direction; `null` = neutral. */
  direction: SortDirection;
};

const ICONS = { asc: faCaretUp, desc: faCaretDown } as const;
const SPOKEN = { asc: 'ascending', desc: 'descending' } as const;

/**
 * Small tint-only glass button for a sort key: label plus a state icon (neutral `faGenderless`,
 * descending `faCaretDown`, ascending `faCaretUp`). `aria-pressed` is true while it sorts, the
 * accessible name says the direction ("Sort by DP, descending"). The caller cycles the state.
 */
export function SortButton({ label, direction, className, ...props }: SortButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={direction !== null}
      aria-label={direction ? `Sort by ${label}, ${SPOKEN[direction]}` : `Sort by ${label}`}
      data-direction={direction ?? 'none'}
      className={cn(
        'inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] border border-[color:var(--glass-border)] px-1.5 text-[12px] leading-none font-medium text-[ghostwhite] select-none max-md:px-1',
        'bg-[image:var(--glass-gradient)] shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition-colors hover:bg-[image:var(--glass-gradient-hover)]',
        'focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:outline-none',
        'aria-pressed:border-sky-200/60 aria-pressed:bg-sky-300/20',
        className,
      )}
      {...props}
    >
      <span className="translate-y-3px">{label}</span>
      <FontAwesomeIcon
        aria-hidden
        icon={direction ? ICONS[direction] : faGenderless}
        className="w-2.5! text-[12px]"
      />
    </button>
  );
}
