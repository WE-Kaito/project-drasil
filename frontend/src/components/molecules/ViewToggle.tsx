import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type ViewToggleProps = Omit<ComponentProps<'button'>, 'onChange' | 'role'> & {
  /** `true` = the second ("on") view. */
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  offLabel: string;
  onLabel: string;
  offIcon: IconDefinition;
  onIcon: IconDefinition;
  /** Hide the text labels below `sm` (icons and accessible name stay). */
  compact?: boolean;
  /** `false` drops the track's backdrop blur; for toggles sitting on a glass pane. Default `true`. */
  blur?: boolean;
  /** Knob colours (background + icon) for off / on; default sky / emerald. */
  knobClassName?: { off: string; on: string };
};

/**
 * Two-state switch between two views: label · glass track with a sliding knob · label. Visual of
 * Lightswind's cool-theme-toggle (track, springy knob, icons that rotate/scale through each other)
 * rebuilt with CSS transitions; the CLI component itself is hard-wired to the `dark` class and
 * localStorage. The accessible name is the "on" label; `aria-checked` says whether it is shown.
 */
export function ViewToggle({
  checked,
  onCheckedChange,
  offLabel,
  onLabel,
  offIcon,
  onIcon,
  compact = false,
  blur = true,
  knobClassName = { off: 'bg-sky-200 text-sky-950', on: 'bg-emerald-300 text-emerald-950' },
  className,
  ...props
}: ViewToggleProps) {
  const icon = 'absolute transition-[rotate,scale,opacity] duration-400 ease-out';
  const label = compact ? 'transition-colors max-sm:hidden' : 'transition-colors';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={onLabel}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'group inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-full px-2 text-sm select-none',
        'focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:outline-none',
        className,
      )}
      {...props}
    >
      <span aria-hidden className={cn(label, checked ? 'text-neutral-400' : 'text-neutral-50')}>
        {offLabel}
      </span>
      <span
        aria-hidden
        className={cn(
          'relative flex h-8 w-16 items-center rounded-full border p-1',
          'border-[color:var(--glass-border)] bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]',
          'saturate-[var(--glass-saturate)]',
          blur ? 'backdrop-blur-[var(--glass-blur)]' : 'backdrop-blur-none',
          'shadow-[inset_0_1px_4px_rgba(0,0,0,0.35)] transition-colors group-hover:bg-[image:var(--glass-gradient-hover)]',
        )}
      >
        <span
          className={cn(
            'relative flex size-6 items-center justify-center rounded-full shadow-md',
            'transition-[translate,background-color] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
            checked ? ['translate-x-8', knobClassName.on] : knobClassName.off,
          )}
        >
          <FontAwesomeIcon
            icon={offIcon}
            className={cn(
              icon,
              'size-3',
              checked ? 'scale-0 rotate-180 opacity-0' : 'scale-100 rotate-0 opacity-100',
            )}
          />
          <FontAwesomeIcon
            icon={onIcon}
            className={cn(
              icon,
              'size-3',
              checked ? 'scale-100 rotate-0 opacity-100' : 'scale-0 -rotate-180 opacity-0',
            )}
          />
        </span>
      </span>
      <span aria-hidden className={cn(label, checked ? 'text-neutral-50' : 'text-neutral-400')}>
        {onLabel}
      </span>
    </button>
  );
}
