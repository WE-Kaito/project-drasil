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
 * turn the Framer gestures off; hover/press feedback is CSS-only (translate, brightness, shadow).
 */
export function GlassButton({ className, nested = false, ...props }: GlassButtonProps) {
  return (
    <LiquidGlassButton
      glow={false}
      whileHover={undefined}
      whileTap={undefined}
      className={cn(
        'bg-none hover:bg-none',
        // CSS-only feedback: translate + brightness + shadow, never scale (keeps text crisp).
        // Tailwind v4 `translate-*` uses the `translate` property, so it is listed next to `transform`.
        'transform-gpu transition-[background-color,border-color,box-shadow,opacity,transform,translate,filter] duration-150 ease-out',
        'hover:-translate-y-0.5 hover:brightness-110 hover:shadow-lg hover:shadow-black/30',
        'active:translate-y-px active:brightness-95 active:shadow-none',
        'motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0',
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
