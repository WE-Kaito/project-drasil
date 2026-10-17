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

/** Liquid Glass button. Blur, tint alpha and border come from the tokens in `styles/tokens.css`. */
export function GlassButton({ className, nested = false, ...props }: GlassButtonProps) {
  return (
    <LiquidGlassButton
      glow={false}
      className={cn(
        'bg-none hover:bg-none',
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
