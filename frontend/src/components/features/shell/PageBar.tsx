import { faArrowLeft, faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { useNavigate } from 'react-router';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { useCompact } from '../../../state/compact';
import { DecodedTitle } from '../../molecules/DecodedTitle';
import { FriendsButton } from '../friends/FriendsButton';

export interface PageBarProps {
  /** Page title, rendered as the page's `h1`. */
  title?: string;
  /** Back target; first-level pages go home. */
  to?: string;
  /** Replaces the back navigation (a view switch on the same route: the custom card editor). */
  onBack?: () => void;
  /**
   * Replaces the decoded title in the centre column (e.g. the deck editor's name input); the page
   * then renders its own (visually hidden) `h1`. Pinned bars keep the title at the left edge and
   * put `center` in the middle (the training board's deck button).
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
 * The side tab's left edge (human 2026-10-30, 3): a soft glass border (`--glass-border`) plus a
 * faint vertical highlight, so the edge reads clean against the board. Only the left side; the
 * surface itself stays the bar's (`barSurface`).
 */
const TAB_EDGE =
  'group-data-[scrolled=true]:border-l group-data-[scrolled=true]:border-l-[color:var(--glass-border)] before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-linear-to-b before:from-white/0 before:via-white/35 before:to-white/0';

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
export function PageBar({
  title,
  to = '/',
  onBack,
  center,
  children,
  pinned = false,
}: PageBarProps) {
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

  // Compact landscape (ADR-041, side tab: human 2026-10-30): a pinned bar hides beyond the right
  // edge behind a small pull tab at the top right; a tap or a swipe left on the tab slides it in,
  // a tap elsewhere or a swipe right (on the tab or the bar) slides it out again.
  const collapsible = useCompact() && pinned;
  const [revealed, setRevealed] = useState(false);
  const swipeStart = useRef<number | null>(null);
  const swiped = useRef(false);
  useEffect(() => {
    if (!collapsible || !revealed) return;
    const onDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Element | null;
      // Inside the bar, one of its popovers or a dialog over the page (the playground's deck
      // dialog, backdrop included) counts as "inside".
      if (target?.closest('nav[aria-label="Page"], [data-floating-ui-portal], dialog')) return;
      setRevealed(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [collapsible, revealed]);
  // React bubbles portal events through the React tree: a popover's list (a Floating UI
  // portal rendered from the bar) would otherwise count as a swipe on the bar — scrolling the
  // list by touch hid the bar (and captured the pointer). Only the bar's own DOM swipes.
  const ownTarget = (event: SyntheticEvent<HTMLElement>) =>
    event.target instanceof Node && event.currentTarget.contains(event.target);
  const swipe = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!ownTarget(event)) return;
      swipeStart.current = event.clientX;
      swiped.current = false;
      // Keep receiving the moves when the finger leaves the 28 px tab / the hidden bar.
      if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!collapsible || swipeStart.current === null) return;
      const dx = event.clientX - swipeStart.current;
      if (Math.abs(dx) < 20) return;
      setRevealed(dx < 0);
      swiped.current = true;
      swipeStart.current = null;
    },
    onPointerUp: () => {
      swipeStart.current = null;
    },
    // A swipe that started on a control of the bar (or on the tab) ends with a click on it, as the
    // pointer is captured: not a press. Keyboard clicks (`detail` 0) always count.
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!swiped.current || event.detail === 0 || !ownTarget(event)) return;
      swiped.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
  };

  const morph = 'duration-300 ease-out motion-reduce:transition-none';
  const barSurface = [
    'pointer-events-auto mx-auto h-11 w-[calc(100%_-_2rem)] max-w-[46rem] translate-y-3 rounded-full',
    `transition-[translate,width,max-width,border-radius] ${morph}`,
    // full-bleed: the header's look (bottom border only, same drop shadow)
    'group-data-[scrolled=true]:w-full group-data-[scrolled=true]:max-w-full group-data-[scrolled=true]:translate-y-0 group-data-[scrolled=true]:rounded-none',
    'group-data-[scrolled=true]:border-0 group-data-[scrolled=true]:border-b group-data-[scrolled=true]:border-[color:var(--glass-border)] group-data-[scrolled=true]:dark:border-[color:var(--glass-border)]',
    'group-data-[scrolled=true]:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] group-data-[scrolled=true]:dark:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]',
    // pinned (game shell): the app header's place and height, no morph
    pinned && 'h-full pt-[env(safe-area-inset-top)] transition-none',
  ]
    .filter(Boolean)
    .join(' ');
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
          // compact: out of the flow, beyond the right edge until revealed (it leaves the tab's
          // 28 px at the left, where the tab then sits); z above board-scoped dialog overlays
          // (z-50), so tab and bar stay usable while one is open; horizontal swipes are ours;
          // `w-auto` beats the shell's `*:w-full`, so left / right set the width
          'data-[compact=true]:fixed data-[compact=true]:right-0 data-[compact=true]:left-7 data-[compact=true]:w-auto data-[compact=true]:z-[55] data-[compact=true]:touch-none data-[compact=true]:translate-x-full data-[compact=true]:transition-transform data-[compact=true]:duration-200 data-[revealed=true]:translate-x-0',
        ].join(' ')}
      >
        {collapsible && (
          // The side tab (human 2026-10-30, 2): the bar's own surface — the same `GlassPanel`
          // classes, height and bottom border, only 28 px wide — hanging on the bar's left edge,
          // so it reads as the visible end of the header (at the screen's right edge while
          // hidden, at its left edge while shown). Beside the bar, never over it: one glass layer.
          <GlassPanel
            glare={false}
            data-testid="page-bar-tab"
            className={`${barSurface} absolute top-0 right-full mx-0 group-data-[scrolled=true]:w-7 group-data-[scrolled=true]:max-w-7 ${TAB_EDGE}`}
          >
            <button
              type="button"
              aria-label={revealed ? 'Hide page bar' : 'Show page bar'}
              aria-expanded={revealed}
              data-testid="page-bar-handle"
              onClick={() => setRevealed(!revealed)}
              className="grid size-full cursor-pointer touch-none place-items-center text-sky-100 outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-inset"
            >
              <FontAwesomeIcon
                icon={revealed ? faChevronRight : faChevronLeft}
                data-testid="page-bar-tab-icon"
                className="text-xs"
              />
            </button>
          </GlassPanel>
        )}
        <GlassPanel glare={false} className={barSurface}>
          <div
            className={[
              // Floating pill: the outer controls sit 3px inside the rounded edge (human 2026-11-08);
              // pinned / scrolled (full-bleed) keep 16px.
              `mx-auto grid h-full w-full grid-cols-[minmax(2.25rem,1fr)_minmax(0,auto)_1fr] items-center gap-3 px-[3px] transition-[padding] group-data-[scrolled=true]:px-4 ${morph}`,
              // Pinned (game shell, human 2026-10-24): full width — back + title at the left edge,
              // `center` in the middle, the actions at the right edge.
              // Phones: tighter, so that back button, `center` and every action still fit (human
              // 2027-01-01: the theme button).
              pinned
                ? 'max-w-none max-sm:gap-1.5 max-sm:group-data-[scrolled=true]:px-2'
                : 'max-w-screen-md',
            ].join(' ')}
          >
            <div
              className={`flex max-w-full min-w-0 items-center gap-3 justify-self-start ${pinned ? 'max-sm:gap-1.5' : ''}`}
            >
              <GlassButton
                blur={false}
                size="icon"
                aria-label="Back"
                className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
                onClick={() => (onBack ? onBack() : void navigate(to))}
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
            <div
              className={`flex items-center gap-2 justify-self-end ${pinned ? 'max-sm:gap-1' : ''}`}
            >
              {/* No admin gavel in the game shell (/playground, /game): admin tools stay in the app
                  header only (human 2026-11-15; before: leftmost here, ADR-083). */}
              {children}
              {/* Game shell (no app header): the header's friends button lives here (ADR-075). */}
              {pinned && (
                <FriendsButton className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9" />
              )}
            </div>
          </div>
        </GlassPanel>
      </nav>
    </>
  );
}
