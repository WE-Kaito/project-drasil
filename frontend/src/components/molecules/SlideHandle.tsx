import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type SlideHandleProps = Omit<ComponentProps<'button'>, 'children'> & {
  /** The vertical word (e.g. "Starter"). */
  text: string;
  /**
   * `right`: the handle sits right of the content, line first, then the word, chevron pointing
   * right last; the holo glow falls inward (to the left). `left`: mirrored.
   */
  side: 'left' | 'right';
};

/**
 * A slim vertical slide handle (human 2026-11-11): a thin dodger-blue line with a soft "holo"
 * glow falling inward (a light gradient, about 15 px, no glass), the word written vertically in
 * the headline colour, and a chevron pointing outward. 186 px high (one deck panel), about 26 px
 * wide. Dumb: native button props spread (`aria-label`, `onClick`, position via `className`).
 */
export function SlideHandle({ text, side, className, ...props }: SlideHandleProps) {
  const right = side === 'right';
  const line = (
    <span aria-hidden className="relative h-full w-px shrink-0">
      <span
        data-testid="slide-handle-line"
        className="absolute inset-0 bg-[linear-gradient(180deg,rgb(142_203_255/0.25),rgb(142_203_255/0.9)_50%,rgb(142_203_255/0.25))] shadow-[0_0_6px_rgb(30_144_255/0.7)]"
      />
      <span
        data-testid="slide-handle-holo"
        className={cn(
          'pointer-events-none absolute inset-y-0 w-[15px] opacity-80 transition-opacity group-hover:opacity-100',
          right
            ? 'right-full bg-[linear-gradient(270deg,rgb(142_203_255/0.16),rgb(142_203_255/0))]'
            : 'left-full bg-[linear-gradient(90deg,rgb(142_203_255/0.16),rgb(142_203_255/0))]',
        )}
      />
    </span>
  );
  const word = (
    <span
      aria-hidden
      className={cn(
        'font-frutiger text-[11px] leading-none font-bold tracking-[0.2em] text-[color:var(--headline-dodger)] uppercase [text-shadow:var(--headline-dodger-glow)] [writing-mode:vertical-rl]',
        !right && 'rotate-180',
      )}
    >
      {text}
    </span>
  );
  const chevron = (
    <FontAwesomeIcon
      icon={right ? faChevronRight : faChevronLeft}
      aria-hidden
      data-testid="slide-handle-chevron"
      className={cn(
        'shrink-0 text-[10px] text-[color:var(--headline-dodger)] [filter:drop-shadow(0_0_4px_rgb(30_144_255/0.8))] transition-transform duration-200 motion-reduce:transition-none',
        right ? 'group-hover:translate-x-px' : 'group-hover:-translate-x-px',
      )}
    />
  );
  return (
    <button
      type="button"
      data-side={side}
      className={cn(
        'group flex h-[186px] w-[26px] cursor-pointer items-center justify-between rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
        className,
      )}
      {...props}
    >
      {right ? (
        <>
          {line}
          {word}
          {chevron}
        </>
      ) : (
        <>
          {chevron}
          {word}
          {line}
        </>
      )}
    </button>
  );
}
