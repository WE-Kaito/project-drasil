import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassCard } from './lightswind/liquid-glass-card';

export type GlassPanelProps = ComponentProps<typeof LiquidGlassCard> & {
  /**
   * `false`: no backdrop blur, everything else identical. Only for a pane sitting on another
   * glass pane. Default `true`.
   */
  blur?: boolean;
  /**
   * Surface gradient: `blue` (`--glass-gradient`, default), colourless `neutral`
   * (`--glass-gradient-neutral`) or black `dark` (`--glass-gradient-dark`, card details dialog
   * and the update toast only).
   */
  tone?: 'blue' | 'neutral' | 'dark';
  /**
   * `false`: flat bar look: no top gloss / bottom refraction spans, a soft luminous inset edge
   * (deck panel style) instead of the hard border, and the header's drop shadow. Default `true`.
   */
  glare?: boolean;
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
  glare = true,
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
          : tone === 'dark'
            ? 'bg-[color:var(--glass-tint-dark)] bg-[image:var(--glass-gradient-dark)]!'
            : 'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]!',
        // Flat bar: no glare spans; instead of a hard border a soft luminous edge like the deck
        // panel's (inset glow rgba(148,224,255,.4)), plus the header's drop shadow.
        !glare &&
          '[&>span]:hidden border-transparent dark:border-transparent shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4),inset_0_0_12px_rgba(148,224,255,0.12),0_8px_24px_-12px_rgba(0,0,0,0.5)] dark:shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4),inset_0_0_12px_rgba(148,224,255,0.12),0_8px_24px_-12px_rgba(0,0,0,0.5)]',
        className,
      )}
      {...props}
    />
  );
}
