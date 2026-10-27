import {
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  clampSplit,
  detailsSplitStore,
  SPLIT_MAX,
  SPLIT_MIN,
  type SplitStore,
} from '../../../state/detailsSplitStore';
import { cn } from '@/lib/utils';
import { GlassWindow, GlassWindowPane } from '../../organisms/GlassWindow';

const KEY_STEP = 2;
const DETAILS_TEST_IDS = {
  window: 'details-window',
  top: 'details-image-box',
  bottom: 'details-text-box',
};
/** Frame-coloured gap between the image and details panes; the separator handle sits in it. */
const GAP = 6;

/**
 * Desktop split column (divergence #12, ADR-033): ONE title-less `GlassWindow` frame whose client
 * area holds the upper pane and the lower pane, separated by a 6px band of the frame itself that
 * is the draggable separator, so both read as one connected window. Used by the card details
 * (image / details text, defaults) and the game page's log / chat column (`store`, test ids and
 * label passed in). The upper share lives in `store` (persisted per column); during a drag it is
 * written only as `--split` on the root via the ref and committed to the store (one React
 * render) on pointer up. Reads no selection state: `top`/`bottom` come from the owner.
 */
export function SplitColumn({
  top,
  bottom,
  store = detailsSplitStore,
  testIds = DETAILS_TEST_IDS,
  separatorLabel = 'Resize image and details',
  topClassName = 'flex min-h-0 items-center justify-center p-1',
  bottomClassName = 'scrollbar-none min-h-0 flex-1 overflow-x-hidden overflow-y-auto pt-2',
}: {
  top: ReactNode;
  bottom: ReactNode;
  store?: SplitStore;
  testIds?: { window: string; top: string; bottom: string };
  separatorLabel?: string;
  /** Upper pane classes (its height is the split share, always added). */
  topClassName?: string;
  /** Lower pane classes (it takes the rest). */
  bottomClassName?: string;
}) {
  const split = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ offset: number; live: number } | null>(null);

  const showLive = (percent: number) => {
    rootRef.current?.style.setProperty('--split', String(percent));
  };

  const commit = (percent: number) => {
    const next = clampSplit(percent);
    showLive(next);
    store.set(next);
  };

  /** Height shared by the two windows: the root minus the separator gap. */
  const inner = () => {
    const rect = rootRef.current!.getBoundingClientRect();
    return { top: rect.top, height: Math.max(1, rect.height - GAP) };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !rootRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { top: innerTop, height } = inner();
    const centre = innerTop + (height * split) / 100 + GAP / 2;
    drag.current = { offset: event.clientY - centre, live: split };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { top: innerTop, height } = inner();
    const y = event.clientY - drag.current.offset - GAP / 2 - innerTop;
    const percent = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, (y / height) * 100));
    drag.current.live = percent;
    showLive(percent);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const { live } = drag.current;
    drag.current = null;
    commit(live);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === 'ArrowUp'
        ? split - KEY_STEP
        : event.key === 'ArrowDown'
          ? split + KEY_STEP
          : event.key === 'Home'
            ? SPLIT_MIN
            : event.key === 'End'
              ? SPLIT_MAX
              : null;
    if (next === null) return;
    event.preventDefault();
    commit(next);
  };

  return (
    <GlassWindow data-testid={testIds.window} client={false} className="h-full">
      <div
        ref={rootRef}
        // One custom property on the container (not on a card); a drag overrides it via the ref.
        style={{ '--split': String(split) } as CSSProperties}
        className="relative flex min-h-0 flex-1 flex-col"
      >
        <GlassWindowPane
          data-testid={testIds.top}
          className={cn(topClassName, '[flex:0_0_calc((100%_-_6px)_*_var(--split)_/_100)]')}
        >
          {top}
        </GlassWindowPane>
        <div className="relative z-10 h-[6px] shrink-0">
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-valuenow={split}
            aria-valuemin={SPLIT_MIN}
            aria-valuemax={SPLIT_MAX}
            aria-label={separatorLabel}
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onKeyDown={onKeyDown}
            className="absolute inset-x-0 -top-[5px] -bottom-[5px] cursor-row-resize touch-none rounded-sm outline-none focus-visible:bg-sky-300/20"
          />
        </div>
        <GlassWindowPane data-testid={testIds.bottom} className={bottomClassName}>
          {bottom}
        </GlassWindowPane>
      </div>
    </GlassWindow>
  );
}
