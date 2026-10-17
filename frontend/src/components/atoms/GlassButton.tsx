import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LiquidGlassButton } from './lightswind/liquid-glass-button';

export type GlassButtonProps = ComponentProps<typeof LiquidGlassButton> & {
  /**
   * `false`: no backdrop blur, tint + border only. Use it for every button that is not the one
   * blurred layer over its pixels: buttons on a glass pane (header, login panel) and buttons in
   * scrolling content, which the sticky glass header passes over. Default `true`.
   */
  blur?: boolean;
};

/**
 * Liquid Glass button. Blur, tint alpha and border come from the tokens in `styles/tokens.css`.
 *
 * Lightswind scales the whole button on hover/tap via Framer Motion; Chrome then shows the label
 * from a 1x raster until the animation ends (blurry text). We disable the Framer gestures and
 * rebuild the same feel in CSS without ever scaling the text:
 * - the glass surface (tint, blur, border, shadow, saturate) lives on `::before` and scales;
 * - the two Lightswind glare spans (first two children) scale with it;
 * - the button itself only translates (lift 2px on hover, push 3px on press).
 * The button carries no `filter`/`backdrop-filter`, otherwise it would become the backdrop root
 * and the `::before` blur would see nothing. `isolate` keeps `before:-z-10` inside the button.
 */
export function GlassButton({ className, blur = true, ...props }: GlassButtonProps) {
  return (
    <LiquidGlassButton
      glow={false}
      whileHover={undefined}
      whileTap={undefined}
      className={cn(
        // button: transparent, unscaled carrier for the text
        'isolate overflow-visible bg-transparent bg-none hover:bg-none',
        'border-transparent dark:border-transparent filter-none backdrop-blur-none',
        'shadow-none hover:shadow-none dark:shadow-none dark:hover:shadow-none',
        'text-neutral-100 dark:text-neutral-100 [&>span:last-child]:drop-shadow-sm',
        // cubic-bezier(0.34,1.56,0.64,1) approximates the Framer spring (stiffness 450, damping 25)
        'transition-[translate,opacity] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
        'hover:-translate-y-0.5 active:translate-y-[3px] active:duration-100 active:ease-out',
        // surface: ::before
        'before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:transform-gpu',
        'before:border before:border-[color:var(--glass-border)] before:saturate-[220%]',
        'before:shadow-[0_20px_40px_-6px_rgba(0,0,0,0.7),0_8px_18px_-4px_rgba(0,0,0,0.5),inset_0_2px_1.5px_0px_rgba(255,255,255,0.4),0_0_0_1px_rgba(255,255,255,0.2),inset_0_-4px_8px_0px_rgba(0,0,0,0.5)]',
        'hover:before:shadow-[0_25px_45px_-6px_rgba(0,0,0,0.85)]',
        'before:transition-[scale,background-color,box-shadow] before:duration-200 before:ease-[cubic-bezier(0.34,1.56,0.64,1)]',
        'hover:before:scale-[1.035] active:before:scale-95 active:before:duration-100 active:before:ease-out',
        blur
          ? 'before:backdrop-blur-[var(--glass-blur)] before:bg-[rgb(64_64_64/var(--glass-alpha))]'
          : 'before:backdrop-blur-none before:bg-white/10 hover:before:bg-white/15',
        // glare spans: scale with the surface, 20 % opacity
        '[&>span:nth-child(-n+2)]:opacity-20 [&>span:nth-child(-n+2)]:transform-gpu',
        '[&>span:nth-child(-n+2)]:duration-200 [&>span:nth-child(-n+2)]:ease-[cubic-bezier(0.34,1.56,0.64,1)]',
        'hover:[&>span:nth-child(-n+2)]:scale-[1.035] active:[&>span:nth-child(-n+2)]:scale-95',
        'active:[&>span:nth-child(-n+2)]:duration-100 active:[&>span:nth-child(-n+2)]:ease-out',
        // reduced motion: no lift/push/scale
        'motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0',
        'motion-reduce:hover:before:scale-100 motion-reduce:active:before:scale-100',
        'motion-reduce:hover:[&>span:nth-child(-n+2)]:scale-100 motion-reduce:active:[&>span:nth-child(-n+2)]:scale-100',
        className,
      )}
      {...props}
    />
  );
}
