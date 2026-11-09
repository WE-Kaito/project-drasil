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
        // the glare follows the rectangle instead of the pill
        '[&>span:nth-child(1)]:rounded-[5px_5px_40%_40%] [&>span:nth-child(2)]:rounded-[0_0_5px_5px]',
        className,
      )}
      {...props}
    />
  );
}
