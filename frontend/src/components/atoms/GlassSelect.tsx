import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type GlassSelectProps = ComponentProps<'select'>;

/**
 * Native `<select>` on the glass tokens (tint-only, for glass surfaces): `--glass-gradient` over a
 * dark base, `--glass-border`, 27px tall, centred 13px text (11px below 500px). Options get a dark
 * background; give an `<option>` its own `bg-*` class for grouped colours. Native props spread.
 */
export function GlassSelect({ className, ...props }: GlassSelectProps) {
  return (
    <select
      className={cn(
        'h-[27px] min-w-0 cursor-pointer appearance-none rounded-[4px] border border-[color:var(--glass-border)] bg-[#0b1220]/60 bg-[image:var(--glass-gradient)] px-1 text-center text-[13px] text-[ghostwhite]',
        'shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] outline-none focus-visible:ring-2 focus-visible:ring-sky-300 max-[499px]:text-[11px]',
        '[&_option]:bg-[#0b1220] [&_option]:text-[ghostwhite]',
        className,
      )}
      {...props}
    />
  );
}
