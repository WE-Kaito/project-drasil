import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { SlideHandle } from '../../molecules/SlideHandle';

type Pane = 'mine' | 'starter';

/** Mobile width (the tokens' glass rule): the swipe gesture. */
const MOBILE_QUERY = '(max-width: 767px)';
/** A swipe: at least this far sideways … */
const SWIPE_MIN_PX = 50;
/** … and clearly more sideways than vertical (|dx| ≥ 1.5 |dy|), so scrolling stays scrolling. */
const SWIPE_RATIO = 1.5;

/** A deck tile reorder drag is running (`SortableDeckList` sets this on the root). */
const reordering = () => document.documentElement.dataset.dragging === 'true';

/**
 * The handle sits in the gutter outside the content width, as far out as there is room: at most
 * 34 px beyond the content edge, and never closer than 10 px to the viewport edge (`100vw` counts a
 * desktop scrollbar; 10 px covers half of one), so it never causes a horizontal scroll.
 */
const OUT_RIGHT = 'right-[calc(-1*min(34px,(100vw-100%)/2-10px))]';
const OUT_LEFT = 'left-[calc(-1*min(34px,(100vw-100%)/2-10px))]';

/**
 * My Decks and the starter decks side by side (human 2026-11-11), one shown at a time: a slim
 * vertical handle beside the first tile row ("Starter", chevron right, at the right edge outside the
 * content width; mirrored "My Decks" on the left in the starter pane) slides to the other one; on
 * mobile a horizontal swipe on the deck area does the same (left: to the starters, right: back),
 * mostly vertical swipes and reorder drags (a long press activates them) are ignored. The slide is a
 * transform only (`prefers-reduced-motion`: none); the hidden pane is `inert` and takes no height.
 * My Decks first; the state is plain React state (not persisted).
 */
export function OwnDecksSlider({ mine, starters }: { mine: ReactNode; starters: ReactNode }) {
  const [pane, setPane] = useState<Pane>('mine');
  const mobile = useMediaQuery(MOBILE_QUERY);
  const start = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const onStarters = pane === 'starter';

  const swipe = mobile
    ? {
        onTouchStart: (event: TouchEvent) => {
          const touch = event.touches[0];
          start.current =
            touch && event.touches.length === 1
              ? { x: touch.clientX, y: touch.clientY, dragged: reordering() }
              : null;
        },
        onTouchMove: () => {
          if (start.current && reordering()) start.current.dragged = true;
        },
        onTouchEnd: (event: TouchEvent) => {
          const from = start.current;
          start.current = null;
          const touch = event.changedTouches[0];
          if (!from || !touch || from.dragged || reordering()) return;
          const dx = touch.clientX - from.x;
          const dy = touch.clientY - from.y;
          if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < SWIPE_RATIO * Math.abs(dy)) return;
          if (dx < 0 && !onStarters) setPane('starter');
          if (dx > 0 && onStarters) setPane('mine');
        },
        onTouchCancel: () => {
          start.current = null;
        },
      }
    : {};

  const paneClass = (shown: boolean) =>
    cn('flex w-1/2 shrink-0 flex-col', !shown && 'h-0 overflow-visible');

  return (
    // flex-1 down to the shown pane: a loading view (`LoadingView`, flex-1) centres in the page
    // area below the page bar, as before the slider.
    <div
      className="relative flex flex-1 flex-col"
      data-testid="own-decks-slider"
      data-pane={pane}
      {...swipe}
    >
      <div className="flex flex-1 flex-col overflow-x-clip">
        <div
          className={cn(
            'flex w-[200%] flex-1 items-stretch transition-transform duration-300 ease-out motion-reduce:transition-none',
            onStarters && '-translate-x-1/2',
          )}
          data-testid="own-decks-track"
        >
          <section
            aria-label="My decks"
            inert={onStarters}
            aria-hidden={onStarters || undefined}
            className={paneClass(!onStarters)}
          >
            {mine}
          </section>
          <section
            aria-label="Starter decks"
            inert={!onStarters}
            aria-hidden={!onStarters || undefined}
            className={paneClass(onStarters)}
          >
            {starters}
          </section>
        </div>
      </div>
      {onStarters ? (
        <SlideHandle
          side="left"
          text="My Decks"
          aria-label="Show my decks"
          data-testid="slide-handle"
          onClick={() => setPane('mine')}
          className={cn('absolute top-0', OUT_LEFT)}
        />
      ) : (
        <SlideHandle
          side="right"
          text="Starter"
          aria-label="Show starter decks"
          data-testid="slide-handle"
          onClick={() => setPane('starter')}
          className={cn('absolute top-0', OUT_RIGHT)}
        />
      )}
    </div>
  );
}
