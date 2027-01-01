import { digivolveLevelLabel, tokenizeEffect, type Card } from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChild, faDragon, faEgg, faImage, faMicrochip } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useCardTraits } from '../../../data/cardTraits';
import { EffectText } from '../cards/EffectText';
import {
  artCropOf,
  ACE_BOX,
  ACE_BOX_ON_ACE_FRAME,
  ACE_BOX_SRC,
  ACE_LOGO_SRC,
  ARTS_BAR,
  ARTS_BAR_SRC,
  BAR_COLORS,
  BUBBLE_SRC,
  CANT_PLAY,
  CANVAS_H,
  CANVAS_W,
  COST,
  DOUBLE_BUBBLE_SRC,
  DRAWN_COLOR,
  DUAL_BOX_Y,
  DUAL_NAME_Y,
  LINK_BAR,
  LINK_DP_SRC,
  LINK_DP_TAB,
  LINK_PANEL,
  OUTLINE,
  OUTLINE_EXTENSION,
  PEN,
  PEN_SRC,
  aceShellSrc,
  bottomBox,
  bottomTextAnchor,
  bottomTextLimit,
  bottomTone,
  borderRect,
  borderSrc,
  cantPlaySrc,
  costArcSrc,
  costSrc,
  darkOn,
  discTint,
  dnaBoxSrc,
  dualShellSrc,
  evoArcRect,
  evoArcSrc,
  EVO_DISC_LIFT,
  evoDiscRect,
  evoDiscSrc,
  evoFrameSrc,
  evoRingRect,
  footerBaseline,
  frameKind,
  hasTraits,
  isAce,
  isOption,
  isTall,
  levelBaseline,
  linkBarSrc,
  mainBaseline,
  mainEffectLimit,
  nameCenterY,
  nameRect,
  nameSrc,
  nameTone,
  numberCenterY,
  optionColors,
  outlineSrc,
  pieClass,
  rarityCenter,
  shellSrc,
  sliceClass,
  traitsBarRect,
  traitsBarShown,
  traitsBarSrc,
  traitsCenterY,
  traitsLine,
  type FrameKind,
  type Rect,
} from './cardFrames';
import {
  artCover,
  digivolveCircles,
  frameColors,
  nameSize,
  overflowValue,
  parenRuns,
  typeTraits,
  type DigivolveCircle,
  type FrameColor,
  type TextField,
} from './customCardModel';
import type { ArtView } from './customCardStore';
import { colorVars } from './frameColors';
import { useCardFit } from './useCardFit';
import { UserCredit } from './UserCredit';

/** Design size of the card in px (10 px per mm of the printed 63 × 88 mm card). */
const CARD_W = 630;

const TYPE_ICONS: Readonly<Record<string, IconDefinition>> = {
  Digimon: faDragon,
  'Digimon/Option': faDragon,
  'Digi-Egg': faEgg,
  Tamer: faChild,
  Option: faMicrochip,
};

// Printed-card text edges: the stroke is painted under the fill. Chips keep their own look.
const NO_CHIP_STROKE =
  '[&_[data-chip]]:[-webkit-text-stroke:0] [&_[data-keyword]]:[-webkit-text-stroke:0]';
const WHITE_EDGE = '[-webkit-text-stroke:4px_#fff] [paint-order:stroke_fill]';
/**
 * Main effect: white with a hairline black edge, slightly softened: 1 design px of 80 % black shows
 * outside the fill, a 1 px shadow blurs its rim (human 2026-12-07). Chips keep their own look.
 */
const BLACK_HAIRLINE =
  '[-webkit-text-stroke:2px_rgba(0,0,0,0.8)] [paint-order:stroke_fill] [text-shadow:0_0_1px_rgba(0,0,0,0.55)] [&_[data-chip]]:[text-shadow:none] [&_[data-keyword]]:[text-shadow:none]';
/** Text tones (`data-tone`): light = white, dark = black, outlined = mixed light / dark colours. */
const NAME_TONES =
  'text-white data-[tone=dark]:text-black data-[tone=outlined]:[-webkit-text-stroke:4px_#000] data-[tone=outlined]:[paint-order:stroke_fill]';
const BOTTOM_TONES = `text-white data-[tone=dark]:text-black data-[tone=outlined]:text-black data-[tone=outlined]:[-webkit-text-stroke:4px_#fff] data-[tone=outlined]:[paint-order:stroke_fill] ${NO_CHIP_STROKE}`;

/**
 * Effect text with the app's markup (chips, keyword pills), tokenized from the live text; text in
 * ordinary parentheses is set in italics (human 2026-12-07).
 */
function Effect({ text }: { text: string }) {
  const traits = useCardTraits();
  return parenRuns(tokenizeEffect(text, traits)).map((run, i) =>
    run.italic ? (
      <span key={i} data-reminder className="italic">
        <EffectText tokens={run.tokens} />
      </span>
    ) : (
      <EffectText key={i} tokens={run.tokens} />
    ),
  );
}

/** Fits the 630 px design into the wrapper's width (one CSS variable, no React state). */
function useFitScale() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => el.style.setProperty('--card-scale', String(el.clientWidth / CARD_W));
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}

/**
 * Puts an element at a canvas rect (card-creator's 2977 × 4141 units) as CSS variables in % of
 * the card, read by `PLACED`. Continuous values, so variables via ref instead of classes.
 */
function usePlace<T extends HTMLElement | SVGSVGElement>([x, y, w, h]: Rect) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--l', `${(x / CANVAS_W) * 100}%`);
    el.style.setProperty('--t', `${(y / CANVAS_H) * 100}%`);
    el.style.setProperty('--w', `${(w / CANVAS_W) * 100}%`);
    el.style.setProperty('--h', `${(h / CANVAS_H) * 100}%`);
  }, [x, y, w, h]);
  return ref;
}

const PLACED = 'absolute left-(--l) top-(--t) w-(--w) h-(--h)';

/** One frame image at a canvas rect. */
function Layer({ src, at, className = '' }: { src: string; at: Rect; className?: string }) {
  const ref = usePlace<HTMLImageElement>(at);
  return (
    <img
      ref={ref}
      src={src}
      alt=""
      draggable={false}
      className={`${PLACED} pointer-events-none max-w-none select-none ${className}`}
    />
  );
}

/** A text / content box at a canvas rect. */
function Box({
  at,
  className = '',
  testId,
  children,
  ...data
}: {
  at: Rect;
  className?: string;
  testId?: string;
  children?: ReactNode;
} & Record<`data-${string}`, string | number | boolean | undefined>) {
  const ref = usePlace<HTMLDivElement>(at);
  return (
    <div ref={ref} data-testid={testId} className={`${PLACED} ${className}`} {...data}>
      {children}
    </div>
  );
}

/**
 * card-creator draws text on a canvas with `textBaseline` "middle" / "bottom" / "alphabetic"; this
 * is where the glyph baseline of such a text lies (Helvetica-like metrics: ascent .77, descent .23
 * of the font size, card-creator's number fonts).
 */
type CanvasBaseline = 'middle' | 'bottom' | 'alphabetic';
function glyphBaseline(y: number, size: number, base: CanvasBaseline) {
  return base === 'middle' ? y + 0.27 * size : base === 'bottom' ? y - 0.21 * size : y;
}
/** Name font: glyph baseline below card-creator's "middle" line, share of its font size. */
const NAME_MIDDLE = 0.385;
/** Cap height share of the font size (top of a first text line = baseline − cap). */
const CAP = 0.7;
/** Trims the line box to cap height and baseline, so boxes align with the glyphs themselves. */
const TRIM = '[text-box:trim-both_cap_alphabetic]';
const TRIM_TOP = '[text-box:trim-start_cap_alphabetic]';

/**
 * One line of text drawn by card-creator at (x, y) with this baseline / alignment and font size
 * (canvas units): our box puts its glyph baseline exactly there.
 */
function TextAt({
  x,
  y,
  size,
  base = 'middle',
  align = 'center',
  width = 1400,
  nudge = 0,
  className = '',
  testId,
  children,
  ...data
}: {
  x: number;
  y: number;
  size: number;
  base?: CanvasBaseline;
  align?: 'left' | 'center' | 'right';
  width?: number;
  /**
   * Canvas units added to the baseline where our font sits differently from card-creator's at the
   * same canvas baseline (measured against its renders).
   */
  nudge?: number;
  className?: string;
  testId?: string;
  children: ReactNode;
} & Record<`data-${string}`, string | number | boolean | undefined>) {
  const baseline = glyphBaseline(y, size, base) + nudge;
  const left = align === 'center' ? x - width / 2 : align === 'left' ? x : x - width;
  return (
    <Box
      at={[left, baseline - 2 * size, width, 2 * size]}
      testId={testId}
      data-align={align}
      className={`flex items-end justify-center leading-none whitespace-nowrap data-[align=left]:justify-start data-[align=right]:justify-end ${className}`}
      {...data}
    >
      <span className={TRIM}>{children}</span>
    </Box>
  );
}

/** The main effect font sits this much lower than card-creator's at the same baseline (measured). */
const MAIN_NUDGE = 11;
/** Top edge of a text block whose first line card-creator draws at `y` ("bottom" baseline). */
const blockTop = (y: number, size: number) => glyphBaseline(y, size, 'bottom') - CAP * size;

/** Canvas units per design px. */
const UNIT = CANVAS_W / CARD_W;
/** Cap height shares of the font size (measured in the browser): Frutiger bold, Cousine. */
const FRUTIGER_CAP = 0.667;
const COUSINE_CAP = 0.674;
/**
 * Effect texts are set in Cousine (ADR-092). Their first baselines were measured with Frutiger at
 * `frutigerPx` in a box starting at `top` (cap-trimmed); this is the top that puts Cousine at
 * `px` on the same baseline.
 */
const cousineTop = (top: number, frutigerPx: number, px: number) =>
  top + (FRUTIGER_CAP * frutigerPx - COUSINE_CAP * px) * UNIT;
/** Long words wrap instead of running out of their box. */
const WRAP = '[overflow-wrap:anywhere]';

/** Full-card SVG in canvas units, for the boxes card-creator draws in code. */
function CanvasSvg({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <svg
      data-testid={testId}
      viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Art offset / zoom / turn as CSS variables on the art layer (continuous values, no inline style). */
function useArtVars(art: ArtView) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--art-x', `${art.x}%`);
    el.style.setProperty('--art-y', `${art.y}%`);
    el.style.setProperty('--art-scale', String(art.scale / 100));
    el.style.setProperty('--art-rotation', `${art.rotation}deg`);
    el.style.setProperty('--art-cover', String(artCover(art.rotation)));
  }, [art.x, art.y, art.scale, art.rotation]);
  return ref;
}

function Art({ src, art, type }: { src: string; art: ArtView; type: string }) {
  const ref = useArtVars(art);
  return (
    <div ref={ref} data-testid="custom-card-art" className="absolute inset-0 overflow-hidden">
      {src ? (
        // Offset and zoom in card axes outside; inside, the turn about the centre with the growth
        // that keeps the card covered (human 2027-01-01).
        <div className="size-full [transform:translate(var(--art-x),var(--art-y))_scale(var(--art-scale))]">
          <img
            src={src}
            alt=""
            draggable={false}
            className="size-full object-cover [transform:rotate(var(--art-rotation))_scale(var(--art-cover))]"
          />
        </div>
      ) : (
        // Placeholder: the first colour fading into the dark, a large faint type icon.
        <div
          data-testid="custom-card-art-placeholder"
          className="flex size-full flex-col items-center justify-center gap-4 bg-[radial-gradient(ellipse_at_50%_32%,color-mix(in_srgb,var(--c1)_70%,#fff)_0%,var(--c1)_35%,#101014_95%)] text-white/35"
        >
          <FontAwesomeIcon icon={TYPE_ICONS[type] ?? faImage} className="-mt-60 text-[150px]" />
          <span className="text-[26px] font-semibold tracking-[6px] uppercase">No art</span>
        </div>
      )}
    </div>
  );
}

/**
 * Crop of the art in the inherited box's square ("digivolution source"): card-creator's default
 * crop, x and y 40–50 % of the image, stretched into the box. Link: drawn into a 350 × 150 box
 * turned 90° clockwise (the inner box is that unrotated box, centred and rotated). The image turns with
 * the art's own rotation about its centre; the crop touches that centre and the image is ten times
 * the box, so the box stays filled at every angle. The creator may move the picture in the box
 * (`cropX` / `cropY`, % of the image, human 2027-01-01): right / down for positive values, as the
 * box stands (on a Link card: as the turned box stands); turned art can then leave a corner empty.
 */
function EssThumb({
  src,
  at,
  rotated,
  art,
}: {
  src: string;
  at: Rect;
  rotated: boolean;
  art: ArtView;
}) {
  const ref = usePlace<HTMLDivElement>(at);
  const { rotation, cropX, cropY } = art;
  useLayoutEffect(() => {
    const style = ref.current?.style;
    style?.setProperty('--art-rotation', `${rotation}deg`);
    // % of the image (translate percentages are the image's own size)
    style?.setProperty('--crop-x', `${cropX}%`);
    style?.setProperty('--crop-y', `${cropY}%`);
  }, [ref, rotation, cropX, cropY]);
  return (
    <div
      ref={ref}
      data-testid="custom-card-ess"
      data-rotated={rotated}
      className={`${PLACED} group overflow-hidden`}
    >
      <div className="absolute inset-0 overflow-hidden group-data-[rotated=true]:inset-auto group-data-[rotated=true]:top-[28.571%] group-data-[rotated=true]:left-[-66.667%] group-data-[rotated=true]:h-[42.857%] group-data-[rotated=true]:w-[233.333%] group-data-[rotated=true]:rotate-90">
        <img
          src={src}
          alt=""
          draggable={false}
          className="absolute top-[-400%] left-[-400%] size-[1000%] max-w-none object-fill [transform:translate(var(--crop-x),var(--crop-y))_rotate(var(--art-rotation))]"
        />
      </div>
    </div>
  );
}

/** Frame parts painted per colour, each clipped to its vertical strip of the card. */
function Slices({
  colors,
  children,
}: {
  colors: readonly FrameColor[];
  children: (c: FrameColor) => ReactNode;
}) {
  return colors.map((color, i) => (
    <div
      key={`${color}-${i}`}
      className={`pointer-events-none absolute inset-0 ${sliceClass(i, colors.length)}`}
    >
      {children(color)}
    </div>
  ));
}

/** card-creator's outline shadow: the frame in black, blurred, 30 % multiply, nudged down-right. */
const SHADOW = '[filter:drop-shadow(5px_4px_3px_rgb(0_0_0/0.3))]';

/** Window outline (+ lengthened sides on tall windows) and the window's bottom edge. */
function Outline({ kind, color }: { kind: FrameKind; color: FrameColor }) {
  const border = borderRect(kind);
  return (
    <>
      <Layer src={outlineSrc(kind, color)} at={OUTLINE} className={SHADOW} />
      {isTall(kind) && (
        <Layer
          src={outlineSrc(kind, color)}
          at={OUTLINE_EXTENSION}
          className={`${SHADOW} [clip-path:inset(15.24%_0_0_0)]`}
        />
      )}
      {border && <Layer src={borderSrc(color)} at={border} className={SHADOW} />}
    </>
  );
}

/**
 * The play / use cost digit sits 2 design px left of and 3 design px below card-creator's place
 * (human 2026-12-07); canvas units.
 */
const COST_SHIFT_X = 9;
const COST_SHIFT_Y = 14;

function CostCircle({
  kind,
  cost,
  colors,
}: {
  kind: FrameKind;
  cost: number | null;
  colors: FrameColor[];
}) {
  const shown = cost !== null && kind !== 'egg' && kind !== 'dual';
  const cx = cost !== null && cost < 10 ? 385 : 370;
  return (
    <>
      <Layer src={costSrc(kind, cost !== null)} at={COST} />
      {colors.map((color) => (
        <Layer key={color} src={costArcSrc(color)} at={COST} />
      ))}
      <Box
        at={[210, 190, 340, 340]}
        className="rounded-full bg-[radial-gradient(circle_closest-side,rgba(255,255,255,0.11),rgba(255,255,255,0.09)_65%,transparent_90%)] mix-blend-plus-lighter"
      />
      {shown && (
        <TextAt
          x={cx - COST_SHIFT_X}
          y={390}
          size={310}
          width={500}
          nudge={-27 + COST_SHIFT_Y}
          testId="custom-card-cost"
          data-colors={colors.length}
          className="font-sans text-[65.6px] font-bold text-white [text-shadow:0_0_3px_rgba(255,255,255,0.9)]"
        >
          {cost}
        </TextAt>
      )}
      {kind === 'egg' && <Box at={COST} testId="custom-card-cost-egg" />}
    </>
  );
}

function DigivolveCircle({ circle, j }: { circle: DigivolveCircle; j: number }) {
  const all = circle.colors.includes('All');
  const colors: string[] = all ? ['All'] : frameColors(circle.colors);
  const off = j * 370;
  return (
    <div data-testid="custom-card-digivolve" className="pointer-events-none absolute inset-0">
      <Layer src={evoFrameSrc(j)} at={evoRingRect(j)} />
      <Box at={evoDiscRect(j)} data-colors={all ? 'all' : colors.length}>
        {colors.map((color, i) => (
          // Wedge of the disc, tinted inside its clip (card-creator tints red / green / blue discs).
          <div
            key={color}
            data-tint={color}
            className={`absolute inset-0 [clip-path:circle(47%_at_47%_47%)] ${pieClass(i, colors.length)}`}
          >
            <img
              src={evoDiscSrc(color)}
              alt=""
              draggable={false}
              className="absolute inset-0 size-full"
            />
            {discTint(color).map((tint) => (
              <div key={tint} className={`absolute inset-0 ${tint}`} />
            ))}
          </div>
        ))}
      </Box>
      {colors.map((color) => (
        <Layer key={color} src={evoArcSrc(color)} at={evoArcRect(j)} />
      ))}
      <Box
        at={[205 - EVO_DISC_LIFT, 785 - EVO_DISC_LIFT + off, 270, 270]}
        className="rounded-full bg-[radial-gradient(circle_closest-side,rgba(255,255,255,0.32)_15%,rgba(255,255,255,0.18)_50%,transparent_90%)] mix-blend-plus-lighter"
      />
      {circle.level !== null && (
        <TextAt
          x={345}
          y={840 + off}
          size={75}
          width={400}
          data-tone={nameTone(colors)}
          className={`font-sans text-[15.9px] font-bold ${NAME_TONES}`}
        >
          {digivolveLevelLabel(circle.level)}
        </TextAt>
      )}
      <TextAt
        x={345}
        y={960 + off}
        size={220}
        width={400}
        data-tone={nameTone(colors)}
        className={`font-sans text-[46.6px] font-bold ${NAME_TONES}`}
      >
        {circle.cost}
      </TextAt>
    </div>
  );
}

/** DP: thousands big (right edge 2515), the last three digits small (from 2520), black on white. */
function Dp({ dp }: { dp: number }) {
  const big = dp >= 1000 ? String(Math.floor(dp / 1000)) : dp === 0 ? '0' : '';
  const small = dp === 0 ? '' : String(dp % 1000).padStart(big ? 3 : 1, '0');
  return (
    <div data-testid="custom-card-dp" className="pointer-events-none absolute inset-0">
      <TextAt
        x={2790}
        y={210}
        size={85}
        base="bottom"
        align="right"
        nudge={-5}
        className={`font-sans text-[18px] font-bold text-black ${WHITE_EDGE}`}
      >
        DP
      </TextAt>
      <TextAt
        x={2515}
        y={440}
        size={370}
        base="bottom"
        align="right"
        nudge={-9}
        className={`font-sans text-[78.3px] font-bold tracking-[-3px] text-black ${WHITE_EDGE}`}
      >
        {big}
      </TextAt>
      <TextAt
        x={2520}
        y={379}
        size={190}
        base="bottom"
        align="left"
        nudge={21}
        className={`font-sans text-[40.2px] font-bold text-black ${WHITE_EDGE}`}
      >
        {small}
      </TextAt>
    </div>
  );
}

/** "Lv." + level: L 170, v 130, . 143, digits 250 (canvas px), baseline per type. */
function Level({
  kind,
  level,
  firstColor,
}: {
  kind: FrameKind;
  level: number | null;
  firstColor: FrameColor;
}) {
  return (
    <TextAt
      x={250}
      y={levelBaseline(kind)}
      size={250}
      base="bottom"
      align="left"
      nudge={16}
      testId="custom-card-level"
      data-tone={firstColor === 'Black' ? 'dark' : 'light'}
      className="font-sans text-[55.4px] font-bold text-white data-[tone=dark]:text-black"
    >
      <span className="text-[35.8px]">L</span>
      <span className="text-[25.9px]">v</span>
      <span className="mr-[2px] text-[29.1px]">.</span>
      {/* card-creator's level font is condensed: same height, narrower, inside the black box. */}
      <span className="inline-block origin-left scale-x-75">{level ?? '-'}</span>
    </TextAt>
  );
}

/**
 * Squeezes the name horizontally into its area (card-creator scales long names the same way): the
 * natural width is measured, `--squeeze` scales the text, `--name-w` gives the h3 the squeezed
 * width so the centring (and the ACE logo) follow.
 */
function useSqueeze(name: string, withLogo: boolean) {
  const ref = useRef<HTMLHeadingElement & HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const text = el?.firstElementChild as HTMLElement | null;
    const box = el?.parentElement;
    if (!el || !text || !box) return;
    const fit = () => {
      const natural = text.offsetWidth;
      const room = box.clientWidth - (withLogo ? 92 : 0);
      const squeeze = natural > room ? room / natural : 1;
      text.style.setProperty('--squeeze', String(squeeze));
      el.style.setProperty('--name-w', `${natural * squeeze}px`);
    };
    // Observed, not measured once: the box gets its size from its own (later) layout effect and
    // the font may still be loading.
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(text);
    return () => observer.disconnect();
  }, [name, withLogo]);
  return ref;
}

/**
 * The name, centred on x 1480 within 1600 units (ACE: 1236 units around x 1298, the logo right of
 * it); `testId` / `size` let the Dual Option name reuse it.
 */
function Name({
  text,
  colors,
  centerY,
  ace = false,
  italic = false,
  small = false,
  testId,
}: {
  text: string;
  colors: readonly string[];
  centerY: number;
  ace?: boolean;
  italic?: boolean;
  /** The Dual Option name (card-creator: 130 instead of 200 px). */
  small?: boolean;
  testId: string;
}) {
  const ref = useSqueeze(text, ace);
  // card-creator: "middle" baseline at centerY, 200 px (Dual option name 130 px); its name font
  // has the glyph baseline 0.385 of the size below that line (measured).
  const baseline = centerY + NAME_MIDDLE * (small ? 130 : 200);
  const at: Rect = ace
    ? [1298 - 618, baseline - 270, 1236 + 430, 270]
    : [680, baseline - 270, 1600, 270];
  return (
    <Box at={at} className="flex items-end justify-center gap-[6px]">
      <h3
        ref={ref}
        data-testid={testId}
        data-size={nameSize(text)}
        data-tone={nameTone(colors)}
        data-italic={italic}
        data-small={small}
        className={`w-(--name-w,auto) shrink-0 font-sans text-[49.4px] leading-none ${TRIM} font-bold whitespace-nowrap data-[italic=true]:italic data-[size=long]:text-[44.3px] data-[size=xlong]:text-[44.3px] data-[small=true]:text-[32.4px] ${NAME_TONES}`}
      >
        <span className="inline-block origin-left [transform:scaleX(var(--squeeze,1))]">
          {text}
        </span>
      </h3>
      {ace && (
        <img
          data-testid="custom-card-ace-emblem"
          src={ACE_LOGO_SRC}
          alt="ACE"
          draggable={false}
          className="-mb-[8px] h-[39.8px] w-auto shrink-0"
        />
      )}
    </Box>
  );
}

/** Bubble (special digivolve, DigiXros), double bubble (burst) or two-colour DNA box. */
function SpecialBox({
  kind,
  text,
  testId,
}: {
  kind: 'bubble' | 'double' | 'dna';
  text: string;
  testId: string;
}) {
  const named = frameColors(
    (text.match(/\b(red|blue|yellow|green|purple|black|white)\b/gi) ?? []).map(
      (c) => c[0]!.toUpperCase() + c.slice(1).toLowerCase(),
    ),
  );
  const dna = named.length > 1 ? [named[0]!, named[named.length - 1]!] : [named[0]!, named[0]!];
  return (
    <div
      data-testid={testId}
      data-kind={kind}
      className="relative isolate w-fit max-w-full px-[12px] pt-[4px] pb-[2px] text-white italic [-webkit-text-stroke:0] data-[kind=dna]:top-[4px] data-[kind=dna]:text-[0.87em]"
    >
      {kind === 'dna' ? (
        <div className="absolute inset-0 -z-10 flex">
          {dna.map((color, i) => (
            <div key={i} className="relative h-full w-1/2 overflow-hidden">
              <img
                src={dnaBoxSrc(color)}
                alt=""
                draggable={false}
                data-side={i}
                className="absolute top-0 h-full w-[200%] max-w-none data-[side=0]:left-0 data-[side=1]:right-0"
              />
            </div>
          ))}
        </div>
      ) : (
        <img
          src={kind === 'double' ? DOUBLE_BUBBLE_SRC : BUBBLE_SRC}
          alt=""
          draggable={false}
          className="absolute inset-0 -z-10 size-full opacity-90"
        />
      )}
      <Effect text={text} />
    </div>
  );
}

/**
 * Rule line: right-aligned at x 2650 on a white strip, a white "Rule" tag with an arrow. A rule
 * longer than the line wraps; the footer grows upwards (the main effect stays above it).
 */
function RuleLine({ text, option }: { text: string; option: boolean }) {
  return (
    <div
      data-testid="custom-card-rule"
      data-option={option}
      className="group mb-[4.5px] flex max-w-full items-center gap-[10px] self-end text-[13px] font-normal italic [-webkit-text-stroke:0] not-first:mt-[3px]"
    >
      <span className="relative shrink-0 bg-white px-[5px] pt-[2px] font-frutiger text-[14px] font-bold whitespace-nowrap text-black not-italic outline-[3px] outline-black after:absolute after:top-1/2 after:right-[-8px] after:size-0 after:-translate-y-1/2 after:border-y-[6px] after:border-l-[8px] after:border-y-transparent after:border-l-white">
        Rule
      </span>
      <span
        className={`min-w-0 bg-white px-[4px] pt-[2px] text-black group-data-[option=true]:bg-black group-data-[option=true]:text-white ${WRAP}`}
      >
        <Effect text={text.replace(/^\s*\[Rule\]\s*/, '')} />
      </span>
    </div>
  );
}

/**
 * Link: coloured bar, dark requirement panel, DP tab with the vertical "+DP" and the texts. The
 * art crop (`thumb`) lies over the bar and under the tab: it shows through the tab's window.
 */
function LinkSection({
  card,
  colors,
  thumb,
}: {
  card: Card;
  colors: FrameColor[];
  thumb: ReactNode;
}) {
  return (
    <>
      <Slices colors={colors}>{(c) => <Layer src={linkBarSrc(c)} at={LINK_BAR} />}</Slices>
      <CanvasSvg>
        <clipPath id="cc-link-panel">
          <polygon points={LINK_PANEL} />
        </clipPath>
        <polygon
          points={LINK_PANEL}
          clipPath="url(#cc-link-panel)"
          fill="rgba(0,0,1,0.4)"
          stroke="#fff"
          strokeWidth={20}
        />
      </CanvasSvg>
      {thumb}
      <Layer src={LINK_DP_SRC} at={LINK_DP_TAB} />
      {/*
        Always light digits: card-creator switches black cards to a white tab (with black digits),
        an image we do not have; on our dark tab black digits would be invisible.
      */}
      <Box
        at={[2675, 3240, 130, 420]}
        testId="custom-card-link-dp"
        className="flex flex-col items-center font-sans leading-none font-bold text-white"
      >
        <span className="text-[9px]">DP</span>
        <span className="[writing-mode:vertical-rl]">
          <span className="text-[23px] font-normal">+</span>
          <span className="text-[30px]">{card.linkDP ? String(card.linkDP)[0] : 0}</span>
          <span className="text-[21px]">{card.linkDP ? String(card.linkDP).slice(1) : ''}</span>
        </span>
      </Box>
    </>
  );
}

const LINK_REQ_TOP = cousineTop(blockTop(3320, 77), 16.3, 14);
const LINK_EFFECT_TOP = cousineTop(blockTop(3550, 90.5), 19.2, 16);

function LinkTexts({ card, colors }: { card: Card; colors: FrameColor[] }) {
  return (
    <div data-testid="custom-card-link" className="pointer-events-none absolute inset-0">
      {card.linkRequirement && (
        // Inside the dark panel (bottom edge 3430).
        <Box
          at={[225, LINK_REQ_TOP, 2380, 3420 - LINK_REQ_TOP]}
          data-fit-box="linkRequirement"
          className={`font-cousine text-[14px] leading-[17.5px] font-bold text-white italic ${TRIM_TOP} ${WRAP} data-[density=dense]:pt-[1px] data-[density=dense]:text-[12.5px] data-[density=dense]:leading-[15.5px] data-[density=tight]:pt-[2px] data-[density=tight]:text-[11px] data-[density=tight]:leading-[13.5px]`}
        >
          <div data-fit-content>
            <Effect text={card.linkRequirement} />
          </div>
        </Box>
      )}
      {card.linkEffect && (
        // Above the name bar (its light strip ends at 3663).
        <Box
          at={[230, LINK_EFFECT_TOP, 2200, 3660 - LINK_EFFECT_TOP]}
          data-fit-box="linkEffect"
          data-tone={bottomTone(colors)}
          className={`font-cousine text-[16px] leading-[19px] font-bold ${TRIM_TOP} ${WRAP} data-[density=dense]:pt-[1.35px] data-[density=dense]:text-[14px] data-[density=dense]:leading-[17px] data-[density=tight]:pt-[2.36px] data-[density=tight]:text-[12.5px] data-[density=tight]:leading-[15px] ${BOTTOM_TONES}`}
        >
          <div data-fit-content>
            <Effect text={card.linkEffect} />
          </div>
        </Box>
      )}
    </div>
  );
}

/** ACE overflow box (y 3737) with "-N" in its 《 》 and the reminder (card-creator's wording). */
function AceSection({ kind, overflow }: { kind: FrameKind; overflow: number }) {
  // card-creator: "-N" at (1170, 3645), the reminder's two lines at (1310, 3655) and (650, 3750),
  // all "middle" baseline, 95 px; 200 lower on Lv.6 / 7. On the ACE background they overwrite the
  // background's own printed overflow line.
  const dy = kind === 'ace-mega' ? 200 : 0;
  return (
    <div data-testid="custom-card-ace" className="pointer-events-none absolute inset-0">
      <Layer src={ACE_BOX_SRC} at={kind === 'ace' ? ACE_BOX_ON_ACE_FRAME : ACE_BOX} />
      <TextAt
        x={1170}
        y={3645 + dy}
        size={95}
        width={300}
        className="font-cousine text-[20px] font-bold text-[rgba(32,32,32,0.8)] [-webkit-text-stroke:4.5px_#eee] [paint-order:stroke_fill]"
      >
        -{overflow}
      </TextAt>
      <FitLine x={1310} y={3655 + dy} width={1400}>
        (<i>As this card moves from the field or</i>
      </FitLine>
      <FitLine x={650} y={3750 + dy} width={2120}>
        <i>under a card to an area other than those, lose {overflow} memory.</i>)
      </FitLine>
    </div>
  );
}

/** The bottom box's frame image in one colour. */
function BottomFrame({
  kind,
  color,
  security,
}: {
  kind: FrameKind;
  color: FrameColor;
  security: boolean;
}) {
  const box = bottomBox(kind, color, security);
  return box ? <Layer src={box.src} at={box.rect} /> : null;
}

/**
 * One line of text squeezed horizontally into `width` (card-creator's `textLine`): left-aligned at
 * x, "middle" baseline at y, 95 px.
 */
function FitLine({
  x,
  y,
  width,
  base = 'middle',
  children,
}: {
  x: number;
  y: number;
  width: number;
  base?: CanvasBaseline;
  children: ReactNode;
}) {
  const ref = useSqueeze(`${x},${y},${width}`, false);
  const baseline = glyphBaseline(y, 95, base);
  return (
    <Box at={[x, baseline - 190, width, 190]} className="flex items-end">
      <div
        ref={ref}
        className={`w-(--name-w,auto) shrink-0 font-cousine text-[17px] leading-none font-bold whitespace-nowrap text-white ${TRIM}`}
      >
        <span className="inline-block origin-left [transform:scaleX(var(--squeeze,1))]">
          {children}
        </span>
      </div>
    </Box>
  );
}

/** Octagon / cut-corner polygons of the dual boxes (canvas points). */
const DX = 167;
const DW = 2650;
const octagon = (y: number, h: number, c: number) =>
  `${DX + c},${y} ${DX + DW - c},${y} ${DX + DW},${y + c} ${DX + DW},${y + h - c} ${DX + DW - c},${y + h} ${DX + c},${y + h} ${DX},${y + h - c} ${DX},${y + c}`;

/**
 * Dual name box (Digimon side, card colours) and dual box (Option name strip + option part,
 * option colours), the "Use" box with the cost and the colour bars: card-creator draws these in
 * code; rebuilt here as SVG in canvas units.
 */
function DualBoxes({
  card,
  colors,
  options,
}: {
  card: Card;
  colors: FrameColor[];
  options: FrameColor[];
}) {
  const y0 = DUAL_NAME_Y;
  const y1 = DUAL_BOX_Y;
  const c = 37.5;
  const black = colors[0] === 'Black' ? '#ffffff' : '#000000';
  const levelBlack = `${DX + 25},${y0 + 25} ${DX + 405},${y0 + 25} ${DX + 430},${y0 + 50} ${DX + 430},${y0 + 235} ${DX + DW},${y0 + 235} ${DX + DW},${y0 + 260} ${DX + DW - 50},${y0 + 310} ${DX + 50},${y0 + 310} ${DX},${y0 + 260} ${DX},${y0 + 50}`;
  const nameStrip = `${DX + c},${y1} ${DX + DW - c},${y1} ${DX + DW},${y1 + c} ${DX + DW},${y1 + 172} ${DX},${y1 + 172}`;
  const optionPart = `${DX},${y1 + 184} ${DX + DW},${y1 + 184} ${DX + DW},${y1 + 742 - c} ${DX + DW - c},${y1 + 742} ${DX + c},${y1 + 742} ${DX},${y1 + 742 - c}`;
  const colorBox = `${DX + DW - 331},${y1} ${DX + DW - c},${y1} ${DX + DW},${y1 + c} ${DX + DW},${y1 + 172} ${DX + DW - 331},${y1 + 172}`;
  const useBox = `${DX + c},${y1} ${DX + 344},${y1} ${DX + 344},${y1 + 172} ${DX},${y1 + 172} ${DX},${y1 + c}`;
  return (
    <>
      <Slices colors={colors}>
        {(color) => (
          <CanvasSvg>
            <polygon points={octagon(y0, 310, 50)} fill={DRAWN_COLOR[color]} />
          </CanvasSvg>
        )}
      </Slices>
      <CanvasSvg>
        <polygon points={levelBlack} fill={black} />
      </CanvasSvg>
      <Slices colors={options}>
        {(color) => (
          <CanvasSvg>
            <polygon points={nameStrip} fill={DRAWN_COLOR[color]} />
            <polygon points={optionPart} fill={DRAWN_COLOR[color]} />
          </CanvasSvg>
        )}
      </Slices>
      <CanvasSvg testId="custom-card-dual-bars">
        <defs>
          <linearGradient id="cc-use-shade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b9b9b9" />
            <stop offset="0.25" stopColor="#D3D3D3" />
            <stop offset="0.8" stopColor="#D3D3D3" />
            <stop offset="1" stopColor="#a9a9a9" />
          </linearGradient>
          <radialGradient id="cc-use-cost" cx="0.5" cy="0.5" r="0.55">
            <stop offset="0" stopColor="rgba(69,103,161,0.57)" />
            <stop offset="0.3" stopColor="rgba(69,103,161,0.72)" />
            <stop offset="0.4" stopColor="#224d8e" />
            <stop offset="0.9" stopColor="#020e1f" />
          </radialGradient>
        </defs>
        <polygon points={colorBox} fill="#101010" />
        {BAR_COLORS.map((color, i) => {
          const left = DX + DW - 331 + 42 * 0.65 + i * 42;
          const top = y1 + 12;
          const w = i === 6 ? 35 : 30;
          const points =
            i === 6
              ? `${left},${top} ${left + w},${top + w} ${left + w},${top + 140} ${left},${top + 140}`
              : `${left},${top} ${left + w},${top} ${left + w},${top + 140} ${left},${top + 140}`;
          return (
            <polygon
              key={color}
              points={points}
              fill={options.includes(color) ? DRAWN_COLOR[color] : '#bbb'}
              stroke="#888"
              strokeWidth={6}
            />
          );
        })}
        <polygon points={useBox} fill="url(#cc-use-shade)" />
        <rect
          x={DX + 240}
          y={y1}
          width={200}
          height={172}
          rx={50}
          fill="url(#cc-use-cost)"
          stroke="grey"
          strokeWidth={15}
        />
      </CanvasSvg>
      <TextAt
        x={DX + 50}
        y={y1 + 110}
        size={100}
        base="alphabetic"
        align="left"
        width={300}
        className="font-frutiger text-[21.2px] font-bold text-black"
      >
        Use
      </TextAt>
      {card.playCost !== null && (
        <TextAt
          x={DX + 340}
          y={3375}
          size={180}
          width={200}
          testId="custom-card-cost"
          data-colors={colors.length}
          className="font-sans text-[38.1px] font-bold text-white [text-shadow:0_0_2px_#d4dbfd]"
        >
          {card.playCost}
        </TextAt>
      )}
      <Layer src={ARTS_BAR_SRC} at={ARTS_BAR} />
    </>
  );
}

const DUAL_TOP = cousineTop(blockTop(3600, 76.5), 16.2, 14);

/**
 * The Arts line at card-creator's (225, 4017.5, "bottom", 80 px): the "[Arts Digivolve]" text,
 * then the reminder squeezed into what is left up to x 2590 (card-creator puts it right after the
 * Arts text; measured here, Cousine's width differs from card-creator's estimate).
 */
function ArtsLine({ text }: { text: string }) {
  const ref = useSqueeze(text, false);
  const baseline = glyphBaseline(4017.5, 80, 'bottom');
  return (
    <Box
      at={[225, baseline - 190, 2590 - 225, 190]}
      testId="custom-card-arts"
      className="flex items-end gap-[6px] font-cousine leading-none font-bold whitespace-nowrap text-white"
    >
      <span className={`shrink-0 text-[14.5px] ${TRIM}`}>
        <Effect text={text.trim()} />
      </span>
      <div className="min-w-0 flex-1">
        <div ref={ref} className={`w-(--name-w,auto) text-[14px] ${TRIM}`}>
          <span className="inline-block origin-left [transform:scaleX(var(--squeeze,1))]">
            ({' '}
            <i>
              Instead of trashing after use, your cards may digivolve into this card without paying
              the cost
            </i>{' '}
            )
          </span>
        </div>
      </div>
    </Box>
  );
}

/** Dual texts: Option name, option effect (+ inherited / security), the Arts line. */
function DualTexts({ card, options }: { card: Card; options: FrameColor[] }) {
  const [, optionName] = card.name.split('/');
  const optionText = [card.optionCardEffect, card.inheritedEffect, card.securityEffect].filter(
    (t): t is string => !!t,
  );
  return (
    <>
      <Name
        text={optionName?.trim() || 'Option'}
        colors={options}
        centerY={3355}
        italic
        small
        testId="custom-card-option-name"
      />
      {optionText.length > 0 && (
        <Box
          at={[200, DUAL_TOP, 2600, 3870 - DUAL_TOP]}
          testId="custom-card-dual"
          data-fit-box="optionCardEffect"
          data-tone={bottomTone(options)}
          className={`font-cousine text-[14px] leading-[17px] font-bold ${TRIM_TOP} ${WRAP} data-[density=dense]:pt-[1px] data-[density=dense]:text-[12.5px] data-[density=dense]:leading-[15.5px] data-[density=tight]:pt-[2px] data-[density=tight]:text-[11px] data-[density=tight]:leading-[13.5px] ${BOTTOM_TONES}`}
        >
          <div data-fit-content className="flex flex-col">
            {optionText.map((text, i) => (
              <div key={i}>
                <Effect text={text} />
              </div>
            ))}
          </div>
        </Box>
      )}
      {card.dualEffect && <ArtsLine text={card.dualEffect} />}
    </>
  );
}

/**
 * The rendered custom card (ADR-088): digi-lov's frame images (via card-creator) composited by
 * our own code at card-creator's positions, in card-creator's layer order, with our texts on top (app fonts, the app's effect
 * markup). Multi-colour cards split the coloured frame parts into equal vertical strips. Pure
 * presentation: card + art view in.
 */
export function CustomCardPreview({
  card,
  art,
  src,
  creator,
  onFit,
}: {
  card: Card;
  art: ArtView;
  src: string;
  /** Display name of the logged-in creator, credited after the illustrator. */
  creator?: string | null;
  /** Hears the fields whose text does not fit the card (ADR-092) whenever that list changes. */
  onFit?: (overflow: readonly TextField[]) => void;
}) {
  const fit = useFitScale();
  const fitted = useCardFit(onFit);
  const kind = frameKind(card);
  const traits = typeTraits(card.cardType);
  const colors = frameColors(card.color);
  const first = colors[0]!;
  const last = colors[colors.length - 1]!;
  const options = optionColors(card);
  const circles = traits.digivolve ? digivolveCircles(card.digivolveConditions) : [];
  const overflow = overflowValue(card.aceEffect);
  const withTraits = hasTraits(card);
  const dual = kind === 'dual';

  // Bottom box: inherited wins, else security (card-creator shows one of them).
  const bottomText =
    dual || kind === 'mega' || kind === 'link'
      ? null
      : (card.inheritedEffect ?? card.securityEffect);
  const securityBox = !card.inheritedEffect && !!card.securityEffect;
  const ess = src ? artCropOf(card) : null;
  const thumb = ess && <EssThumb src={src} at={ess.rect} rotated={ess.rotated} art={art} />;
  const anchor = bottomTextAnchor(kind, withTraits);
  const bottomTop = cousineTop(blockTop(anchor.y, 90.5), 19.2, 17);
  // A security effect beside an inherited effect has no frame box; it joins the main text.
  const extraSecurity =
    !dual && card.inheritedEffect && card.securityEffect ? card.securityEffect : null;

  const main = mainBaseline(kind);
  const mainTop = cousineTop(blockTop(main, 90.5) - MAIN_NUDGE, 19.2, 17);
  const footer = footerBaseline(kind);
  const [rarityX, rarityY] = rarityCenter(kind, withTraits, card.rarity ?? '');
  const typeLabel =
    card.cardType === 'Digimon/Option' ? 'DIGIMON / OPTION' : card.cardType.toUpperCase();
  const specials = (
    [
      // Nearest to the main text first (column-reverse): DNA, special digivolve, burst.
      ['dnaDigivolve', 'custom-card-dna', 'dna'],
      ['specialDigivolve', 'custom-card-special-digivolve', 'bubble'],
      ['burstDigivolve', 'custom-card-burst', 'double'],
    ] as const
  ).filter(([field]) => card[field]);
  const xros = card.assembly ?? card.digiXros;
  const hasMain =
    !!card.mainEffect ||
    !!extraSecurity ||
    (!dual && (!!card.optionCardColorRequirement || !!card.optionCardEffect));

  return (
    <div ref={fit} data-testid="custom-card-preview" className="relative aspect-[63/88] w-full">
      <article
        ref={fitted}
        aria-label={`Card preview: ${card.name || 'unnamed card'}`}
        data-testid="custom-card"
        data-card-type={card.cardType}
        data-frame={kind}
        className={`absolute top-0 left-0 h-[880px] w-[630px] origin-top-left overflow-hidden rounded-[3px] bg-[#101014] font-sans shadow-[0_12px_40px_rgba(0,0,0,0.55)] [scale:var(--card-scale,0.5)] ${colorVars(colors)}`}
      >
        {/* Art, shell (Dual: per-colour shells), outlines + borders. */}
        <Art src={src} art={art} type={card.cardType} />
        {dual ? (
          <Slices colors={colors}>
            {(c) => <Layer src={dualShellSrc(c)} at={[0, 0, CANVAS_W, CANVAS_H]} />}
          </Slices>
        ) : (
          <>
            {kind === 'ace' ? (
              <Slices colors={colors}>
                {(c) => <Layer src={aceShellSrc(c)} at={[0, 0, CANVAS_W, CANVAS_H]} />}
              </Slices>
            ) : kind === 'ace-mega' ? (
              // The Mega shell's long window above the lengthened border (y 3375), the Digimon
              // shell's closed bottom below it: the art fills the window down to the outline.
              <>
                <Layer
                  src={shellSrc('mega')}
                  at={[0, 0, CANVAS_W, CANVAS_H]}
                  className="[clip-path:inset(0_0_18.5%_0)]"
                />
                <Layer
                  src={shellSrc('digimon')}
                  at={[0, 0, CANVAS_W, CANVAS_H]}
                  className="[clip-path:inset(81.5%_0_0_0)]"
                />
              </>
            ) : (
              <Layer src={shellSrc(kind)} at={[0, 0, CANVAS_W, CANVAS_H]} />
            )}
            <Slices colors={isOption(kind) ? [first] : colors}>
              {(c) => <Outline kind={kind} color={c} />}
            </Slices>
          </>
        )}

        {/* Card type in the top notch, eggs too (human 2026-12-31). */}
        <TextAt
          x={1480}
          y={170}
          size={75}
          base="bottom"
          width={1000}
          testId="custom-card-type-label"
          data-ink={card.cardType === 'Option' ? 'light' : 'dark'}
          className="font-sans text-[15.9px] font-semibold tracking-[1px] [paint-order:stroke_fill] data-[ink=dark]:text-[#2a2a2a] data-[ink=dark]:[-webkit-text-stroke:3px_#fff] data-[ink=light]:text-white"
        >
          {typeLabel}
        </TextAt>

        {/* Pen and credits along the right edge, reading upwards (mark low, illustrator high). */}
        <Layer src={PEN_SRC} at={PEN} />
        <Box
          at={[2870, 611, 60, 3110 - 611]}
          className="flex rotate-180 justify-between font-sans text-[11.7px] leading-none text-white [writing-mode:vertical-rl] [-webkit-text-stroke:3px_#000] [paint-order:stroke_fill]"
        >
          <span>FAN-MADE · NOT AN OFFICIAL CARD</span>
          <span data-testid="custom-card-illustrator">
            {card.illustrator ?? ''}
            {creator && (
              <>
                {card.illustrator ? ' ' : ''}
                <UserCredit name={creator} />
              </>
            )}
          </span>
        </Box>

        {/* Bottom boxes, ACE box, ESS, link parts, name bars, traits bar. */}
        {!dual && (
          <Slices colors={colors}>
            {(c) => <BottomFrame kind={kind} color={c} security={securityBox} />}
          </Slices>
        )}
        {overflow !== null && isAce(kind) && <AceSection kind={kind} overflow={overflow} />}
        {kind === 'link' ? <LinkSection card={card} colors={colors} thumb={thumb} /> : thumb}
        <div data-testid="custom-card-band" data-colors={colors.length}>
          {dual ? (
            <DualBoxes card={card} colors={colors} options={options} />
          ) : (
            <Slices colors={colors}>
              {(c) => <Layer src={nameSrc(kind, c)} at={nameRect(kind)} />}
            </Slices>
          )}
        </div>
        {traitsBarShown(kind, withTraits) && (
          <Layer src={traitsBarSrc(first)} at={traitsBarRect(kind)} />
        )}

        {/*
          Rule / DigiXros at card-creator's "bottom": the rule on one line, right-aligned; the
          DigiXros line left, one line above the rule when both are there (more lines grow upwards).
        */}
        {(xros || card.rule) && (
          <Box
            at={[270, glyphBaseline(footer, 72, 'bottom') + 42 - 600, 2400, 600]}
            data-fit-footer
            className={`flex flex-col items-start justify-end font-cousine text-[16px] leading-[1.2] font-bold ${WRAP} ${WHITE_EDGE} ${NO_CHIP_STROKE}`}
          >
            {xros && (
              <SpecialBox
                kind="bubble"
                text={xros}
                testId={card.assembly ? 'custom-card-assembly' : 'custom-card-digixros'}
              />
            )}
            {card.rule && <RuleLine text={card.rule} option={isOption(kind)} />}
          </Box>
        )}

        {/* Cost / digivolve circles. */}
        {circles.map((circle, j) => (
          <DigivolveCircle key={j} circle={circle} j={j} />
        ))}
        {dual && <Layer src={cantPlaySrc(first)} at={CANT_PLAY} />}
        {dual && (
          <TextAt
            x={620}
            y={120}
            size={60}
            width={900}
            data-tone={darkOn(first) ? 'dark' : 'light'}
            className="font-frutiger text-[12.7px] font-bold text-white italic data-[tone=dark]:text-black"
          >
            Can&apos;t play to the field.
          </TextAt>
        )}
        {(traits.playCost || kind === 'egg') && (
          <CostCircle kind={kind} cost={traits.playCost ? card.playCost : null} colors={colors} />
        )}

        {traits.dp && card.dp !== null && <Dp dp={card.dp} />}
        {traits.level && <Level kind={kind} level={card.level} firstColor={first} />}
        <Name
          text={dual ? (card.name.split('/')[0] ?? '') : card.name}
          colors={colors}
          centerY={nameCenterY(kind, withTraits)}
          ace={overflow !== null}
          testId="custom-card-name"
        />

        <TextAt
          x={2752}
          y={numberCenterY(kind, card)}
          size={100}
          align="right"
          width={1200}
          testId="custom-card-number"
          data-tone={darkOn(last) ? 'dark' : 'light'}
          className="font-sans text-[21.2px] font-medium text-white data-[tone=dark]:text-black"
        >
          {card.cardNumber}
        </TextAt>
        {card.rarity && (
          <Box
            at={[rarityX - 80, rarityY - 40, (card.rarity.length > 2 ? 40 : 0) + 160, 80]}
            className="flex items-center justify-center"
          >
            <span
              data-tone={darkOn(last) ? 'dark' : 'light'}
              className="flex h-full min-w-[17px] items-center justify-center rounded-full bg-white px-[4px] text-[14.8px] leading-none font-bold text-black data-[tone=dark]:bg-black data-[tone=dark]:text-white"
            >
              <span className={TRIM}>{card.rarity}</span>
            </span>
          </Box>
        )}
        {(withTraits || traitsBarShown(kind, withTraits)) && (
          <TextAt
            x={2796}
            y={traitsCenterY(kind, card)}
            size={54}
            align="right"
            width={2200}
            testId="custom-card-info"
            data-tone={first === 'Black' ? 'dark' : 'light'}
            className="font-frutiger text-[12.7px] [word-spacing:-1.3px] font-bold whitespace-pre text-white data-[tone=dark]:text-black"
          >
            <span className="inline-block origin-right [transform:scale(1.1,0.9)]">
              {traitsLine(card)}
            </span>
          </TextAt>
        )}

        {/*
          Main effect: first baseline per type, flowing down; special lines stacked above. Fitted
          (ADR-092): the size steps down until it has at most 7 lines, and the block (with the
          special lines) shifts up until its last line ends above the window's bottom edge or the
          rule / DigiXros footer.
        */}
        <Box
          at={[250, mainTop, 2450, CANVAS_H - main]}
          data-fit-main="mainEffect"
          data-fit-limit={mainEffectLimit(kind)}
          className={`translate-y-[calc(var(--fit-shift,0px)*-1)] font-cousine text-[17px] leading-[22.5px] font-bold text-white ${TRIM_TOP} ${WRAP} data-[density=dense]:pt-[1.35px] data-[density=dense]:text-[15px] data-[density=dense]:leading-[20px] data-[density=tight]:pt-[2.7px] data-[density=tight]:text-[13px] data-[density=tight]:leading-[17.5px] ${BLACK_HAIRLINE} ${NO_CHIP_STROKE}`}
        >
          <div
            data-fit-stack
            className="absolute inset-x-0 bottom-[calc(100%+13px)] flex flex-col-reverse gap-[5px] [-webkit-text-stroke:0]"
          >
            {specials.map(([field, testId, look]) => (
              <SpecialBox key={field} kind={look} text={card[field]!} testId={testId} />
            ))}
          </div>
          {hasMain && (
            <div data-testid="custom-card-main" data-fit-content className="flex flex-col">
              {!dual && card.optionCardColorRequirement && (
                <div className="text-[0.85em]">
                  <Effect text={`Option Color: ${card.optionCardColorRequirement}`} />
                </div>
              )}
              {card.mainEffect && (
                <div>
                  <Effect text={card.mainEffect} />
                </div>
              )}
              {!dual && card.optionCardEffect && (
                <div>
                  <Effect text={card.optionCardEffect} />
                </div>
              )}
              {extraSecurity && (
                <div data-testid="custom-card-security">
                  <Effect text={extraSecurity} />
                </div>
              )}
            </div>
          )}
        </Box>

        {/* Bottom texts per type. */}
        {/* Fitted (ADR-092): steps down in size until it ends above its box's bottom edge. */}
        {bottomText && (
          <Box
            at={[
              anchor.x,
              bottomTop,
              2100 - 2 * (anchor.x - 700),
              bottomTextLimit(kind, securityBox) - bottomTop,
            ]}
            testId={securityBox ? 'custom-card-security' : 'custom-card-inherited'}
            data-fit-box={securityBox ? 'securityEffect' : 'inheritedEffect'}
            data-tone={bottomTone(colors)}
            className={`font-cousine text-[17px] leading-[22.5px] font-bold ${TRIM_TOP} ${WRAP} data-[density=dense]:pt-[1.35px] data-[density=dense]:text-[15px] data-[density=dense]:leading-[20px] data-[density=tight]:pt-[2.7px] data-[density=tight]:text-[13px] data-[density=tight]:leading-[17.5px] ${BOTTOM_TONES}`}
          >
            <div data-fit-content>
              <Effect text={bottomText} />
            </div>
          </Box>
        )}
        {kind === 'link' && <LinkTexts card={card} colors={colors} />}
        {dual && <DualTexts card={card} options={options} />}
      </article>
    </div>
  );
}
