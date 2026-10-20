import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassInput } from './lightswind/liquid-glass-button';

export type GlassInputProps = Omit<ComponentProps<typeof LiquidGlassInput>, 'onAddClick'> & {
  /**
   * Small form field for use on a glass surface: no backdrop blur, no top glare, no leading icon,
   * a 4px radius and centred 13px text. Size it with `className` (e.g. `h-[25px]`). Default `false`.
   */
  compact?: boolean;
};

/**
 * Lightswind liquid-glass input, native input props spread onto the `<input>`. Same token
 * overrides as `GlassPanel`: surface gradient and backdrop blur (0 on mobile). `className` styles
 * the pill around the input.
 */
export function GlassInput({
  className,
  placeholder = '',
  compact = false,
  icon,
  ...props
}: GlassInputProps) {
  return (
    <LiquidGlassInput
      placeholder={placeholder}
      // A truthy empty node suppresses the Lightswind search icon.
      icon={compact ? <span hidden /> : icon}
      className={cn(
        'backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)]',
        // `!`: tailwind-merge keeps the legacy `bg-gradient-to-b`, so the token must win by importance
        'bg-[image:var(--glass-gradient)]!',
        compact &&
          'h-[25px] gap-0 rounded-[4px] border-[color:var(--glass-border)] px-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-none dark:border-[color:var(--glass-border)] [&>span]:hidden [&_input]:text-center [&_input]:text-[13px] [&_input]:font-normal [&_input]:placeholder:text-neutral-400 max-[499px]:[&_input]:text-[11px]',
        className,
      )}
      {...props}
    />
  );
}
