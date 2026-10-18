import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type MagicLoaderProps = ComponentProps<'span'> & {
  /** `sm` 32px, `md` 48px (default), `lg` 64px. */
  size?: 'sm' | 'md' | 'lg';
};

/** Box size and ring thickness per size (`--ring` drives the mask and the head dot). */
const sizes = {
  sm: 'size-8 [--ring:4px]',
  md: 'size-12 [--ring:5px]',
  lg: 'size-16 [--ring:6px]',
} as const;

/**
 * Dumb spinner: a comet head orbiting on a ring with a fading trail, after Lightswind's
 * magic-loader (which draws canvas particles with per-frame JS; this is pure CSS: one masked
 * conic-gradient on `animate-spin`, glow on the wrapper). Colours from the `--loader-*` tokens.
 * Static dot under `prefers-reduced-motion`. No label, no layout, `aria-hidden`: pair it with
 * visible text or use `LoadingView`.
 *
 * @example
 * <MagicLoader size="sm" className="ml-2" />
 */
export function MagicLoader({ size = 'md', className, ...props }: MagicLoaderProps) {
  return (
    <span
      aria-hidden
      className={cn('inline-block drop-shadow-[0_0_6px_var(--loader-glow)]', className)}
      {...props}
    >
      <span
        data-testid="magic-loader"
        className={cn(
          'block animate-spin rounded-full [animation-duration:1.1s]',
          sizes[size],
          'bg-[radial-gradient(circle_at_50%_calc(var(--ring)/2),var(--loader-head)_calc(var(--ring)/2),transparent_calc(var(--ring)/2_+_1px)),conic-gradient(from_0deg,transparent_0deg,transparent_60deg,var(--loader-trail)_320deg,var(--loader-head)_360deg)]',
          '[mask:radial-gradient(farthest-side,transparent_calc(100%_-_var(--ring)),#000_calc(100%_-_var(--ring)_+_1px))]',
          'motion-reduce:animate-none motion-reduce:bg-[radial-gradient(circle,var(--loader-head)_var(--ring),transparent_calc(var(--ring)_+_1px))] motion-reduce:[mask:none]',
        )}
      />
    </span>
  );
}
