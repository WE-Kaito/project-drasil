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
 * Lightswind liquid-glass-card as-is (glass variant). Overridden from the tokens: backdrop blur,
 * border colour, the surface gradient (`--glass-gradient`) and `--glass-tint` as the colour under
 * it (transparent on desktop, a translucent blue on mobile where blur is 0).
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
        // `!`: tailwind-merge does not map the card's legacy `bg-gradient-to-b` to background-image,
        // so the token gradient must win by importance instead of by merge.
        'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]!',
        className,
      )}
      {...props}
    />
  );
}
