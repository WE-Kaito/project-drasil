import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type GlassTileProps = ComponentProps<'div'> & {
  /** Surface gradient token, as on `GlassPanel`. Default `blue`. */
  tone?: 'blue' | 'neutral' | 'dark';
};

const toneClasses = {
  blue: 'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]',
  neutral: 'bg-[color:var(--glass-tint-neutral)] bg-[image:var(--glass-gradient-neutral)]',
  dark: 'bg-[color:var(--glass-tint-dark)] bg-[image:var(--glass-gradient-dark)]',
} as const;

/**
 * Small tint-only glass surface: a plain `<div>` with `GlassPanel`'s flat look (`glare={false}`,
 * `blur={false}`): token gradient over the token tint, soft luminous inset edge instead of a
 * border, `rounded-lg`. No backdrop blur, no glare layers, no framer-motion, so it is cheap to
 * render many times (deck stacks, grids of small tiles). Use `GlassPanel` for single panels.
 */
export function GlassTile({ tone = 'blue', className, ...props }: GlassTileProps) {
  return (
    <div
      className={cn(
        'relative rounded-lg border border-transparent saturate-[var(--glass-saturate)]',
        'shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4),inset_0_0_12px_rgba(148,224,255,0.12),0_8px_24px_-12px_rgba(0,0,0,0.5)]',
        toneClasses[tone],
        className,
      )}
      {...props}
    />
  );
}
