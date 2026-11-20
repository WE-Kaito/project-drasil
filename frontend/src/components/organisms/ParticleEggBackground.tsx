import { useEffect, useRef } from 'react';

/**
 * Login background (human 2026-11-16): the legacy tsParticles preset `blueTriangles`
 * (`legacy/frontend/src/assets/particles.ts`) re-implemented on one Canvas 2D, without
 * tsParticles. The preset's particles are all one blue (#386ff0); on the human's request they no
 * longer drift over the screen but form a slowly rotating 3D wireframe egg in the middle of the
 * viewport: nodes = the particles (diamonds, size 1–3 animated), edges = the link lines (width 1,
 * the particle colour, the preset's links `color: "random"` without blink / consent resolves to
 * the mix of both particle colours, i.e. the same blue). Kept from the preset: the hover "grab"
 * mode (lines from the pointer to every node within 150 px, opacity 1 − d / 150, detected on the
 * window), pause on window blur. Our background conventions (ADR-010): 30 fps cap, paused while
 * the tab is hidden, one static frame under reduced motion, fixed `pointer-events:none` layer at
 * z-0, no React state, one rAF loop.
 */

// ---- tunables ----
/**
 * Line and node colours (human 2026-11-16, replaces the legacy blue #386ff0): one gradient over
 * the egg in very light baby rose, baby blue and silver tones. Its direction turns with the egg,
 * so the tints drift over the mesh.
 */
const GRADIENT_STOPS: readonly (readonly [number, string])[] = [
  [0, '#fbe3ec'], // baby rose
  [0.25, '#dcecff'], // baby blue
  [0.5, '#e6e8ee'], // silver
  [0.75, '#f7dbe7'], // rose
  [1, '#d3e7ff'], // blue
];
/** Latitude rings between the poles and meridians per ring: 10 × 15 + 2 poles = 152 nodes (legacy: 150). */
const RINGS = 10;
const MERIDIANS = 15;
/** Egg width / height. */
const ASPECT = 0.74;
/** Narrower at the top: ring radius × (1 − TAPER · cos θ), θ = 0 at the top pole. */
const TAPER = 0.14;
/** Egg half-height as a share of the viewport height; the width is also capped by the viewport width. */
const HEIGHT_SHARE = 0.42;
const MAX_WIDTH_SHARE = 0.9;
/** One turn about the vertical axis per 40 s. */
const ROTATION_PER_MS = (Math.PI * 2) / 40_000;
/** Tilt towards the viewer, so the rings read as ellipses. */
const TILT = 0.38;
/** Camera distance in egg half-heights (mild perspective). */
const CAMERA = 4;
/** Edge opacity by depth (back → front), one path per level. */
const EDGE_ALPHAS = [0.12, 0.26, 0.45, 0.7];
/** Legacy size 1–3, animated (speed 3 ≈ 1.8 px/s), random start per particle. */
const SIZE_MIN = 1;
const SIZE_MAX = 3;
const SIZE_PER_MS = 1.8 / 1000;
/** Legacy interactivity.modes.grab: distance 150, links opacity 1. */
const GRAB_DISTANCE = 150;
/** Minimum time between drawn frames: 30 fps cap. */
const FRAME_MS = 1000 / 30;
const RESIZE_DEBOUNCE_MS = 150;

type Vec3 = [number, number, number];

/**
 * Unit egg (half-height 1): nodes and edges as node index pairs. Triangle mesh (human
 * 2026-11-16): every other ring is turned by half a meridian step and each node links to the two
 * nearest nodes of the next ring, so the open faces are triangles instead of quads.
 */
function buildEgg() {
  const nodes: Vec3[] = [[0, -1, 0]];
  for (let i = 1; i <= RINGS; i++) {
    const theta = (i * Math.PI) / (RINGS + 1);
    const c = Math.cos(theta);
    const r = Math.sin(theta) * ASPECT * (1 - TAPER * c);
    for (let j = 0; j < MERIDIANS; j++) {
      const phi = ((j + (i % 2) / 2) * Math.PI * 2) / MERIDIANS;
      nodes.push([r * Math.cos(phi), -c, r * Math.sin(phi)]);
    }
  }
  nodes.push([0, 1, 0]);
  const bottom = nodes.length - 1;
  const at = (ring: number, m: number) => 1 + (ring - 1) * MERIDIANS + (m % MERIDIANS);
  const edges: number[] = [];
  for (let j = 0; j < MERIDIANS; j++) {
    edges.push(0, at(1, j), at(RINGS, j), bottom);
    for (let i = 1; i <= RINGS; i++) {
      edges.push(at(i, j), at(i, j + 1));
      if (i < RINGS) {
        // odd ring (shifted +½): next ring's j and j+1 are its neighbours; even ring: j−1 and j
        const other = i % 2 === 1 ? j + 1 : j - 1 + MERIDIANS;
        edges.push(at(i, j), at(i + 1, j), at(i, j), at(i + 1, other));
      }
    }
  }
  return { nodes, edges: Uint16Array.from(edges) };
}

export function ParticleEggBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const { nodes, edges } = buildEgg();
    const count = nodes.length;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    // projected positions (CSS px) and depth (0 back … 1 front) per node
    const sx = new Float32Array(count);
    const sy = new Float32Array(count);
    const depth = new Float32Array(count);
    // size animation: random start value and direction, like the preset's `startValue: "random"`
    const sizePhase = Float32Array.from(nodes, () => Math.random());

    let disposed = false;
    let rafId = 0;
    let lastFrame = -Infinity;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    let focused = document.hasFocus();
    let scale = 1;
    let width = 0;
    let height = 0;
    let radius = 0;
    let pointer: { x: number; y: number } | null = null;

    function resize() {
      scale = Math.min(window.devicePixelRatio || 1, 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas!.width = Math.ceil(width * scale);
      canvas!.height = Math.ceil(height * scale);
      const maxByWidth = (width * MAX_WIDTH_SHARE) / (2 * ASPECT * (1 + TAPER));
      radius = Math.min(height * HEIGHT_SHARE, maxByWidth);
    }

    function project(angle: number) {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const ct = Math.cos(TILT);
      const st = Math.sin(TILT);
      const cx = width / 2;
      const cy = height / 2;
      for (let i = 0; i < count; i++) {
        const [x, y, z] = nodes[i]!;
        const x1 = x * ca + z * sa;
        const z1 = -x * sa + z * ca;
        const y2 = y * ct - z1 * st;
        const z2 = y * st + z1 * ct;
        const f = CAMERA / (CAMERA - z2);
        sx[i] = cx + x1 * radius * f;
        sy[i] = cy + y2 * radius * f;
        depth[i] = Math.min(1, Math.max(0, (z2 + 1) / 2));
      }
    }

    function draw(time: number) {
      ctx!.setTransform(scale, 0, 0, scale, 0, 0);
      ctx!.clearRect(0, 0, width, height);
      const angle = time * ROTATION_PER_MS;
      project(angle);
      // gradient across the egg, its axis turning with the egg (one gradient per frame)
      const cx = width / 2;
      const cy = height / 2;
      const gx = Math.cos(angle + Math.PI / 4) * radius;
      const gy = Math.sin(angle + Math.PI / 4) * radius;
      const gradient = ctx!.createLinearGradient(cx - gx, cy - gy, cx + gx, cy + gy);
      for (const [offset, color] of GRADIENT_STOPS) gradient.addColorStop(offset, color);
      ctx!.strokeStyle = gradient;
      ctx!.fillStyle = gradient;
      ctx!.lineWidth = 1;

      // edges, batched into one path per depth level
      const levels = EDGE_ALPHAS.length;
      for (let level = 0; level < levels; level++) {
        ctx!.beginPath();
        for (let e = 0; e < edges.length; e += 2) {
          const a = edges[e]!;
          const b = edges[e + 1]!;
          const d = (depth[a]! + depth[b]!) / 2;
          if (Math.min(levels - 1, Math.floor(d * levels)) !== level) continue;
          ctx!.moveTo(sx[a]!, sy[a]!);
          ctx!.lineTo(sx[b]!, sy[b]!);
        }
        ctx!.globalAlpha = EDGE_ALPHAS[level]!;
        ctx!.stroke();
      }

      // grab: pointer → node lines within GRAB_DISTANCE
      if (pointer) {
        for (let i = 0; i < count; i++) {
          const dx = sx[i]! - pointer.x;
          const dy = sy[i]! - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist > GRAB_DISTANCE) continue;
          ctx!.globalAlpha = 1 - dist / GRAB_DISTANCE;
          ctx!.beginPath();
          ctx!.moveTo(pointer.x, pointer.y);
          ctx!.lineTo(sx[i]!, sy[i]!);
          ctx!.stroke();
        }
      }

      // nodes: diamonds, size bouncing between SIZE_MIN and SIZE_MAX
      const span = SIZE_MAX - SIZE_MIN;
      for (let i = 0; i < count; i++) {
        const t = (sizePhase[i]! + (time * SIZE_PER_MS) / (2 * span)) % 1;
        const size = SIZE_MIN + span * (t < 0.5 ? t * 2 : 2 - t * 2);
        const x = sx[i]!;
        const y = sy[i]!;
        ctx!.globalAlpha = 0.35 + 0.65 * depth[i]!;
        ctx!.beginPath();
        ctx!.moveTo(x, y - size);
        ctx!.lineTo(x + size, y);
        ctx!.lineTo(x, y + size);
        ctx!.lineTo(x - size, y);
        ctx!.closePath();
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
    }

    const animating = () => !disposed && !reducedMotion.matches && !document.hidden && focused;

    /** Exposed for tests: `data-paused` mirrors whether the loop may run. */
    function markPaused() {
      canvas!.dataset.paused = String(!animating());
    }

    function frame(now: number) {
      rafId = 0;
      if (!animating()) {
        markPaused();
        return;
      }
      rafId = requestAnimationFrame(frame);
      if (now - lastFrame < FRAME_MS - 1) return;
      lastFrame = now;
      draw(now - start);
    }

    /** Starts the loop when allowed, or draws the single static frame under reduced motion. */
    function kick() {
      markPaused();
      if (disposed) return;
      if (reducedMotion.matches) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        draw(0);
        return;
      }
      if (!rafId && animating()) rafId = requestAnimationFrame(frame);
    }

    function onResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (disposed) return;
        resize();
        if (reducedMotion.matches) draw(0);
      }, RESIZE_DEBOUNCE_MS);
    }
    function onFocus() {
      focused = true;
      kick();
    }
    function onBlur() {
      focused = false;
      kick();
    }
    function onPointerMove(event: PointerEvent) {
      pointer = { x: event.clientX, y: event.clientY };
    }
    function onPointerEnd(event: PointerEvent) {
      if (event.pointerType !== 'mouse') pointer = null;
    }
    function onPointerOut(event: PointerEvent) {
      if (!event.relatedTarget) pointer = null;
    }

    resize();
    kick();
    document.addEventListener('visibilitychange', kick);
    reducedMotion.addEventListener('change', kick);
    window.addEventListener('resize', onResize);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    window.addEventListener('pointerout', onPointerOut, { passive: true });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(resizeTimer);
      document.removeEventListener('visibilitychange', kick);
      reducedMotion.removeEventListener('change', kick);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('pointerout', onPointerOut);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="particle-egg"
      data-paused="true"
      className="pointer-events-none fixed inset-0 z-0 size-full will-change-transform"
    />
  );
}
