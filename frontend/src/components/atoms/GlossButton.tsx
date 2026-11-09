import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassButton } from './lightswind/liquid-glass-button';

export type GlossButtonProps = ComponentProps<typeof LiquidGlassButton>;

/**
 * The original Lightswind liquid-glass-button look (human 2026-11-09): unlike `GlassButton` it
 * keeps the glossy glare and prism layers and the crystal shadows, as a small rectangle (6 px
 * corners). Blur from `--glass-blur` (0 on mobile). It is a glass layer of its own: only for
 * places with no glass pane underneath (the deck tile frame is not glass).
 */
export function GlossButton({
  className,
  size = 'sm',
  variant = 'glass',
  ...props
}: GlossButtonProps) {
  return (
    <LiquidGlassButton
      size={size}
      variant={variant}
      className={cn(
        'rounded-[6px] backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)]',
        // a little more see-through and tinted cornflower blue instead of the grey-white glass
        // (human 2026-11-09); `!` beats the variant's light / dark gradient stops
        'from-[rgba(130,165,240,0.4)]! via-[rgba(100,149,237,0.18)]! to-[rgba(100,149,237,0.04)]!',
        'hover:from-[rgba(140,175,245,0.52)]! hover:via-[rgba(100,149,237,0.26)]! hover:to-[rgba(100,149,237,0.12)]!',
        // the glare follows the rectangle instead of the pill
        '[&>span:nth-child(1)]:rounded-[5px_5px_40%_40%] [&>span:nth-child(2)]:rounded-[0_0_5px_5px]',
        // a softer white glare (human 2026-11-09): dimmer and slightly blurred highlight
        // lighter bottom: the variant's dark inner bottom shadow halved
        'shadow-[0_20px_40px_-6px_rgba(0,0,0,0.7),0_8px_18px_-4px_rgba(0,0,0,0.5),inset_0_2px_1.5px_0px_rgba(255,255,255,0.4),0_0_0_1px_rgba(255,255,255,0.2),inset_0_-4px_8px_0px_rgba(0,0,0,0.22)]!',
        '[&>span:nth-child(1)]:opacity-55 [&>span:nth-child(1)]:blur-[1.5px] [&>span:nth-child(2)]:opacity-25',
        className,
      )}
      {...props}
    />
  );
}
