import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * The clear-glass row surface without shape, blur and glow (the home menu rows' look, reused by
 * the Quick Play pills): `--glass-gradient-clear` over `--glass-tint-clear`, the clear border, a
 * hairline top highlight (`--glass-row-shadow`) and the glow transition. The glowing state is
 * `--glass-row-shadow` → `--glass-row-glow` plus a `--glass-border-glow` border.
 */
export const GLASS_ROW_SURFACE =
  'relative border border-[color:var(--glass-border-clear)] bg-[color:var(--glass-tint-clear)] bg-[image:var(--glass-gradient-clear)] saturate-[var(--glass-saturate)] shadow-(--glass-row-shadow) transition-[box-shadow,border-color] duration-200 ease-out motion-reduce:transition-none';

/**
 * Thin "clear glass" row (home menu): `GLASS_ROW_SURFACE` with `--glass-blur-strong` and sharp
 * `rounded-md` corners. No glare spans, no framer-motion and no movement on hover: it glows
 * instead (border brightens to `--glass-border-glow`, `--glass-row-glow` shadow). The glow also
 * follows an ancestor `.group` (a link wrapping the row) on hover and on `:focus-visible`. The
 * transition is dropped under `prefers-reduced-motion`.
 */
export function GlassRow({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        GLASS_ROW_SURFACE,
        'rounded-md backdrop-blur-[var(--glass-blur-strong)]',
        'hover:border-[color:var(--glass-border-glow)] group-hover:border-[color:var(--glass-border-glow)] group-focus-visible:border-[color:var(--glass-border-glow)]',
        'hover:shadow-(--glass-row-glow) group-hover:shadow-(--glass-row-glow) group-focus-visible:shadow-(--glass-row-glow)',
        className,
      )}
      {...props}
    />
  );
}
