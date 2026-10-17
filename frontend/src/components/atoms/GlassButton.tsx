import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type GlassButtonProps = ComponentProps<'button'> & {
  variant?: 'glass' | 'discord';
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'icon';
  fullWidth?: boolean;
  icon?: ReactNode;
  /**
   * `false`: no backdrop blur, everything else identical. Use it for every button that is not the
   * one blurred layer over its pixels (on a glass pane, or in content the sticky header passes
   * over). Default `true`.
   */
  blur?: boolean;
};

/*
 * Fork of Lightswind's liquid-glass-button (dark values of the `glass` recipe, verbatim). Lightswind
 * scales the whole button, which renders the label blurry in Chrome; here only the surface span
 * scales and the button merely translates, so the text stays crisp. Tokenized: backdrop blur
 * (`--glass-blur`) and the glass border colour (`--glass-border`). Nothing else.
 */

const EASE = 'ease-[cubic-bezier(0.34,1.56,0.64,1)]';

const sizeClasses = {
  sm: 'h-8 px-4 text-xs rounded-full gap-1.5',
  md: 'h-10 px-5 text-sm rounded-full gap-2',
  lg: 'h-12 px-7 text-base rounded-full gap-2.5',
  xl: 'h-14 px-9 text-lg rounded-[2rem] gap-3',
  icon: 'w-10 h-10 p-0 rounded-full shrink-0',
} as const;

const surfaceClasses = {
  glass: cn(
    'bg-gradient-to-b from-white/25 via-white/10 to-white/5 saturate-[220%]',
    'border border-[color:var(--glass-border)]',
    'shadow-[0_20px_40px_-6px_rgba(0,0,0,0.7),0_8px_18px_-4px_rgba(0,0,0,0.5),inset_0_2px_1.5px_0px_rgba(255,255,255,0.4),0_0_0_1px_rgba(255,255,255,0.2),inset_0_-4px_8px_0px_rgba(0,0,0,0.5)]',
    'group-hover:from-white/35 group-hover:via-white/15 group-hover:to-white/10',
    'group-hover:shadow-[0_25px_45px_-6px_rgba(0,0,0,0.85)]',
  ),
  discord: cn(
    'bg-gradient-to-b from-[#6a75f5]/90 via-[#5865F2]/85 to-[#4752C4]/90 saturate-[200%]',
    'border border-white/30',
    'shadow-[0_16px_35px_-4px_rgba(88,101,242,0.55),0_6px_12px_-2px_rgba(0,0,0,0.2),inset_0_2.5px_2px_0px_rgba(225,228,255,0.95),0_0_0_1px_rgba(170,178,255,0.9),inset_0_-4px_8px_0px_rgba(30,35,120,0.5)]',
    'group-hover:from-[#7b85f7]/95 group-hover:via-[#6470f4]/90 group-hover:to-[#4f5bd5]/95',
    'group-hover:shadow-[0_20px_40px_-4px_rgba(88,101,242,0.75),inset_0_2.5px_2px_0px_rgba(235,238,255,0.95)]',
  ),
} as const;

export function GlassButton({
  variant = 'glass',
  size = 'md',
  fullWidth = false,
  blur = true,
  icon,
  children,
  className,
  type = 'button',
  ...props
}: GlassButtonProps) {
  const round = size === 'icon';
  return (
    <button
      type={type}
      className={cn(
        'group relative isolate inline-flex cursor-pointer items-center justify-center font-sans outline-none select-none',
        'font-semibold tracking-wide text-white',
        'focus-visible:ring-2 focus-visible:ring-white/60',
        `transition-[translate] duration-200 ${EASE}`,
        'hover:-translate-y-0.5 active:translate-y-[3px] active:duration-100 active:ease-out',
        'motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        sizeClasses[size],
        fullWidth && 'w-full flex-1',
        className,
      )}
      {...props}
    >
      {/* glass surface: the only part that scales; carries blur, gradient, border, shadow */}
      <span
        aria-hidden
        data-glass-surface
        className={cn(
          'pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit] transform-gpu',
          blur ? 'backdrop-blur-[var(--glass-blur)]' : 'backdrop-blur-none',
          surfaceClasses[variant],
          `transition-[scale,box-shadow,--tw-gradient-from,--tw-gradient-via,--tw-gradient-to] duration-200 ${EASE}`,
          'group-hover:scale-[1.035] group-active:scale-95 group-active:duration-100 group-active:ease-out',
          'motion-reduce:transition-none motion-reduce:group-hover:scale-100 motion-reduce:group-active:scale-100',
        )}
      >
        {/* top glossy curved glare reflection */}
        <span
          className={cn(
            'absolute top-[1px] right-1 left-1 h-[48%]',
            'bg-[linear-gradient(180deg,rgba(255,255,255,0.95)_0%,rgba(255,255,255,0.4)_40%,rgba(255,255,255,0)_100%)]',
            round ? 'rounded-t-full rounded-b-[50%]' : 'rounded-[100px_100px_45%_45%]',
          )}
        />
        {/* bottom internal prism refraction ring */}
        <span
          className={cn(
            'absolute right-1.5 bottom-[1.5px] left-1.5 h-[28%]',
            'bg-[linear-gradient(0deg,rgba(255,255,255,0.5)_0%,rgba(255,255,255,0)_100%)]',
            round ? 'rounded-t-[30%] rounded-b-full' : 'rounded-[0_0_100px_100px]',
          )}
        />
      </span>
      <span className="relative z-10 flex items-center gap-2 drop-shadow-sm">
        {icon}
        {children}
      </span>
    </button>
  );
}
