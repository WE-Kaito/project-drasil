import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassCard } from './lightswind/liquid-glass-card';

export type GlassPanelProps = ComponentProps<typeof LiquidGlassCard> & {
  /**
   * `false`: no backdrop blur, everything else identical. Only for a pane sitting on another
   * glass pane. Default `true`.
   */
  blur?: boolean;
  /** Surface gradient: `blue` (`--glass-gradient`, default) or colourless `neutral` (`--glass-gradient-neutral`). */
  tone?: 'blue' | 'neutral';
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
  tone = 'blue',
  ...props
}: GlassPanelProps) {
  return (
    <LiquidGlassCard
      hoverEffect={hoverEffect}
      className={cn(
        blur ? 'backdrop-blur-[var(--glass-blur)]' : 'backdrop-blur-none',
        'saturate-[var(--glass-saturate)]',
        'dark:border-[color:var(--glass-border)]',
        // `!`: tailwind-merge does not map the card's legacy `bg-gradient-to-b` to background-image,
        // so the token gradient must win by importance instead of by merge.
        tone === 'neutral'
          ? // `[&>span]`: the card's only direct span children are its top and bottom white glare
            // layers (content sits in a div), so this dims exactly those two.
            'bg-[color:var(--glass-tint-neutral)] bg-[image:var(--glass-gradient-neutral)]! [&>span]:opacity-30'
          : 'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]!',
        className,
      )}
      {...props}
    />
  );
}
