import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassButton } from './lightswind/liquid-glass-button';

export type GlassButtonProps = ComponentProps<typeof LiquidGlassButton> & {
  /**
   * Set when the button sits on another glass layer (e.g. inside a `GlassPanel`): it then drops
   * its own backdrop blur, so there is never more than one glass layer over a pixel.
   */
  nested?: boolean;
};

/**
 * Liquid Glass button. Blur, tint alpha and border come from the tokens in `styles/tokens.css`.
 *
 * The Lightswind button animates a hover/tap `scale` + `y` spring via Framer Motion while its own
 * `transition-all` also tweens that inline transform (and the backdrop-filter). Text inside a
 * scaling layer is re-rasterized, so labels blurred and sharpened again with a visible lag. We
 * turn the Framer gestures off and only transition colors/shadow, so the text never moves.
 */
export function GlassButton({ className, nested = false, ...props }: GlassButtonProps) {
  return (
    <LiquidGlassButton
      glow={false}
      whileHover={undefined}
      whileTap={undefined}
      className={cn(
        'bg-none hover:bg-none transition-[background-color,border-color,box-shadow,opacity]',
        nested
          ? 'backdrop-blur-none bg-white/10 hover:bg-white/15'
          : 'backdrop-blur-[var(--glass-blur)] bg-[rgb(64_64_64/var(--glass-alpha))]',
        'border border-[color:var(--glass-border)] dark:border-[color:var(--glass-border)]',
        'text-neutral-100 dark:text-neutral-100 [&>span:nth-child(-n+2)]:opacity-20',
        className,
      )}
      {...props}
    />
  );
}
