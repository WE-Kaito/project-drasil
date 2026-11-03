import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { GlassButton } from './GlassButton';
import { sheetKeyDown, useSheetFocus } from './sheetFocus';

/** A vertical move of at least this many px (in the drag's direction) starts a drag. */
const DRAG_START = 8;
/** Released after this many px towards the target, the drawer snaps there. */
const COMMIT = 100;
/** …or after a fling: at least this fast (px/ms) over the last `FLING_WINDOW` ms … */
const FLING_SPEED = 0.5;
const FLING_WINDOW = 80;
/** … and at least this far. */
const FLING_MIN = 24;

/** The panel's closed offset while dragging (keyboard closed; the class adds `--kb` too). */
const closedY = (panel: HTMLElement) => panel.offsetHeight + 64;

/** Follows the finger: an inline `translate` with the transition off (`data-dragging`). */
function follow(panel: HTMLElement, y: number) {
  panel.dataset.dragging = 'true';
  panel.style.translate = `0 ${Math.min(closedY(panel), Math.max(0, y))}px`;
}

/** Hands the position back to the classes (one frame later, after the open state committed). */
function release(panel: HTMLElement) {
  requestAnimationFrame(() => {
    panel.style.translate = '';
    delete panel.dataset.dragging;
  });
}

interface Sample {
  y: number;
  t: number;
}

/**
 * A vertical drag of the drawer panel, 1:1 under the pointer, with direct style writes (no React
 * state per move). `open`: from a handle, upwards, the panel's top edge under the finger; `close`:
 * from the panel's grab area, downwards, the panel moved by the drag distance. On release it
 * commits past `COMMIT` px or on a fling, else springs back. Spread onto a `touch-none` element.
 */
export function useDrawerDrag(
  panelRef: RefObject<HTMLDivElement | null>,
  direction: 'open' | 'close',
  onCommit: () => void,
) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const samples = useRef<Sample[]>([]);
  const sign = direction === 'open' ? -1 : 1;

  const record = (event: PointerEvent<HTMLElement>) => {
    const list = samples.current;
    list.push({ y: event.clientY, t: event.timeStamp });
    while (list.length > 2 && event.timeStamp - list[0]!.t > FLING_WINDOW) list.shift();
  };
  /** px/ms towards the target over the recent samples. */
  const speed = () => {
    const list = samples.current;
    const first = list[0];
    const last = list.at(-1);
    if (!first || !last || last.t <= first.t) return 0;
    return ((last.y - first.y) * sign) / (last.t - first.t);
  };
  const cancel = () => {
    start.current = null;
    if (dragging.current && panelRef.current) release(panelRef.current);
    dragging.current = false;
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      start.current = { x: event.clientX, y: event.clientY };
      dragging.current = false;
      samples.current = [{ y: event.clientY, t: event.timeStamp }];
      // Keep the moves when a quick drag leaves the handle / grab area before it counts as one.
      // Not from a button inside the grab area (the close button): its click needs the target.
      const target = event.target instanceof Element ? event.target : null;
      if (direction === 'open' || !target?.closest('button'))
        event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const s = start.current;
      const panel = panelRef.current;
      if (!s || !panel) return;
      const dy = event.clientY - s.y;
      if (!dragging.current) {
        if (dy * sign < DRAG_START || Math.abs(dy) < Math.abs(event.clientX - s.x)) return;
        dragging.current = true;
        if (!event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.setPointerCapture(event.pointerId);
      }
      record(event);
      follow(panel, direction === 'open' ? event.clientY - panel.offsetTop : dy);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const s = start.current;
      const panel = panelRef.current;
      if (!s || !dragging.current || !panel) return cancel();
      record(event);
      const distance = (event.clientY - s.y) * sign;
      const fling = speed() >= FLING_SPEED && distance >= FLING_MIN;
      start.current = null;
      dragging.current = false;
      if (distance >= COMMIT || fling) onCommit();
      release(panel);
    },
    onPointerCancel: cancel,
    onLostPointerCapture: () => {
      if (dragging.current) cancel();
    },
  };
}

export interface GlassDrawerProps {
  open: boolean;
  /** Escape, a tap on the backdrop, the close button, a drag down on the grab area. */
  onClose: () => void;
  /** Id of the element naming the drawer (inside `header`). */
  labelledBy: string;
  /** The panel element; a handle elsewhere drags it open (`useDrawerDrag(…, 'open', …)`). */
  panelRef?: RefObject<HTMLDivElement | null>;
  /** Left side of the top row; the close button stays right. */
  header?: ReactNode;
  className?: string;
  'data-testid'?: string;
  /** The scrolling content below the top row (fills it; scrolls itself). */
  children: ReactNode;
  /** Pinned under the content (e.g. an input row); never shrinks or scrolls away. */
  footer?: ReactNode;
}

/**
 * Bottom drawer (compact landscape, human 2026-10-30, 2): slides up from the bottom edge
 * (transform only, CSS transition) and covers the screen up to a 3.75 rem strip of the board at
 * the top (the page bar's side tab stays free), inside the safe-area insets. Opened only by a
 * drag from a handle (`useDrawerDrag`), which moves the panel 1:1 under the finger. Modal like
 * `GlassSheet`: dimmed backdrop (no blur, the drawer is the one glass layer), focus moves in
 * (`data-autofocus` first) and is trapped, Escape / backdrop / close button / a drag down on the
 * grab area (grip + title row) call `onClose`, focus returns on close. Stays mounted while closed
 * (`inert`, slid out). The on-screen keyboard lifts the panel's bottom edge (`--kb`). Dumb: no
 * store hooks.
 */
export function GlassDrawer({
  open,
  onClose,
  labelledBy,
  panelRef,
  header,
  className,
  'data-testid': testId,
  children,
  footer,
}: GlassDrawerProps) {
  const ownRef = useRef<HTMLDivElement>(null);
  const ref = panelRef ?? ownRef;
  useSheetFocus(ref, open);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => sheetKeyDown(event, onClose);
  const drag = useDrawerDrag(ref, 'close', onClose);

  return createPortal(
    <div
      data-open={open}
      inert={!open}
      className="group pointer-events-none fixed inset-0 z-50 data-[open=true]:pointer-events-auto"
    >
      <div
        aria-hidden="true"
        data-testid={testId ? `${testId}-backdrop` : undefined}
        // A click, not a press: closing on pointerdown would let the same tap's click land on the
        // board beneath the closing drawer.
        onClick={onClose}
        // `touch-none`: a swipe on the board strip moves nothing underneath
        className="absolute inset-0 touch-none bg-black/50 opacity-0 transition-opacity duration-300 group-data-[open=true]:opacity-100"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        data-testid={testId}
        onKeyDown={onKeyDown}
        className={cn(
          // Visible viewport (sheetFocus: `--vvt` its top, `--kb` the part of the layout viewport
          // below it, i.e. the on-screen keyboard): flush on its bottom edge, 0.5 rem under its top,
          // so the panel always sits fully above the keyboard and shrinks without a minimum;
          // `justify-end` + `overflow-hidden`: if it ever gets too small, the title row is cut,
          // never the input. Right edge 2 rem in: the page bar's side tab (28 px) stays clear.
          'absolute top-[calc(var(--vvt,0px)+max(0.5rem,env(safe-area-inset-top)))] right-[calc(2rem+env(safe-area-inset-right))] bottom-(--kb,0px) left-[env(safe-area-inset-left)] flex flex-col justify-end overflow-hidden overscroll-none rounded-t-2xl rounded-b-none border border-b-0 border-[color:var(--glass-border)] text-neutral-100',
          'translate-y-[calc(100%+4rem+var(--kb,0px))] transition-[translate] duration-300 ease-out group-data-[open=true]:translate-y-0 data-[dragging=true]:transition-none motion-reduce:transition-none',
          // the dark tint under the blue sheen: on phones (blur 0) the board must not show through the
          // text; transparent on desktop, where the blur does that
          'bg-[color:var(--glass-tint-dark)] bg-[image:var(--glass-gradient)] backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)]',
          'shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_-12px_30px_-12px_rgba(0,0,0,0.7)]',
          className,
        )}
      >
        {/* grab area: grip and title row; a drag down here closes */}
        <div
          data-testid={testId ? `${testId}-grab` : undefined}
          {...drag}
          // shrinks (cut) only when the visible area is smaller than grab area + footer
          className="min-h-0 shrink cursor-grab touch-none overflow-hidden active:cursor-grabbing"
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-white/40"
          />
          <div className="flex h-10 flex-row-reverse items-center justify-between gap-2 px-4">
            <GlassButton
              blur={false}
              size="icon"
              aria-label="Close"
              className="size-8 shrink-0"
              onClick={onClose}
            >
              <FontAwesomeIcon icon={faXmark} />
            </GlassButton>
            <div className="mr-auto min-w-0">{header}</div>
          </div>
        </div>
        {/* Content over footer: the content row may shrink to 0 (it scrolls), the footer never
            does, so the panel's min-content is the footer alone; past that the grab area is cut,
            never the input. */}
        <div className="grid min-h-min flex-1 grid-rows-[minmax(0,1fr)_auto]">
          {/* `contain-size`: the content adds nothing to the min-content height */}
          <div className="flex min-h-0 flex-col contain-size">{children}</div>
          {footer}
        </div>
      </div>
    </div>,
    document.body,
  );
}
