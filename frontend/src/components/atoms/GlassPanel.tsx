import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassCard } from './lightswind/liquid-glass-card';

export type GlassPanelProps = ComponentProps<typeof LiquidGlassCard> & {
  /**
   * `false`: no backdrop blur, everything else identical. Only for a pane sitting on another
   * glass pane. Default `true`.
   */
  blur?: boolean;
};

/**
 * Lightswind liquid-glass-card as-is (glass variant). Overridden: backdrop blur and border colour
 * from the tokens, and below `md` the semi-opaque `--glass-alpha` pane required for mobile.
 */
export function GlassPanel({
  className,
  hoverEffect = false,
  blur = true,
  ...props
}: GlassPanelProps) {
  return (
    <LiquidGlassCard
      hoverEffect={hoverEffect}
      className={cn(
        blur ? 'backdrop-blur-[var(--glass-blur)]' : 'backdrop-blur-none',
        'dark:border-[color:var(--glass-border)]',
        'max-md:bg-none max-md:bg-[rgb(64_64_64/var(--glass-alpha))]',
        className,
      )}
      {...props}
    />
  );
}
