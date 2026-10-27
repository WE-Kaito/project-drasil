import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type PullTabProps = ComponentProps<'button'> & {
  /** Screen edge the tab's panel lives at; the tab hangs on the panel's inner edge. */
  edge: 'left' | 'right';
  /**
   * The panel is open and the tab touches its frame: a `::before` strip of the tab's surface
   * (tint and gradient only, no blur, so no second glass layer) covers the frame's border along
   * the tab, and tab and frame read as one piece.
   */
  attached?: boolean;
};

/**
 * Pull tab ("Zuglasche") of a side panel: a small grip of the `GlassWindow` frame material
 * (`--glass-gradient-window`, border, token blur; blur 0 + tint on mobile). Rounded on the free
 * side, open (no border) on the panel side. Dumb: native button props spread (`aria-expanded`,
 * `aria-controls`, `onClick`); the owner positions it.
 */
export function PullTab({ edge, attached = false, className, children, ...props }: PullTabProps) {
  return (
    <button
      type="button"
      data-attached={attached}
      className={cn(
        'flex h-12 w-7 cursor-pointer items-center justify-center border border-[color:var(--glass-border)] text-sm text-sky-100',
        'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient-window)] backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)]',
        'shadow-[0_6px_18px_-8px_rgba(0,0,0,0.6)] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300',
        // the bridge over the frame's border (only while attached)
        'before:absolute before:inset-y-0 before:hidden before:w-[2px] before:bg-[color:var(--glass-tint)] before:bg-[image:var(--glass-gradient-window)] data-[attached=true]:before:block',
        edge === 'left'
          ? 'rounded-r-lg border-l-0 before:-left-[2px]'
          : 'rounded-l-lg border-r-0 before:-right-[2px]',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
