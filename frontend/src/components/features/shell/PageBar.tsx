import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { useCompact } from '../../../state/compact';
import { DecodedTitle } from '../../molecules/DecodedTitle';

export interface PageBarProps {
  /** Page title, rendered as the page's `h1`. */
  title?: string;
  /** Back target; first-level pages go home. */
  to?: string;
  /**
   * Replaces the decoded title in the centre column (e.g. the deck editor's name input); the page
   * then renders its own (visually hidden) `h1`. Pinned bars keep the title at the left edge and
   * put `center` in the middle (the training board's deck select).
   */
  center?: ReactNode;
  /** Page-specific controls, right-aligned. */
  children?: ReactNode;
  /**
   * Pinned in place of the app header (game shell): always the full-bleed header look at the very
   * top, 56px high, no pill state and no morph.
   */
  pinned?: boolean;
}

/**
 * Sticky page bar below the app header: back button, page title, page actions. At the top it is a
 * floating glass pill in the content column; once the page scrolls (the header is then off-screen)
 * it morphs into a full-bleed bar with the header's look, and back on return. "Scrolled" comes
 * from an IntersectionObserver on a zero-height sentinel above the bar (one boolean, no scroll
 * listener); the morph itself is CSS transitions keyed on `data-scrolled` and is layout-neutral:
 * the sticky wrapper is always 56px (`h-14`), the pill moves by transform (`translate-y-3` → 0) and
 * only changes its own width/radius, so document height never changes and the sentinel cannot
 * oscillate. The wrapper is click-through; the 12px under the stuck bar is transparent. ADR-021 notes this
 * sticky bar as the one accepted glass overlap.
 */
export function PageBar({ title, to = '/', center, children, pinned = false }: PageBarProps) {
  const navigate = useNavigate();
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || pinned) return;
    // -1px top margin: the sentinel counts as gone only once it is fully above the viewport, so
    // sub-pixel scroll positions cannot toggle it back and forth.
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry!.isIntersecting), {
      rootMargin: '-1px 0px 0px 0px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pinned]);

  // Compact landscape (ADR-041): a pinned bar hides above the viewport behind a small handle; a
  // tap or a swipe down on the handle shows it, a tap elsewhere or a swipe up hides it again.
  const collapsible = useCompact() && pinned;
  const [revealed, setRevealed] = useState(false);
  const swipeStart = useRef<number | null>(null);
  const swiped = useRef(false);
  useEffect(() => {
    if (!collapsible || !revealed) return;
    const onDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Element | null;
      // Inside the bar or one of its popovers (deck dropdown) counts as "inside".
      if (target?.closest('nav[aria-label="Page"], [data-floating-ui-portal]')) return;
      setRevealed(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [collapsible, revealed]);
  // React bubbles portal events through the React tree: the deck dropdown's list (a Floating UI
  // portal rendered from `center`) would otherwise count as a swipe on the bar — scrolling the
  // list by touch hid the bar (and captured the pointer). Only the bar's own DOM swipes.
  const ownTarget = (event: PointerEvent<HTMLElement>) =>
    event.target instanceof Node && event.currentTarget.contains(event.target);
  const swipe = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!ownTarget(event)) return;
      swipeStart.current = event.clientY;
      swiped.current = false;
      // Keep receiving the moves when the finger leaves the 16 px handle / the hidden bar.
      if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!collapsible || swipeStart.current === null) return;
      const dy = event.clientY - swipeStart.current;
      if (Math.abs(dy) < 20) return;
      setRevealed(dy > 0);
      swiped.current = true;
      swipeStart.current = null;
    },
    onPointerUp: () => {
      swipeStart.current = null;
    },
  };

  const morph = 'duration-300 ease-out motion-reduce:transition-none';
  return (
    <>
      {/* 1px tall, pulled back by -1px margin: adds no height. */}
      <div ref={sentinel} aria-hidden className="-mb-px h-px" />
      <nav
        aria-label="Page"
        data-scrolled={pinned || scrolled}
        data-pinned={pinned}
        data-compact={collapsible || undefined}
        data-revealed={collapsible ? revealed : undefined}
        {...(collapsible ? swipe : {})}
        className={[
          'group pointer-events-none sticky top-0 z-20 h-14 data-[pinned=true]:h-[calc(3.5rem+env(safe-area-inset-top))]',
          // compact: out of the flow, above the viewport until revealed; z above board-scoped
          // dialog overlays (z-50), so handle and bar stay usable while one is open
          'data-[compact=true]:fixed data-[compact=true]:inset-x-0 data-[compact=true]:z-[55] data-[compact=true]:-translate-y-full data-[compact=true]:transition-transform data-[compact=true]:duration-200 data-[revealed=true]:translate-y-0',
        ].join(' ')}
      >
        {collapsible && (
          <button
            type="button"
            aria-label={revealed ? 'Hide page bar' : 'Show page bar'}
            aria-expanded={revealed}
            data-testid="page-bar-handle"
            onClick={() => {
              if (!swiped.current) setRevealed(!revealed);
              swiped.current = false;
            }}
            className="pointer-events-auto absolute top-full left-1/2 grid h-4 w-14 -translate-x-1/2 touch-none place-items-center rounded-b-lg border border-t-0 border-[color:var(--glass-border)] bg-[#0b1220]/70 bg-[image:var(--glass-gradient)]"
          >
            <span aria-hidden className="h-1 w-6 rounded-full bg-white/60" />
          </button>
        )}
        <GlassPanel
          glare={false}
          className={[
            'pointer-events-auto mx-auto h-11 w-[calc(100%_-_2rem)] max-w-[46rem] translate-y-3 rounded-full',
            `transition-[translate,width,max-width,border-radius] ${morph}`,
            // full-bleed: the header's look (bottom border only, same drop shadow)
            'group-data-[scrolled=true]:w-full group-data-[scrolled=true]:max-w-full group-data-[scrolled=true]:translate-y-0 group-data-[scrolled=true]:rounded-none',
            'group-data-[scrolled=true]:border-0 group-data-[scrolled=true]:border-b group-data-[scrolled=true]:border-[color:var(--glass-border)] group-data-[scrolled=true]:dark:border-[color:var(--glass-border)]',
            'group-data-[scrolled=true]:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] group-data-[scrolled=true]:dark:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]',
            // pinned (game shell): the app header's place and height, no morph
            pinned && 'h-full pt-[env(safe-area-inset-top)] transition-none',
          ].join(' ')}
        >
          <div
            className={[
              `mx-auto grid h-full w-full grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-3 px-3 transition-[padding] group-data-[scrolled=true]:px-4 ${morph}`,
              // Pinned (game shell, human 2026-10-24): full width — back + title at the left edge,
              // `center` in the middle, the actions at the right edge.
              pinned ? 'max-w-none' : 'max-w-screen-md',
            ].join(' ')}
          >
            <div className="flex min-w-0 items-center gap-3 justify-self-start">
              <GlassButton
                blur={false}
                size="icon"
                aria-label="Back"
                className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
                onClick={() => void navigate(to)}
              >
                <FontAwesomeIcon icon={faArrowLeft} />
              </GlassButton>
              {pinned && title && (
                <h1 className="relative min-w-0 truncate text-lg font-semibold">
                  <DecodedTitle key={title} text={title} />
                </h1>
              )}
            </div>
            {/* Three columns, the outer two share the free space equally: the title (or `center`)
                is centred between back button and actions and truncates when space runs out. */}
            {center !== undefined ? (
              <div className="flex min-w-0 justify-center">{center}</div>
            ) : title && !pinned ? (
              <h1 className="relative min-w-0 text-center text-lg font-semibold">
                {/* Decodes Digicode → League Spartan on every new title (remount via key). */}
                <DecodedTitle key={title} text={title} />
              </h1>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2 justify-self-end">{children}</div>
          </div>
        </GlassPanel>
      </nav>
    </>
  );
}
