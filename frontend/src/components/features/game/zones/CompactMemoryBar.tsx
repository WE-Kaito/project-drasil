import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { memoryOf } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { useGameRelay, useGameSession } from '../useGameRelay';

/** Top to bottom: the opponent's 10 … 1 (negative), 0, the own 1 … 10. */
const VALUES = Array.from({ length: 21 }, (_, i) => i - 10);

/** How long a released pointer waits for the memory to change before it goes back (ms). */
const HOLD_MS = 1500;

/** Arrow keys move the pointer the way they point (own values lie below 0). */
const KEY_STEP: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

const sideOf = (v: number) => (v > 0 ? 'mine' : v === 0 ? 'zero' : 'theirs');

/** A value's place on the column, 0 (top) … 1 (bottom): the middle of its row. */
const placeOf = (v: number) => (v + 10.5) / VALUES.length;
const valueAt = (place: number) => Math.round(place * VALUES.length - 10.5);
const clampPlace = (place: number) => Math.min(placeOf(10), Math.max(placeOf(-10), place));

/** The side colours of the normal bar (`MemoryBar`): text `--mem-c`, glow `--mem-ds`. */
const SIDE_COLORS =
  'data-[side=mine]:[--mem-c:rgb(0,160,255)] data-[side=mine]:[--mem-ds:rgb(29,159,221)] data-[side=zero]:[--mem-c:rgb(161,74,255)] data-[side=zero]:[--mem-ds:rgb(191,159,255)] data-[side=theirs]:[--mem-c:rgb(255,94,112)] data-[side=theirs]:[--mem-ds:rgb(255,81,118)]';

/** The knob's outline, 22 × 18 px: a soft tip on the left, round corners on the right. */
const KNOB =
  'M1.5 7.8 L6 2.5 Q7.5 0.75 9.8 0.75 H16.5 A4.75 4.75 0 0 1 21.25 5.5 V12.5 A4.75 4.75 0 0 1 16.5 17.25 H9.8 Q7.5 17.25 6 15.5 L1.5 10.2 Q0.5 9 1.5 7.8 Z';

/** Everything but the knob (even-odd), so its shadow does not darken the glass. */
const AROUND_KNOB = `M-8 -8 H30 V28 H-8 Z ${KNOB}`;

/**
 * The pointer's look (human 2026-12-25): a small see-through knob of the app's blue-grey glass, the
 * same at every value (only the numbers carry the side colours): `--glass-gradient` over
 * `--glass-tint-knob`, the glass tiles' luminous inner edge and the `--glass-border` line. No filter
 * and no backdrop blur, so a drag stays cheap to paint. Spectators see it without the grip.
 */
function PointerKnob() {
  return (
    <>
      <span
        data-testid="memory-knob-glass"
        style={{ clipPath: `path('${KNOB}')` }}
        className="absolute inset-0 bg-(--glass-tint-knob) bg-(image:--glass-gradient)"
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 22 18"
        fill="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <defs>
          <linearGradient id="memory-knob-shine" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="white" stopOpacity="0.5" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <clipPath id="memory-knob-inside">
            <path d={KNOB} />
          </clipPath>
          <clipPath id="memory-knob-around">
            <path d={AROUND_KNOB} clipRule="evenodd" />
          </clipPath>
        </defs>
        {/* soft shadow around and underneath */}
        <g clipPath="url(#memory-knob-around)" fill="black" stroke="black" strokeLinejoin="round">
          <path d={KNOB} transform="translate(0 2)" strokeWidth="4" opacity="0.25" />
          <path d={KNOB} transform="translate(0 1)" strokeWidth="1.5" opacity="0.4" />
        </g>
        {/* the luminous inner edge */}
        <g clipPath="url(#memory-knob-inside)" className="stroke-[rgb(148,224,255)]">
          <path d={KNOB} strokeWidth="6" opacity="0.12" />
          <path d={KNOB} strokeWidth="2.5" opacity="0.4" />
        </g>
        <path
          d={KNOB}
          strokeWidth="0.75"
          className="stroke-(--glass-border) group-focus-visible/pointer:stroke-sky-300 group-focus-visible/pointer:stroke-2"
        />
        {/* highlight along the top edge */}
        <path
          d="M4.8 6 L7 3.4 Q8.2 2 10 2 H16.4 A3.5 3.5 0 0 1 19.9 5.5 V6 Q12 7.6 4.8 6 Z"
          fill="url(#memory-knob-shine)"
        />
        <path
          d="M9.5 6 V12 M12.5 6 V12 M15.5 6 V12"
          strokeWidth="1.25"
          strokeLinecap="round"
          className="stroke-white/75 group-aria-disabled/pointer:hidden"
        />
      </svg>
    </>
  );
}

/**
 * Compact landscape only (human 2026-12-25; before: the honeycomb of #140): the memory as a column
 * of 21 small numbers in the board's left side column, the opponent's 10 at the top, 0 in the
 * middle, the own 10 at the bottom. Like the normal bar the numbers between 0 and the current
 * memory light up in the side's colour, the current one brightest. The numbers take no taps: the
 * pointer right of them sets the memory. It follows the finger, marks the number it would snap to
 * and sends one `setMemory` on release, only for another value than the current memory. While it is
 * dragged, the target number is framed in the column in its side colour; the lit numbers stay the
 * current memory's.
 *
 * The numbers always show the store's memory (no prediction). Only the pointer is local: while it
 * is dragged, and after a release until the memory changes (or `HOLD_MS` passed), so it does not
 * jump back while the server's echo is on its way. A move writes only the CSS variable
 * `--mem-drag` on the pointer; React commits when the number to snap to changes.
 *
 * The overlay lets pointers through to the table under it; only the pointer's 40 × 44 px box takes
 * them. It is larger than the drawn 22 × 18 px knob, mostly to the left over the numbers, so it stays
 * clear of the security cards. At both ends the box stays inside the column while the knob keeps to
 * its number.
 */
export function CompactMemoryBar() {
  const memory = useGameStore((s) => memoryOf(s.game, s.seat));
  const seat = useGameStore((s) => s.seat);
  // Spectators (ADR-081) read the gauge; the pointer cannot be moved.
  const spectator = useGameSession((s) => s.spectator);
  const { sendAction } = useGameRelay();
  /** The number a running drag would snap to; null: no drag. */
  const [aim, setAim] = useState<number | null>(null);
  /** The value sent last and the memory it was sent at. */
  const [held, setHeld] = useState<{ value: number; from: number } | null>(null);
  const grab = useRef<{ id: number; y: number; value: number; height: number } | null>(null);

  // The memory changed (the echo or another action): the pointer follows the store again.
  if (held && held.from !== memory) setHeld(null);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setHeld(null), HOLD_MS);
    return () => clearTimeout(timer);
  }, [held]);

  const resting = held?.value ?? memory;
  const shown = aim ?? resting;

  const send = (value: number) => {
    if (value === memory) return;
    setHeld({ value, from: memory });
    sendAction({ type: 'setMemory', seat, value });
  };

  const placeUnder = (event: PointerEvent, from: NonNullable<typeof grab.current>) =>
    clampPlace(placeOf(from.value) + (event.clientY - from.y) / from.height);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (spectator || grab.current || event.button !== 0) return;
    const height = event.currentTarget.parentElement?.clientHeight;
    if (!height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { id: event.pointerId, y: event.clientY, value: resting, height };
    setAim(resting);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (grab.current?.id !== event.pointerId) return;
    const place = placeUnder(event, grab.current);
    event.currentTarget.style.setProperty('--mem-drag', String(place));
    setAim(valueAt(place));
  };

  /** Ends the drag; returns its start, or null when this pointer drags nothing. */
  const release = (event: PointerEvent<HTMLDivElement>) => {
    const from = grab.current;
    if (from?.id !== event.pointerId) return null;
    grab.current = null;
    event.currentTarget.style.removeProperty('--mem-drag');
    setAim(null);
    return from;
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const from = release(event);
    if (!from) return;
    const value = valueAt(placeUnder(event, from));
    // Back where it was grabbed (or only tapped): nothing was set, even if the memory changed
    // under the finger meanwhile.
    if (value !== from.value) send(value);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = KEY_STEP[event.key];
    if (!step || spectator || aim !== null) return;
    event.preventDefault();
    send(Math.min(10, Math.max(-10, resting + step)));
  };

  return (
    <div
      role="group"
      aria-label="Memory"
      className="pointer-events-none absolute inset-y-0 left-0 z-30 w-(--table-side) [container-type:size]"
    >
      <div
        aria-hidden="true"
        className="grid h-full w-6 grid-rows-[repeat(21,minmax(0,1fr))] bg-[linear-gradient(to_right,rgba(0,0,0,0)_0%,var(--mem-column)_15%,var(--mem-column)_85%,rgba(0,0,0,0)_100%)]"
      >
        {VALUES.map((v) => (
          <span
            key={v}
            data-memory-value={v}
            data-side={sideOf(v)}
            data-lit={v > 0 ? v <= memory : v === 0 ? memory === 0 : v >= memory}
            data-current={v === memory}
            data-aim={v === aim}
            className={`${SIDE_COLORS} grid place-items-center text-[13px] leading-none font-semibold text-white/65 tabular-nums select-none data-[aim=true]:rounded-md data-[aim=true]:bg-(--mem-ds)/25 data-[aim=true]:text-(--mem-c) data-[aim=true]:shadow-[inset_0_0_0_1.5px_var(--mem-c)] data-[current=true]:text-[17px] data-[current=true]:font-bold data-[lit=true]:text-(--mem-c) data-[lit=true]:[text-shadow:0_0_5px_var(--mem-ds)] data-[current=true]:[text-shadow:0_0_7px_var(--mem-ds),0_0_14px_var(--mem-ds)]`}
          >
            {Math.abs(v)}
          </span>
        ))}
      </div>
      <div
        style={{ '--mem-at': placeOf(resting) } as CSSProperties}
        role="slider"
        aria-label="Memory"
        aria-orientation="vertical"
        aria-valuemin={-10}
        aria-valuemax={10}
        aria-valuenow={shown}
        aria-valuetext={
          shown === 0 ? '0' : `${Math.abs(shown)}, ${shown > 0 ? 'your' : "opponent's"} side`
        }
        aria-disabled={spectator}
        tabIndex={spectator ? -1 : 0}
        data-dragging={aim !== null}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={onKeyDown}
        className="group/pointer pointer-events-auto absolute top-0 left-2 h-11 w-10 translate-y-(--mem-box) cursor-grab touch-none outline-none select-none [--mem-box:clamp(0px,var(--mem-y)-22px,100cqh-44px)] [--mem-y:calc(var(--mem-drag,var(--mem-at))*100cqh)] [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] not-data-[dragging=true]:transition-[translate] not-data-[dragging=true]:duration-150 aria-disabled:pointer-events-none data-[dragging=true]:cursor-grabbing"
      >
        {/* Drawn pointer: the tip at the number, the grip under the thumb. */}
        <span
          data-testid="memory-pointer"
          className="absolute top-0 left-[14px] block h-[18px] w-[22px] translate-y-[calc(var(--mem-y)-var(--mem-box)-9px)] group-not-data-[dragging=true]/pointer:transition-[translate] group-not-data-[dragging=true]/pointer:duration-150"
        >
          <PointerKnob />
        </span>
      </div>
    </div>
  );
}
