import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassCard } from './lightswind/liquid-glass-card';

export type GlassPanelProps = ComponentProps<typeof LiquidGlassCard> & {
  /**
   * `false`: no backdrop blur, tint + border only. Use it for panes in scrolling content, which the
   * sticky glass header passes over; only the header keeps its blur. Default `true`.
   */
  blur?: boolean;
};

/**
 * Liquid Glass pane. Blur, tint alpha and border come from the tokens in `styles/tokens.css`;
 * the Lightswind defaults (fixed blur, light gradient, bright glare) are overridden here.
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
        'bg-none bg-[rgb(64_64_64/var(--glass-alpha))]',
        'border-[color:var(--glass-border)] dark:border-[color:var(--glass-border)]',
        'text-neutral-100 [&>span]:opacity-15',
        className,
      )}
      {...props}
    />
  );
}
