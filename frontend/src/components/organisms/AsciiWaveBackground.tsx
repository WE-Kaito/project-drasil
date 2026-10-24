import { useEffect, useRef, type CSSProperties } from 'react';
import { hoverStore } from '../../state/hoverStore';

/** Derived from the font's cmap, 2026-10-17, 52 glyphs (A–Z, a–z; space and controls excluded). */
const DIGICODE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const FONT_FAMILY = 'Digicode';

// ---- tunables (edit live via HMR) ----
/**
 * How the glyph layer is composited over the background image (CSS `mix-blend-mode`) and how
 * strong it is. `screen` brightens additively and keeps the image's hue, so the glyph field reads
 * as a luminous layer the background still shines through (human 2026-10-24; compared at 1920:
 * overlay ≤ 1.0 too faint, screen ≥ 0.5 as strong as the old flat paint).
 */
const BLEND_MODE: CSSProperties['mixBlendMode'] = 'screen';
const MAX_ALPHA = 0.4;
// Alternatives: soft-light is subtler, plus-lighter a touch brighter at the same look.
// const BLEND_MODE: CSSProperties['mixBlendMode'] = 'soft-light'; const MAX_ALPHA = 1;
// const BLEND_MODE: CSSProperties['mixBlendMode'] = 'plus-lighter'; const MAX_ALPHA = 0.25;
/** Glyph base colour before the pastel shimmer (RGB): a pale tint of the background's blue. */
const BASE_COLOR = [120, 50, 250] as const;
/** Minimum time between drawn frames: 30 fps cap. */
const FRAME_MS = 1000 / 30;
/** Duration of one fade-out/fade-in cycle of a single cell. */
const TWINKLE_PERIOD_MS = 6000;
/** Per-cell period spread (±20 %), seeded, so the field never pulses in sync. */
const TWINKLE_JITTER = 0.2;
/** A cell swaps its glyph once per cycle when its visibility drops below this (invisible). */
const GLYPH_SWAP_THRESHOLD = 0.03;
/** Upward flow speed of the brightness bands (per ms). */
const FLOW_SPEED = 0.0035;
/** Speed of the global breathing of the column heights (per ms). */
const BREATH_SPEED = 0.002;
/** Maximum pastel tint weight mixed into the base colour. */
const MAX_TINT = 0.3;

/** Cell size in CSS pixels. */
const CELL_W = 14;
const CELL_H = 16;
/**
 * Glyph colours: the base colour with a faint pastel shimmer towards baby pink (first rows) and baby
 * blue (last rows), tint weight at most MAX_TINT. One atlas row per tint level; a slow sine field
 * picks the row per cell. Alpha (wave) peaks at MAX_ALPHA on the crest for a fully visible cell.
 */
const BABY_BLUE = [191, 227, 255] as const;
const BABY_PINK = [255, 214, 231] as const;
const TINT_LEVELS = [-1, -0.5, 0, 0.5, 1]; // negative = pink, positive = blue

function tintColor(level: number) {
  const target = level < 0 ? BABY_PINK : BABY_BLUE;
  const k = Math.abs(level) * MAX_TINT;
  const [r, g, b] = BASE_COLOR.map((c, i) => Math.round(c + (target[i]! - c) * k));
  return `rgb(${r} ${g} ${b})`;
}
const RESIZE_DEBOUNCE_MS = 150;

/** Small seeded PRNG (mulberry32): the glyph field is reproducible per seed. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Full-viewport ASCII wave in Digicode behind the app. Follows Lightswind's ascii-wave algorithm
 * (standing-wave column heights, vertical flow, top fade), but every cell shows a random Digicode
 * glyph, the wave drives only its alpha, and each cell twinkles smoothly (fades out and back in),
 * swapping its glyph only while invisible. 30 fps cap, ≤ 0.5× DPR, paused when the tab is hidden
 * or while dragging, one static frame under reduced motion. No React state; one rAF loop.
 * Blended (`BLEND_MODE`) over the fixed background image; `will-change: transform` keeps the canvas on
 * its own compositor layer, so the blend happens in compositing and a frame repaints only the
 * canvas, not the page.
 */
export function AsciiWaveBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const rand = mulberry32(0x5eed);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const glyphCount = DIGICODE_GLYPHS.length;
    const start = performance.now();

    let disposed = false;
    let ready = false;
    let rafId = 0;
    let lastFrame = -Infinity;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    // canvas-pixel geometry
    let cellW = 0;
    let cellH = 0;
    let cols = 0;
    let rows = 0;
    let glyphs = new Uint8Array(0);
    /** Per-cell twinkle phase (radians) and angular speed (radians per ms, jittered). */
    let phases = new Float32Array(0);
    let omegas = new Float32Array(0);
    /** 1 = glyph already swapped in the current trough; cleared once the cell is visible again. */
    let swapped = new Uint8Array(0);
    let atlas: HTMLCanvasElement | null = null;

    /** Pre-renders every glyph once per tint level, so a frame is only drawImage calls. */
    function buildAtlas() {
      atlas = document.createElement('canvas');
      atlas.width = cellW * glyphCount;
      atlas.height = cellH * TINT_LEVELS.length;
      const a = atlas.getContext('2d');
      if (!a) return;
      a.font = `${cellH}px ${FONT_FAMILY}`;
      a.textAlign = 'center';
      a.textBaseline = 'middle';
      TINT_LEVELS.forEach((level, row) => {
        a.fillStyle = tintColor(level);
        for (let i = 0; i < glyphCount; i++) {
          a.fillText(DIGICODE_GLYPHS[i]!, i * cellW + cellW / 2, row * cellH + cellH / 2);
        }
      });
    }

    function resize() {
      const scale = Math.min(window.devicePixelRatio || 1, 1) * 0.5;
      canvas!.width = Math.ceil(window.innerWidth * scale);
      canvas!.height = Math.ceil(window.innerHeight * scale);
      cellW = Math.max(1, Math.round(CELL_W * scale));
      cellH = Math.max(1, Math.round(CELL_H * scale));
      cols = Math.ceil(canvas!.width / cellW);
      rows = Math.ceil(canvas!.height / cellH);
      const cells = cols * rows;
      glyphs = new Uint8Array(cells);
      phases = new Float32Array(cells);
      omegas = new Float32Array(cells);
      swapped = new Uint8Array(cells);
      for (let i = 0; i < cells; i++) {
        glyphs[i] = Math.floor(rand() * glyphCount);
        phases[i] = rand() * Math.PI * 2;
        const period = TWINKLE_PERIOD_MS * (1 + (rand() * 2 - 1) * TWINKLE_JITTER);
        omegas[i] = (Math.PI * 2) / period;
      }
      buildAtlas();
    }

    function draw(time: number) {
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
      if (!atlas) return;
      const breath = Math.sin(time * BREATH_SPEED) * 0.1;
      const flowShift = time * FLOW_SPEED;
      for (let x = 0; x < cols; x++) {
        // standing wave: fixed mountain shape plus global breath (height flicker removed: calmer)
        const shapeBase = Math.sin(x * 0.1) * 0.6 + Math.cos(x * 0.25) * 0.4;
        const height = Math.max(0.15, ((shapeBase + breath + 1) / 2) * 0.6 + 0.15);
        const activeRows = Math.floor(height * rows);
        const top = rows - activeRows;
        for (let y = rows - 1; y > top; y--) {
          const cell = y * cols + x;
          // twinkle: smooth per-cell fade, squared so cells linger near invisible
          const wave = 0.5 + 0.5 * Math.sin(time * omegas[cell]! + phases[cell]!);
          const visibility = wave * wave;
          // glyph swap only at the invisible trough, once per cycle: no visible pops
          if (visibility < GLYPH_SWAP_THRESHOLD) {
            if (!swapped[cell]) {
              glyphs[cell] = Math.floor(rand() * glyphCount);
              swapped[cell] = 1;
            }
            continue;
          }
          if (visibility > 0.5) swapped[cell] = 0;
          const flow = (Math.sin(y * 0.2 - flowShift + x * 10) + 1) / 2;
          const fade = Math.min(1, (y - top) / 6);
          ctx!.globalAlpha = MAX_ALPHA * fade * (0.15 + 0.85 * flow) * visibility;
          // slow, smooth pastel field in [-1, 1] → nearest tint row
          const shimmer =
            Math.sin(x * 0.045 + y * 0.03 + time * 0.0004) * 0.6 +
            Math.sin(x * 0.02 - y * 0.05 - time * 0.00025) * 0.4;
          const tintRow = Math.round(((shimmer + 1) / 2) * (TINT_LEVELS.length - 1));
          const glyph = glyphs[cell]!;
          ctx!.drawImage(
            atlas,
            glyph * cellW,
            tintRow * cellH,
            cellW,
            cellH,
            x * cellW,
            y * cellH,
            cellW,
            cellH,
          );
        }
      }
      ctx!.globalAlpha = 1;
    }

    const animating = () =>
      ready &&
      !disposed &&
      !reducedMotion.matches &&
      !document.hidden &&
      !hoverStore.getSnapshot().dragging;

    /** Exposed for the perf gate: `data-paused` mirrors whether the loop may run. */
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
      if (!ready || disposed) return;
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
        if (!ready || disposed) return;
        resize();
        if (reducedMotion.matches) draw(0);
      }, RESIZE_DEBOUNCE_MS);
    }

    const fontSpec = `16px ${FONT_FAMILY}`;
    document.fonts
      .load(fontSpec)
      .then((faces) => {
        // No system-font fallback: without Digicode the background stays empty.
        if (disposed || faces.length === 0 || !document.fonts.check(fontSpec)) return;
        ready = true;
        resize();
        kick();
        markPaused();
      })
      .catch(() => undefined);

    const unsubscribeHover = hoverStore.subscribe(kick);
    document.addEventListener('visibilitychange', kick);
    reducedMotion.addEventListener('change', kick);
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(resizeTimer);
      unsubscribeHover();
      document.removeEventListener('visibilitychange', kick);
      reducedMotion.removeEventListener('change', kick);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="ascii-wave"
      data-paused="true"
      style={{ mixBlendMode: BLEND_MODE }}
      className="pointer-events-none fixed inset-0 z-0 size-full will-change-transform"
    />
  );
}
