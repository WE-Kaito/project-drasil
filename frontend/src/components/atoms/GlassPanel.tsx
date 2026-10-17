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
 * from the tokens, and `--glass-tint` as the background colour under the vanilla gradient
 * (transparent on desktop, a translucent teal on mobile where blur is 0).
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
        'bg-[color:var(--glass-tint)]',
        className,
      )}
      {...props}
    />
  );
}
