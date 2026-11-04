import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type GlassRadioProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Visible label after the circle; also the accessible name. */
  label: ReactNode;
  /** Classes of the label text (font, colour). */
  labelClassName?: string;
};

/**
 * Native radio button (visually hidden, keeps keyboard and form behaviour: arrow keys within the
 * `name` group) with a small glass circle and a filled dot when checked; the `GlassCheckbox` look.
 * Native input props spread onto the `<input>`; `className` styles the wrapping `<label>`.
 */
export function GlassRadio({ label, labelClassName, className, ...props }: GlassRadioProps) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer items-center gap-2 select-none has-disabled:cursor-not-allowed has-disabled:opacity-60',
        className,
      )}
    >
      <input type="radio" className="peer sr-only" {...props} />
      <span
        aria-hidden
        className="flex size-[17px] shrink-0 items-center justify-center rounded-full border border-[color:var(--glass-border)] bg-[image:var(--glass-gradient)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] peer-checked:border-[rgba(56,111,240,1)] peer-checked:[&>span]:scale-100 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-300"
      >
        <span className="size-[9px] scale-0 rounded-full bg-[ghostwhite] shadow-[0_0_6px_var(--glass-glow)] transition-transform duration-150 motion-reduce:transition-none" />
      </span>
      <span className={cn('leading-none', labelClassName)}>{label}</span>
    </label>
  );
}
