import type { Indicator } from '@drasil/shared';
import { useEffect, useRef, type RefObject } from 'react';
import { cardRegistry } from '../../state/cardRegistry';

export interface IndicatorLayerProps {
  indicators: readonly Indicator[];
  /** The board element the overlay covers; coordinates are relative to it. */
  containerRef: RefObject<HTMLElement | null>;
  /**
   * Indicators that are already settled (e.g. they came with a snapshot): drawn static, without
   * the meteor run (`data-settled`).
   */
  isSettled?: (indicator: Indicator) => boolean;
}

interface Pt {
  x: number;
  y: number;
}

/** Quadratic-ish Bézier as a cubic: both control points lifted perpendicular to the chord. */
function curve(a: Pt, b: Pt): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const lift = Math.min(160, len * 0.35);
  const nx = (-dy / len) * lift;
  const ny = (dx / len) * lift;
  const c1 = { x: a.x + dx * 0.25 + nx, y: a.y + dy * 0.25 + ny };
  const c2 = { x: a.x + dx * 0.75 + nx, y: a.y + dy * 0.75 + ny };
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

const center = (el: HTMLElement, origin: DOMRect): Pt => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2 - origin.left, y: r.top + r.height / 2 - origin.top };
};

/**
 * Attack / effect arrows over the board: one SVG overlay, one curved path per indicator between
 * the two cards' registry elements. Lightswind's animated-meteors-link is a Pro component the CLI
 * cannot fetch, so its look (curved link + meteor trail) is re-implemented here: the trail runs
 * once (1.2 s, CSS) and the link stays static. Positions are recomputed on ResizeObserver, any
 * scroll inside the board, window resize and registry changes, written to the paths via refs
 * (never per render); React renders only when the indicator list changes. Cards know nothing of it.
 */
export function IndicatorLayer({ indicators, containerRef, isSettled }: IndicatorLayerProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const svg = svgRef.current;
    if (!container || !svg) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const origin = container.getBoundingClientRect();
      for (const g of svg.querySelectorAll<SVGGElement>('g[data-indicator]')) {
        const from = cardRegistry.get(g.dataset.from!);
        const to = cardRegistry.get(g.dataset.to!);
        if (!from || !to) {
          g.setAttribute('visibility', 'hidden');
          continue;
        }
        const d = curve(center(from, origin), center(to, origin));
        g.removeAttribute('visibility');
        for (const path of g.querySelectorAll('path')) path.setAttribute('d', d);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    container.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const unsubscribe = cardRegistry.subscribe(schedule);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      container.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      unsubscribe();
    };
  }, [containerRef, indicators]);

  return (
    <svg
      ref={svgRef}
      aria-hidden
      data-testid="indicator-layer"
      className="pointer-events-none absolute inset-0 z-30 size-full overflow-visible"
    >
      <defs>
        <marker
          id="indicator-head-effect"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0,0 L10,5 L0,10 z" className="fill-sky-300" />
        </marker>
        <marker
          id="indicator-head-attack"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0,0 L10,5 L0,10 z" className="fill-rose-400" />
        </marker>
      </defs>
      {indicators.map((i) => (
        <g
          key={i.id}
          data-indicator={i.id}
          data-kind={i.kind}
          data-from={i.fromCardId}
          data-to={i.toCardId}
          data-settled={isSettled?.(i) || undefined}
          className="indicator"
        >
          <path
            data-testid="indicator-path"
            pathLength={1}
            markerEnd={`url(#indicator-head-${i.kind})`}
            className="indicator-link fill-none"
          />
          <path pathLength={1} className="indicator-meteor fill-none" />
        </g>
      ))}
    </svg>
  );
}
