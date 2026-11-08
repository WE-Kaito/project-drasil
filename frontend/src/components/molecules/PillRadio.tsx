import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { GLASS_ROW_SURFACE } from '../atoms/GlassRow';

export type PillRadioProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Visible pill text; also the accessible name. */
  label: ReactNode;
};

/**
 * Pill-shaped radio button in the home menu rows' clear-glass look (`GLASS_ROW_SURFACE`, no
 * backdrop blur: it sits on a pane). The native radio is visually hidden (keyboard and form
 * behaviour stay: arrow keys within the `name` group); the pill is its label. Hover and keyboard
 * focus glow like a home row; the checked pill keeps that glow with the brighter
 * `--glass-gradient-hover` surface and ghost-white text, unchecked text is dimmed. Disabled: 60 %
 * opacity, no hover glow. Native input props spread onto the `<input>`; `className` styles the
 * wrapping `<label>`.
 */
export function PillRadio({ label, className, ...props }: PillRadioProps) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer select-none has-disabled:cursor-not-allowed has-disabled:opacity-60',
        className,
      )}
    >
      <input type="radio" className="peer sr-only" {...props} />
      <span
        data-testid="pill-radio"
        className={cn(
          GLASS_ROW_SURFACE,
          'flex h-10 w-full items-center justify-center rounded-full px-5 text-sm font-semibold tracking-wide whitespace-nowrap text-neutral-300',
          'peer-enabled:hover:border-[color:var(--glass-border-glow)] peer-enabled:hover:shadow-(--glass-row-glow) peer-enabled:hover:text-neutral-100',
          'peer-focus-visible:border-[color:var(--glass-border-glow)] peer-focus-visible:shadow-(--glass-row-glow)',
          'peer-checked:border-[color:var(--glass-border-glow)] peer-checked:bg-[image:var(--glass-gradient-hover)] peer-checked:text-[ghostwhite] peer-checked:shadow-(--glass-row-glow)',
        )}
      >
        {label}
      </span>
    </label>
  );
}
