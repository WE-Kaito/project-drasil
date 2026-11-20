import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../../atoms/GlassButton';
import type { ManualSlide } from './manualContent';

/** Horizontal distance (px) a touch / pen drag must cover to count as a swipe. */
const SWIPE_PX = 40;

/**
 * Screenshot carousel of one manual tab: one slide at a time (sliding track), prev / next
 * buttons (wrap around), dot buttons, Arrow Left / Right while the carousel has focus, swipe on
 * touch / pen (pointer events, `touch-action: pan-y`). Slides without `src` show a neutral
 * placeholder box. No glass of its own: it sits on the dialog's glass panel.
 */
export function ManualCarousel({
  label,
  slides,
}: {
  label: string;
  slides: readonly ManualSlide[];
}) {
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const count = slides.length;
  const go = (next: number) => setIndex(((next % count) + count) % count);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') go(index - 1);
    else if (event.key === 'ArrowRight') go(index + 1);
    else return;
    event.preventDefault();
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    start.current = event.pointerType === 'mouse' ? null : event.clientX;
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (start.current === null) return;
    const dx = event.clientX - start.current;
    start.current = null;
    if (Math.abs(dx) >= SWIPE_PX) go(dx < 0 ? index + 1 : index - 1);
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-testid="manual-carousel"
      className="flex flex-col gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
    >
      <div
        className="touch-pan-y overflow-hidden rounded-lg"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (start.current = null)}
      >
        <div
          className="flex transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {slides.map((slide, i) => (
            <figure
              key={slide.title}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={i !== index}
              data-testid="manual-slide"
              data-active={i === index}
              className="flex w-full shrink-0 flex-col gap-2"
            >
              {slide.src ? (
                <img
                  src={slide.src}
                  alt={slide.title}
                  draggable={false}
                  className="aspect-video w-full rounded-lg border border-white/15 object-contain"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-white/25 bg-black/25 text-sm text-white/50 select-none">
                  {slide.title}
                </div>
              )}
              <figcaption className="px-1 text-sm text-white/85">
                <span className="font-semibold">{slide.title}</span>
                <span className="block text-white/70">{slide.caption}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <GlassButton
          blur={false}
          size="icon"
          aria-label="Previous screenshot"
          className="size-9 shrink-0"
          onClick={() => go(index - 1)}
        >
          <FontAwesomeIcon icon={faChevronLeft} />
        </GlassButton>
        <div className="flex items-center gap-1">
          {slides.map((slide, i) => (
            <button
              key={slide.title}
              type="button"
              aria-label={`Show screenshot ${i + 1}`}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => go(i)}
              className="group flex size-7 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-sky-300 max-sm:size-9"
            >
              <span
                aria-hidden
                className={cn(
                  'size-2 rounded-full transition-colors',
                  i === index ? 'bg-[ghostwhite]' : 'bg-white/30 group-hover:bg-white/60',
                )}
              />
            </button>
          ))}
        </div>
        <GlassButton
          blur={false}
          size="icon"
          aria-label="Next screenshot"
          className="size-9 shrink-0"
          onClick={() => go(index + 1)}
        >
          <FontAwesomeIcon icon={faChevronRight} />
        </GlassButton>
      </div>
    </div>
  );
}
