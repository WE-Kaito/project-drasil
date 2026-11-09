import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Space between the end of the content and its repeat while it loops (px, = `pr-8`). */
const GAP = 32;

export type MarqueeStripProps = Omit<ComponentProps<'div'>, 'children' | 'ref'> & {
  /** The content, laid out on one line at its intrinsic width. */
  children: ReactNode;
  /**
   * The same content again, for the seamless loop: rendered `aria-hidden` and `inert`, so it should
   * carry no ids / test ids. Hidden (`display: none`) while the content fits.
   */
  copy: ReactNode;
  /** Loop speed in px per second. Default 24. */
  speed?: number;
};

/**
 * A one-line strip that clips its content. While the content fits it is static and unmasked. Once
 * it is wider than the strip (`data-overflow="true"`), the strip fades out towards its right edge
 * (mask gradient) and the content scrolls left in an endless loop (content + `copy`, translateX
 * -50%), paused on hover and focus; `prefers-reduced-motion` keeps only the fade and the clip.
 *
 * The overflow test is the only measurement: CSS cannot compare a container's width with its
 * content's intrinsic width across browsers (`scroll-state()` container queries are Chromium-only,
 * so iOS would never loop). One ResizeObserver on the strip and its first content box writes
 * `data-overflow` and `--marquee-duration` straight to the DOM; no React state, nothing per frame.
 */
export function MarqueeStrip({
  children,
  copy,
  speed = 24,
  className,
  ...props
}: MarqueeStripProps) {
  const observe = (strip: HTMLDivElement | null) => {
    const first = strip?.firstElementChild?.firstElementChild;
    if (!strip || !(first instanceof HTMLElement)) return;
    const update = () => {
      const overflow = String(first.offsetWidth - GAP > strip.clientWidth + 0.5);
      if (strip.dataset.overflow !== overflow) strip.dataset.overflow = overflow;
      strip.style.setProperty('--marquee-duration', `${(first.offsetWidth / speed).toFixed(1)}s`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(strip);
    observer.observe(first);
    return () => observer.disconnect();
  };

  return (
    <div
      ref={observe}
      className={cn(
        'group/marquee min-w-0 overflow-hidden',
        'data-[overflow=true]:[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)]',
        className,
      )}
      {...props}
    >
      <div className="flex w-max motion-safe:group-data-[overflow=true]/marquee:animate-marquee group-hover/marquee:[animation-play-state:paused]! group-focus-within/marquee:[animation-play-state:paused]!">
        <div className="flex flex-none pr-8">{children}</div>
        <div
          aria-hidden
          inert
          data-marquee-copy
          className="hidden flex-none pr-8 motion-safe:group-data-[overflow=true]/marquee:flex"
        >
          {copy}
        </div>
      </div>
    </div>
  );
}
