import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassInput } from './lightswind/liquid-glass-button';

export type GlassInputProps = Omit<ComponentProps<typeof LiquidGlassInput>, 'onAddClick'>;

/**
 * Lightswind liquid-glass input, native input props spread onto the `<input>`. Same token
 * overrides as `GlassPanel`: surface gradient and backdrop blur (0 on mobile). `className` styles
 * the pill around the input.
 */
export function GlassInput({ className, placeholder = '', ...props }: GlassInputProps) {
  return (
    <LiquidGlassInput
      placeholder={placeholder}
      className={cn(
        'backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)]',
        // `!`: tailwind-merge keeps the legacy `bg-gradient-to-b`, so the token must win by importance
        'bg-[image:var(--glass-gradient)]!',
        className,
      )}
      {...props}
    />
  );
}
