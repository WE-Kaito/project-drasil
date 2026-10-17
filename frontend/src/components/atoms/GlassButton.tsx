import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassButton } from './lightswind/liquid-glass-button';

export type GlassButtonProps = ComponentProps<typeof LiquidGlassButton> & {
  /** `false` drops the backdrop blur; only for buttons sitting on a glass pane. Default `true`. */
  blur?: boolean;
};

/**
 * Vanilla Lightswind liquid-glass-button. Overrides: blur from `--glass-blur` (0 on mobile),
 * the `blur` prop, and a 44px touch target below `sm` for the `icon` and `sm` sizes.
 */
export function GlassButton({ className, blur = true, size, ...props }: GlassButtonProps) {
  return (
    <LiquidGlassButton
      size={size}
      className={cn(
        blur ? 'backdrop-blur-[var(--glass-blur)]' : 'backdrop-blur-none',
        size === 'sm' && 'max-sm:min-h-11',
        size === 'icon' && 'max-sm:min-h-11 max-sm:min-w-11',
        className,
      )}
      {...props}
    />
  );
}
