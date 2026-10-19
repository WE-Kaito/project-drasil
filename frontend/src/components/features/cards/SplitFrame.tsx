import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';

/** Frame band and separator line thickness in px. */
export const FRAME = 5;

/** Rounded rect as an SVG subpath; the radius is clamped to half the shorter side. */
function roundedRect(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  return (
    `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
    `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  );
}

export interface FrameGeometry {
  /** CSS `url(...)` value: data-URI SVG, white even-odd band (outer rect minus both holes). */
  mask: string;
  /** Outer rect and both holes, for the 1px edge strokes. */
  stroke: string;
}

/**
 * Geometry of the split frame for a `w`×`h` column with the image box taking `split` percent of
 * the inner height: outer rounded rect (radius 5% of the width) minus the image hole above and the
 * details hole below the separator line. The holes are rounded on all four corners, so the
 * separator joins the outer ring with concave fillets. Pure.
 */
export function frameGeometry(w: number, h: number, split: number): FrameGeometry {
  const R = 0.05 * w;
  const r = Math.max(R - FRAME, 2);
  const splitY = FRAME + ((h - 2 * FRAME - FRAME) * split) / 100 + FRAME / 2;
  const holeW = Math.max(0, w - 2 * FRAME);
  const imageHole = roundedRect(FRAME, FRAME, holeW, Math.max(0, splitY - FRAME / 2 - FRAME), r);
  const detailsTop = splitY + FRAME / 2;
  const detailsHole = roundedRect(FRAME, detailsTop, holeW, Math.max(0, h - FRAME - detailsTop), r);
  const band = `${roundedRect(0, 0, w, h, R)}${imageHole}${detailsHole}`;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'` +
    ` preserveAspectRatio='none'><path fill='white' fill-rule='evenodd' d='${band}'/></svg>`;
  return {
    mask: `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`,
    // outer edge 0.5px inside so the 1px stroke stays crisp and unclipped
    stroke: `${roundedRect(0.5, 0.5, Math.max(0, w - 1), Math.max(0, h - 1), R - 0.5)}${imageHole}${detailsHole}`,
  };
}

export interface SplitFrameHandle {
  /** Live split during a drag: rewrites mask and strokes, no React render. */
  setLiveSplit(split: number): void;
}

/**
 * 5px glass frame of the desktop card details split column (ADR-032): one masked glass element
 * (the only blur layer) plus a stroke-only SVG for the 1px edges. Absolutely fills its positioned
 * parent and never takes pointer events. Geometry is written to the DOM via refs on resize and on
 * `setLiveSplit`; React re-renders it only when the committed `split` changes.
 */
export function SplitFrame({ split, ref }: { split: number; ref?: Ref<SplitFrameHandle> }) {
  const glassRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const splitRef = useRef(split);

  const apply = () => {
    const glass = glassRef.current;
    const path = pathRef.current;
    if (!glass || !path) return;
    const w = glass.offsetWidth;
    const h = glass.offsetHeight;
    if (w === 0 || h === 0) return;
    const { mask, stroke } = frameGeometry(w, h, splitRef.current);
    glass.style.setProperty('--frame-mask', mask);
    path.setAttribute('d', stroke);
  };

  useImperativeHandle(ref, () => ({
    setLiveSplit(next: number) {
      splitRef.current = next;
      apply();
    },
  }));

  useLayoutEffect(() => {
    splitRef.current = split;
    apply();
  });

  useLayoutEffect(() => {
    const glass = glassRef.current;
    if (!glass) return;
    const observer = new ResizeObserver(() => apply());
    observer.observe(glass);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        ref={glassRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[color:rgba(87,171,255,0.22)] bg-[image:var(--glass-gradient)] saturate-[var(--glass-saturate)] backdrop-blur-[var(--glass-blur)] [mask-image:var(--frame-mask)] [mask-size:100%_100%] [-webkit-mask-image:var(--frame-mask)] [-webkit-mask-size:100%_100%]"
      />
      <svg
        aria-hidden="true"
        width="100%"
        height="100%"
        className="pointer-events-none absolute inset-0 overflow-visible"
      >
        <path ref={pathRef} fill="none" stroke="var(--glass-border)" strokeWidth={1} />
      </svg>
    </>
  );
}
