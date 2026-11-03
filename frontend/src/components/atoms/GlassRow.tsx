import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Thin "clear glass" row (home menu): the more transparent `--glass-gradient-clear` over
 * `--glass-tint-clear` (transparent on desktop, a translucent blue on mobile where blur is 0),
 * `--glass-blur-strong`, a hairline top highlight and sharp `rounded-md` corners. No glare spans,
 * no framer-motion and no movement on hover: it glows instead (border brightens to
 * `--glass-border-glow`, outer + inner `--glass-glow` shadow). The glow also follows an ancestor
 * `.group` (a link wrapping the row) on hover and on `:focus-visible`. The transition is dropped
 * under `prefers-reduced-motion`.
 */
export function GlassRow({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'relative rounded-md border border-[color:var(--glass-border-clear)]',
        'bg-[color:var(--glass-tint-clear)] bg-[image:var(--glass-gradient-clear)]',
        'backdrop-blur-[var(--glass-blur-strong)] saturate-[var(--glass-saturate)]',
        'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16),0_6px_18px_-12px_rgba(0,0,0,0.6)]',
        'transition-[box-shadow,border-color] duration-200 ease-out motion-reduce:transition-none',
        'hover:border-[color:var(--glass-border-glow)] group-hover:border-[color:var(--glass-border-glow)] group-focus-visible:border-[color:var(--glass-border-glow)]',
        'hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.24),inset_0_0_14px_0_var(--glass-glow),0_0_18px_-2px_var(--glass-glow)]',
        'group-hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.24),inset_0_0_14px_0_var(--glass-glow),0_0_18px_-2px_var(--glass-glow)]',
        'group-focus-visible:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.24),inset_0_0_14px_0_var(--glass-glow),0_0_18px_-2px_var(--glass-glow)]',
        className,
      )}
      {...props}
    />
  );
}
