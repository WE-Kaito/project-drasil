import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type GlassSwitchProps = Omit<ComponentProps<'button'>, 'onChange' | 'role'> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

/**
 * A plain on / off switch (human 2026-11-09): small pill track, round knob, emerald when on. No
 * glass of its own (it sits on panels). Name it via `aria-label` or a wrapping `<label>`.
 */
export function GlassSwitch({ checked, onCheckedChange, className, ...props }: GlassSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-white/25 bg-white/10 shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)] transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 disabled:opacity-50 data-[checked=true]:border-emerald-200/60 data-[checked=true]:bg-emerald-400/70',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          'absolute left-[3px] size-[18px] rounded-full bg-[ghostwhite] shadow-[0_1px_3px_rgba(0,0,0,0.5)] transition-transform duration-200',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}
