import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassButton } from './lightswind/liquid-glass-button';

export type GlassButtonProps = ComponentProps<typeof LiquidGlassButton> & {
  /** `false` drops the backdrop blur; only for buttons sitting on a glass pane. Default `true`. */
  blur?: boolean;
};

/**
 * Lightswind liquid-glass-button. Overrides: blur from `--glass-blur` (0 on mobile), the `blur`
 * prop, and a 44px touch target below `sm` for the `icon` and `sm` sizes. The `glass` variant
 * (every regular button) takes the page-bar toggles' look (human 2026-11-08, ADR-073): the
 * `--glass-gradient` surface (hover `--glass-gradient-hover`), no
 * glare layers (the first two spans; the content span stays) and the `--glass-button-shadow*`
 * tokens for rest / hover / pressed. Colour fills passed in `className` (`FILLED`) keep winning.
 */
export function GlassButton({
  className,
  blur = true,
  size,
  variant = 'glass',
  ...props
}: GlassButtonProps) {
  return (
    <LiquidGlassButton
      size={size}
      variant={variant}
      className={cn(
        blur ? 'backdrop-blur-[var(--glass-blur)]' : 'backdrop-blur-none',
        // `!`: tailwind-merge keeps the legacy `bg-gradient-to-b` and the `dark:` shadows, so the
        // tokens must win by importance
        variant === 'glass' && [
          'saturate-[var(--glass-saturate)] bg-[image:var(--glass-gradient)]! hover:bg-[image:var(--glass-gradient-hover)]!',
          // the Lightswind dark border is already white/25 = --glass-border; FILLED edges override it
          '[&>span:nth-child(-n+2)]:hidden',
          'shadow-(--glass-button-shadow)! hover:shadow-(--glass-button-shadow-hover)! active:shadow-(--glass-button-shadow-active)!',
        ],
        size === 'sm' && 'max-sm:min-h-11',
        size === 'icon' && 'max-sm:min-h-11 max-sm:min-w-11',
        className,
      )}
      {...props}
    />
  );
}
