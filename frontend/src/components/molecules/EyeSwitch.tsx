import { faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type EyeSwitchProps = Omit<ComponentProps<'button'>, 'onChange' | 'role' | 'children'> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Short visible label after the switch; also the accessible name. */
  label: string;
};

/**
 * A small show / hide switch (ADR-091): a pill track whose knob carries an eye (on: shown) or a
 * struck-out eye (off: hidden), then the short label. One `role="switch"` button, so the label
 * toggles too. No glass of its own (it sits on panels).
 */
export function EyeSwitch({
  checked,
  onCheckedChange,
  label,
  className,
  ...props
}: EyeSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'group inline-flex cursor-pointer items-center gap-1.5 rounded-full outline-none select-none focus-visible:ring-2 focus-visible:ring-sky-300/70',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="relative inline-flex h-[18px] w-[34px] shrink-0 items-center rounded-full border border-white/25 bg-white/10 shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)] transition-colors duration-200 group-data-[checked=true]:border-sky-200/60 group-data-[checked=true]:bg-[rgba(56,111,240,0.85)]"
      >
        <span className="absolute left-[1px] flex size-[14px] items-center justify-center rounded-full bg-[ghostwhite] text-[8px] text-neutral-700 shadow-[0_1px_2px_rgba(0,0,0,0.5)] transition-transform duration-200 group-data-[checked=true]:translate-x-[16px] group-data-[checked=true]:text-[rgba(56,111,240,1)]">
          <FontAwesomeIcon icon={checked ? faEye : faEyeSlash} />
        </span>
      </span>
      <span className="text-[13px] leading-none font-bold text-[lightgrey]">{label}</span>
    </button>
  );
}
