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
} from '../../../state/detailsSplitStore';
import { FRAME, SplitFrame, type SplitFrameHandle } from './SplitFrame';

const KEY_STEP = 2;

/**
 * Desktop card details split (divergence #12): image box on top, details box below, a draggable
 * separator between them, all inside the 5px glass `SplitFrame`. The image share lives in
 * `detailsSplitStore`; during a drag it is written only as `--split` on the root and into the
 * frame geometry via refs, and committed to the store (one React render) on pointer up. Reads no
 * selection state: `top`/`bottom` come from the details panel.
 */
export function SplitColumn({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  const split = useSyncExternalStore(detailsSplitStore.subscribe, detailsSplitStore.getSnapshot);
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<SplitFrameHandle>(null);
  const drag = useRef<{ offset: number; live: number } | null>(null);

  const showLive = (percent: number) => {
    rootRef.current?.style.setProperty('--split', String(percent));
    frameRef.current?.setLiveSplit(percent);
  };

  const commit = (percent: number) => {
    const next = clampSplit(percent);
    showLive(next);
    detailsSplitStore.set(next);
  };

  /** Inner rect of the root: minus the frame band top/bottom and the separator line. */
  const inner = () => {
    const rect = rootRef.current!.getBoundingClientRect();
    return { top: rect.top + FRAME, height: Math.max(1, rect.height - 3 * FRAME) };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !rootRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { top: innerTop, height } = inner();
    const centre = innerTop + (height * split) / 100 + FRAME / 2;
    drag.current = { offset: event.clientY - centre, live: split };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { top: innerTop, height } = inner();
    const y = event.clientY - drag.current.offset - FRAME / 2 - innerTop;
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
    <div
      ref={rootRef}
      // One custom property on the container (not on a card); a drag overrides it via the ref.
      style={{ '--split': String(split) } as CSSProperties}
      className="relative flex h-full flex-col p-[5px]"
    >
      <SplitFrame ref={frameRef} split={split} />
      <div
        data-testid="details-image-box"
        className="relative flex min-h-0 items-center justify-center overflow-hidden p-1 [flex:0_0_calc((100%_-_5px)_*_var(--split)_/_100)]"
      >
        {top}
      </div>
      <div className="relative z-10 h-[5px] shrink-0">
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-valuenow={split}
          aria-valuemin={SPLIT_MIN}
          aria-valuemax={SPLIT_MAX}
          aria-label="Resize image and details"
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onKeyDown}
          className="absolute inset-x-0 -top-[5px] -bottom-[5px] cursor-row-resize touch-none outline-none focus-visible:bg-sky-300/20"
        />
      </div>
      <div
        data-testid="details-text-box"
        className="scrollbar-none relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto pt-2"
      >
        {bottom}
      </div>
    </div>
  );
}
