import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Full-bleed horizontal glass bar (app header). Same tokens as `GlassPanel` (gradient, tint, blur,
 * border) but square and edge to edge; the caller constrains the inner content width.
 */
export function GlassNav({ className, ...props }: ComponentProps<'header'>) {
  return (
    <header
      className={cn(
        'w-full border-b border-[color:var(--glass-border)]',
        'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]',
        'backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]',
        className,
      )}
      {...props}
    />
  );
}
