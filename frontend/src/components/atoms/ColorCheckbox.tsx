import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type ColorCheckboxProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Classes of the coloured box (its fill, e.g. `bg-[#AB2530]`). */
  swatchClassName: string;
  /** Accessible name (the box has no visible text). */
  label: string;
};

/**
 * A small coloured checkbox: native input (visually hidden, keeps keyboard and form behaviour)
 * over a 16 px swatch; checked it gets a light ring and a check mark, unchecked it is dimmed.
 * Native input props spread onto the `<input>`; `className` styles the wrapping `<label>`.
 */
export function ColorCheckbox({ swatchClassName, label, className, ...props }: ColorCheckboxProps) {
  return (
    <label title={label} className={cn('inline-flex cursor-pointer select-none', className)}>
      <input type="checkbox" aria-label={label} className="peer sr-only" {...props} />
      <span
        aria-hidden
        className={cn(
          'grid size-4 place-items-center rounded-[3px] border border-white/35 text-transparent opacity-55 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition-[opacity,box-shadow] duration-150',
          'peer-checked:text-[ghostwhite] peer-checked:opacity-100 peer-checked:shadow-[0_0_0_1.5px_rgba(240,248,255,0.9),0_0_6px_rgba(142,203,255,0.7)] peer-focus-visible:ring-2 peer-focus-visible:ring-sky-300 hover:opacity-85',
          swatchClassName,
        )}
      >
        <FontAwesomeIcon icon={faCheck} className="text-[9px] drop-shadow-[0_0_1px_black]" />
      </span>
    </label>
  );
}
