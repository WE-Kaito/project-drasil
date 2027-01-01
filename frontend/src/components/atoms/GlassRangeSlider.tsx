import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { RangeSlider } from '@lightswind/range-slider';

export interface GlassRangeSliderProps {
  value: number;
  onValueChange: (value: number) => void;
  /** Accessible name of the slider thumb (`role="slider"`). */
  label: string;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** Values a pointer catches at when it comes within `snapWithin` of them; keys never do. */
  snapPoints?: readonly number[];
  snapWithin?: number;
  className?: string;
  'data-testid'?: string;
}

/** A new array per `sync`: the CLI slider takes its `value` over again when its identity changes. */
const controlled = (value: number, _sync: number) => [value];

/**
 * Lightswind range-slider (single value, `glass` variant) in our look: no backdrop blur of its own
 * (it always sits on a glass pane), a dark recessed track with the glass border, a blue → neon
 * turquoise fill and a glowing light thumb; no ticks, no tooltip (the caller shows the value).
 * The CLI file has no `aria-label` prop and no `aria-disabled`, so both are set on its
 * `role="slider"` thumb here.
 * Snapping is ours too: the CLI slider keeps the raw value it reported, so after a catch the
 * snapped value is handed back to it (`sync`); thumb, `aria-valuenow` and the next key step follow.
 * Dumb: value in, `onValueChange` out.
 */
export function GlassRangeSlider({
  value,
  onValueChange,
  label,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  snapPoints,
  snapWithin = 0,
  className,
  'data-testid': testId,
}: GlassRangeSliderProps) {
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef(false);
  const [sync, setSync] = useState(0);
  useEffect(() => {
    const thumb = root.current?.querySelector('[role="slider"]');
    thumb?.setAttribute('aria-label', label);
    thumb?.setAttribute('aria-disabled', String(!!disabled));
  }, [label, disabled]);

  const change = (raw: number) => {
    const snap = pointer.current
      ? snapPoints?.find((point) => Math.abs(point - raw) <= snapWithin)
      : undefined;
    if (snap !== undefined && snap !== raw) setSync((n) => n + 1);
    onValueChange(snap ?? raw);
  };
  const release = () => {
    pointer.current = false;
  };

  return (
    <div
      ref={root}
      data-testid={testId}
      data-value={value}
      onPointerDownCapture={() => {
        pointer.current = true;
      }}
      onPointerUp={release}
      onPointerCancel={release}
      className={cn('w-full', className)}
    >
      <RangeSlider
        value={snapPoints ? controlled(value, sync) : value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(v) => change(Array.isArray(v) ? (v[0] ?? min) : v)}
        variant="glass"
        size="sm"
        showTicks={false}
        showTooltip="never"
        trackClassName="h-7 sm:h-7 rounded-full backdrop-blur-none border-[color:var(--glass-border)] dark:border-[color:var(--glass-border)] bg-black/30 dark:bg-black/30 shadow-[inset_0_1px_4px_rgba(0,0,0,0.45)]"
        rangeClassName="backdrop-blur-none bg-[image:linear-gradient(90deg,rgba(87,171,255,0.35),rgba(63,245,255,0.5))]!"
        thumbClassName="bg-sky-50 dark:bg-sky-50 shadow-[0_0_8px_rgba(63,245,255,0.8)] focus-visible:ring-2 focus-visible:ring-sky-300"
      />
    </div>
  );
}
