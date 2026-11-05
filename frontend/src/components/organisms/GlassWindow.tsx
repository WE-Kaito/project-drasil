import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type GlassWindowProps = Omit<ComponentProps<'div'>, 'title'> & {
  /** Left side of the title bar (fills the space up to `controls`). Without `title` and
   * `controls` there is no title bar: the frame is 6px on all four sides. */
  title?: ReactNode;
  /** Right end of the title bar, where Vista puts minimise / maximise / close. */
  controls?: ReactNode;
  /** Classes of the content area (the unblurred client area). */
  contentClassName?: string;
  /**
   * `false`: the content area itself is transparent (the frame shows through), and the children
   * bring their own tinted `GlassWindowPane`s, e.g. two panes split by a frame-coloured gap.
   * Default `true`.
   */
  client?: boolean;
  /**
   * `false` drops the frame's backdrop blur (tint only), for a window inside another glass layer
   * such as a dialog panel. Default `true`.
   */
  blur?: boolean;
  /**
   * While the window is narrower than 24rem (container query), `controls` wrap onto a second
   * title-bar row, right-aligned, instead of overlapping a long `title`. Default `false`.
   */
  wrapControls?: boolean;
  children: ReactNode;
};

// Unblurred client surface: translucent dark tint, 1px dark inner edge.
const PANE =
  'overflow-hidden rounded-[3px] bg-[rgba(8,10,14,0.35)] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.35)]';

/** A client-area pane of a `GlassWindow` with `client={false}`: same tint as the default client. */
export function GlassWindowPane({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn(PANE, className)} {...props} />;
}

/**
 * Windows Vista Aero style window: one glass frame (token blur, `--glass-gradient-window`, border,
 * saturation; a 1px inner light edge) with a ~36px title bar and thin 6px side and bottom borders around a content
 * area. The frame is the only glass layer: the content area is not blurred, just a translucent dark
 * tint, so glass placed inside stays tint-only. Plain divs, no framer-motion, no store hooks. Size
 * it with `className` (e.g. `flex-1 min-h-0` in a flex column); the content area takes the rest of
 * the height (`min-h-0 flex-1`), its child decides whether to scroll.
 */
export function GlassWindow({
  title,
  controls,
  contentClassName,
  client = true,
  blur = true,
  wrapControls = false,
  className,
  children,
  ...props
}: GlassWindowProps) {
  const titleBar = title != null || controls != null;
  return (
    <div
      className={cn(
        'flex flex-col rounded-t-xl rounded-b-md border border-[color:var(--glass-border)] px-[6px] pb-[6px]',
        !titleBar && 'pt-[6px]',
        'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient-window)] saturate-[var(--glass-saturate)]',
        blur && 'backdrop-blur-[var(--glass-blur)]',
        wrapControls && '@container/window',
        'shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18),0_10px_30px_-12px_rgba(0,0,0,0.6)]',
        className,
      )}
      {...props}
    >
      {/* Title bar: Vista gloss on the upper half, a faint pale pink accent below (no blur). */}
      {titleBar && (
        <div
          className={cn(
            '-mx-[6px] flex min-h-9 shrink-0 items-center gap-2 rounded-t-xl max-md:gap-1.5 max-md:px-[6px] bg-[linear-gradient(to_bottom,rgba(255,255,255,0.14)_0%,rgba(255,255,255,0.04)_50%,rgba(255,214,231,0.08)_51%,rgba(255,214,231,0.03)_100%)] px-[8px]',
            wrapControls && '@max-sm/window:flex-wrap @max-sm/window:py-1',
          )}
        >
          <div className={cn('min-w-0 flex-1', wrapControls && '@max-sm/window:basis-full')}>
            {title}
          </div>
          {controls && (
            <div
              className={cn('flex shrink-0 items-center', wrapControls && '@max-sm/window:ml-auto')}
            >
              {controls}
            </div>
          )}
        </div>
      )}
      <div className={cn('flex min-h-0 flex-1 flex-col', client && PANE, contentClassName)}>
        {children}
      </div>
    </div>
  );
}
