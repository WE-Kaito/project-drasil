import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type GlassTextareaProps = ComponentProps<'textarea'>;

/**
 * Native `<textarea>` on the glass tokens (tint-only, for use on a glass surface): dark base under
 * `--glass-gradient`, `--glass-border`, 6px radius, no resize handle. Native props spread.
 */
export function GlassTextarea({ className, ...props }: GlassTextareaProps) {
  return (
    <textarea
      className={cn(
        'w-full resize-none rounded-[6px] border border-[color:var(--glass-border)] bg-[#0b1220]/60 bg-[image:var(--glass-gradient)] p-2 font-cousine text-[13px] text-[ghostwhite] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] outline-none placeholder:text-neutral-500 focus-visible:ring-2 focus-visible:ring-sky-300',
        className,
      )}
      {...props}
    />
  );
}
