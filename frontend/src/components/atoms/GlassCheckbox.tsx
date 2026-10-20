import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type GlassCheckboxProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Visible label after the box; also the accessible name. */
  label: ReactNode;
  /** Classes of the label text (font, colour). */
  labelClassName?: string;
};

/**
 * Native checkbox (visually hidden, keeps keyboard and form behaviour) with a small glass box and
 * a check icon when checked. Native input props spread onto the `<input>`; `className` styles the
 * wrapping `<label>`.
 */
export function GlassCheckbox({ label, labelClassName, className, ...props }: GlassCheckboxProps) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-1.5 select-none', className)}>
      <input type="checkbox" className="peer sr-only" {...props} />
      <span
        aria-hidden
        className="flex size-[15px] shrink-0 items-center justify-center rounded-[3px] border border-[color:var(--glass-border)] bg-[image:var(--glass-gradient)] text-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] peer-checked:border-[rgba(56,111,240,1)] peer-checked:bg-[rgba(56,111,240,0.85)] peer-checked:text-[ghostwhite] peer-focus-visible:ring-2 peer-focus-visible:ring-sky-300"
      >
        <FontAwesomeIcon icon={faCheck} className="text-[10px]" />
      </span>
      <span className={cn('leading-none', labelClassName)}>{label}</span>
    </label>
  );
}
