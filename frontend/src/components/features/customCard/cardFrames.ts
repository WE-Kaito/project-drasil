import type { Card } from '@drasil/shared';
import { FRAME_COLORS, frameColors, type FrameColor } from './customCardModel';

/**
 * Frame layout of the custom card preview (ADR-088): which frame image goes where for which card.
 *
 * The frame artwork is digi-lov's, taken from the card-creator project. Every position below is
 * card-creator's, in its 2977 × 4141 px canvas ("canvas units"), so a card can be compared with
 * card-creator 1:1; the preview turns them into percentages of the card box. Our own code: only
 * card-creator's layout (which layer, where) was read, nothing was copied.
 */

/** Canvas size the frames were drawn for. */
export const CANVAS_W = 2977;
export const CANVAS_H = 4141;

/** A box on the canvas: x, y, width, height in canvas units. */
export type Rect = readonly [x: number, y: number, w: number, h: number];

/**
 * card-creator's card types (its radio buttons): MONSTER, MEGA (Lv.6+ without inherited effect),
 * ACE (+ its Lv.6 / 7 variant), LINK, DUAL, EGG, TAMER / OPTION with or without inherited effect.
 */
export type FrameKind =
  | 'digimon'
  | 'mega'
  | 'ace'
  | 'ace-mega'
  | 'link'
  | 'dual'
  | 'egg'
  | 'tamer'
  | 'tamer-inherit'
  | 'option'
  | 'option-inherit';

/** card-creator's "auto" type detection, on our `Card`. */
export function frameKind(card: Card): FrameKind {
  switch (card.cardType) {
    case 'Digi-Egg':
      return 'egg';
    case 'Tamer':
      return card.inheritedEffect ? 'tamer-inherit' : 'tamer';
    case 'Option':
      return card.inheritedEffect ? 'option-inherit' : 'option';
    case 'Digimon/Option':
      return 'dual';
  }
  const high = (card.level ?? 0) >= 6;
  // card-creator lets ACE win over Link and then still draws Link parts on top; we keep the Link
  // layout for that (rare) combination and show only the ACE mark by the name.
  if (card.linkDP !== null) return 'link';
  if (card.aceEffect) return high ? 'ace-mega' : 'ace';
  if (high && !card.inheritedEffect) return 'mega';
  return 'digimon';
}

const DIR = '/custom-card/frames';
const slug = (color: string) => color.toLowerCase();

export const isPlain = (kind: FrameKind) =>
  kind === 'tamer' || kind === 'tamer-inherit' || kind === 'option' || kind === 'option-inherit';
export const isOption = (kind: FrameKind) => kind === 'option' || kind === 'option-inherit';
export const isAce = (kind: FrameKind) => kind === 'ace' || kind === 'ace-mega';
const isEggLike = (kind: FrameKind) =>
  kind === 'egg' || kind === 'tamer' || kind === 'tamer-inherit';
/** Kinds whose window outline is lengthened downwards (card-creator: MEGA, ACE Lv.6 / 7). */
export const isTall = (kind: FrameKind) => kind === 'mega' || kind === 'ace-mega';

/** Form / attribute / traits present (card-creator's `has_traits`). */
export const hasTraits = (card: Card) =>
  !!card.stage || !!card.attribute || card.digiType.some((t) => t.trim() !== '');

/** The full-card colour-independent shell (Dual: per-colour shells instead, `dualShellSrc`). */
export function shellSrc(kind: FrameKind): string {
  switch (kind) {
    case 'mega':
      return `${DIR}/shell-mega.webp`;
    case 'egg':
      return `${DIR}/shell-egg.webp`;
    case 'tamer':
    case 'tamer-inherit':
      return `${DIR}/shell-tamer.webp`;
    case 'option':
    case 'option-inherit':
      return `${DIR}/shell-option.webp`;
    default:
      return `${DIR}/shell-digimon.webp`;
  }
}
/**
 * ACE frame (card-creator's default "aceFrame"): one coloured background per card colour (vertical
 * strips), edited scans of official cards with their art window cut out. card-creator has no Lv.6 / 7
 * variant files; for ACE Lv.6+ we join the Mega shell's long window (above the lengthened border)
 * with the Digimon shell's closed bottom, so the art reaches down to the lengthened outline.
 */
export const aceShellSrc = (color: FrameColor) => `${DIR}/ace-${slug(color)}.webp`;
/** Dual frame: one coloured border overlay per card colour (vertical strips). */
export const dualShellSrc = (color: FrameColor) => `${DIR}/dual-${slug(color)}.webp`;
/** Dual "Can't play to the field." banner, first colour. */
export const cantPlaySrc = (color: FrameColor) => `${DIR}/cantplay-${slug(color)}.webp`;
export const CANT_PLAY: Rect = [175, 50, 850, 270];

/** Window outline, one per colour (Options: one neutral outline; Dual: none). */
export function outlineSrc(kind: FrameKind, color: FrameColor): string {
  if (isOption(kind)) return `${DIR}/outline-option.webp`;
  return isEggLike(kind)
    ? `${DIR}/outline-egg-${slug(color)}.webp`
    : `${DIR}/outline-${slug(color)}.webp`;
}
/** Outline box (the outline art is 2709 × 3938, drawn 3950 high at 90 / 70.5). */
export const OUTLINE: Rect = [90, 70.5, (3950 * 2709) / 3938, 3950];
/**
 * Tall windows: the outline is drawn a second time, cut above canvas y 1172 and ~500 units lower,
 * which lengthens its side lines. The cut is 600 / 3938 of the outline's height.
 */
export const OUTLINE_EXTENSION: Rect = [90, 1172 - 600 * (3950 / 3938), OUTLINE[2], 3950];

/** Bottom edge of the window (Digimon kinds; eggs / tamers have it in their outline). */
export const borderSrc = (color: FrameColor) => `${DIR}/border-${slug(color)}.webp`;
export function borderRect(kind: FrameKind): Rect | null {
  const y: Partial<Record<FrameKind, number>> = {
    digimon: 3110,
    link: 3110,
    mega: 3610,
    ace: 3131,
    'ace-mega': 3341,
  };
  const top = y[kind];
  return top === undefined ? null : [166, top, 2637, 67.13];
}

/** Name bar (with the level box; Tamers / Options: plain bar). Not drawn for Dual. */
export const nameSrc = (kind: FrameKind, color: FrameColor) =>
  isPlain(kind) ? `${DIR}/name-plain-${slug(color)}.webp` : `${DIR}/name-${slug(color)}.webp`;
export function nameRect(kind: FrameKind): Rect {
  if (isPlain(kind)) return [164, 3095, (305 * 658) / 76, 305];
  if (kind === 'egg') return [164, 3061, (365 * 658) / 91, 365 * 1.03];
  if (kind === 'ace') return [160, 3215, (368 * 658) / 91, 368];
  if (kind === 'ace-mega') return [160, 3420, (368 * 658) / 91, 368];
  const y = kind === 'mega' || kind === 'link' ? 3685 : 3185;
  return [164, y, (364.2 * 658) / 91, 364.2];
}

/** Bar under the name that carries the traits: black (white on a black first colour). */
export const traitsBarSrc = (firstColor: FrameColor) =>
  `${DIR}/traits-bar-${firstColor === 'Black' ? 'white' : 'black'}.webp`;
export function traitsBarRect(kind: FrameKind): Rect {
  const [, y] = nameRect(kind);
  const offset = isPlain(kind) ? 252 : kind === 'egg' ? 278 : 273;
  return [162, y + offset, 658 * 4.015, 22 * 4.015 * 1.17];
}
/** Digimon always have the bar; Tamers, Options and eggs only with traits; Dual draws its own. */
export const traitsBarShown = (kind: FrameKind, traits: boolean) =>
  kind !== 'dual' && (traits || (!isPlain(kind) && kind !== 'egg'));

/** The box at the bottom (inherited / security frame), null when the layout has none. */
export function bottomBox(
  kind: FrameKind,
  color: FrameColor,
  hasSecurity: boolean,
): { src: string; rect: Rect } | null {
  const c = slug(color);
  const evo = hasSecurity ? `${DIR}/security-mon-${c}.webp` : `${DIR}/inherited-${c}.webp`;
  switch (kind) {
    case 'mega':
    case 'ace':
    case 'ace-mega':
    case 'dual':
    case 'link':
      return null;
    case 'egg':
      return { src: `${DIR}/inherited-egg-${c}.webp`, rect: [164, 3470, (720 * 658) / 179, 720] };
    case 'tamer':
    case 'option':
      return { src: `${DIR}/security-${c}.webp`, rect: [164, 3450, (740 * 658) / 183, 740] };
    case 'tamer-inherit':
    case 'option-inherit':
      return { src: evo, rect: [164, 3450, (735 * 658) / 183, 735] };
    default:
      return { src: evo, rect: [164, 3550, (735 * 658) / 183, 735] };
  }
}

/**
 * Art thumbnail ("ESS") in the inherited box's square; `rotated` for Link (in the DP tab); ACE: in
 * the ACE background's slot. card-creator hides it on Mega / ACE Lv.6+ / Tamer / Option / when there
 * is a security effect.
 */
export function essRect(
  kind: FrameKind,
  hasSecurity: boolean,
): { rect: Rect; rotated: boolean } | null {
  if (hasSecurity) return null;
  switch (kind) {
    case 'digimon':
      return { rect: [240, 3700, 350, 350], rotated: false };
    case 'egg':
      return { rect: [240, 3620, 350, 350], rotated: false };
    case 'tamer-inherit':
    case 'option-inherit':
      return { rect: [240, 3595, 350, 350], rotated: false };
    case 'link':
      return { rect: [2540, 3290, 150, 350], rotated: true };
    case 'ace':
      return { rect: [270, 3835, 250, 250], rotated: false };
    default:
      return null;
  }
}

/** Where `card` shows the small art crop, or null when its frame has none. */
export function artCropOf(card: Card) {
  const kind = frameKind(card);
  return essRect(kind, !!card.securityEffect || kind === 'tamer' || kind === 'option');
}

/** Link layout: plain coloured bar under the window, its dark requirement panel, the DP tab. */
export const linkBarSrc = (color: FrameColor) => `${DIR}/name-plain-${slug(color)}.webp`;
export const LINK_BAR: Rect = [164, 3210, (305 * 658) / 76, 305 * 1.5];
/** Requirement panel outline: cut top-left corner (canvas points). */
export const LINK_PANEL = '164,3284 219,3210 2530,3210 2530,3430 164,3430';
export const LINK_DP_TAB: Rect = [2530, 3210, 68 * 4.72, 98 * 4.72];
export const LINK_DP_SRC = `${DIR}/link-dp.webp`;

/** ACE overflow box (ACE mark + "Overflow 《 》") and the logo beside the name. */
export const ACE_BOX: Rect = [94, 3737, (326 * 801) / 95, 326];
/**
 * card-creator draws the ACE box at y 3737 also on its ACE background, which already prints an
 * overflow box (with its own "-3" text) at y 3579–3815, where card-creator writes its overflow
 * text: two boxes and doubled text. On the ACE background we lay the box exactly over the printed
 * one instead (measured), so card-creator's text positions land on a clean box.
 */
export const ACE_BOX_ON_ACE_FRAME: Rect = [99, 3523, 2755, 334];
export const ACE_BOX_SRC = `${DIR}/ace-box.webp`;
export const ACE_LOGO_SRC = `${DIR}/ace-logo.webp`;

/** Cost circle: ring by type, plus one colour arc per card colour (each arc has its own place). */
export const COST: Rect = [90, 72, 500, 500];
export function costSrc(kind: FrameKind, hasCost: boolean): string {
  if (kind === 'dual') return `${DIR}/cost-dual.webp`;
  if (!hasCost || kind === 'egg') return `${DIR}/cost-egg.webp`;
  if (isOption(kind)) return `${DIR}/cost-option.webp`;
  return `${DIR}/cost.webp`;
}
export const costArcSrc = (color: FrameColor) => `${DIR}/cost-ring-${slug(color)}.webp`;

/** Digivolve circles, stacked under the cost: ring, colour pie, colour arcs. */
export const EVO_STEP = 370;
export const evoRingRect = (j: number): Rect => [90, 672 + j * EVO_STEP, 440, 440];
export const evoFrameSrc = (j: number) =>
  j === 0 ? `${DIR}/evo-frame.webp` : `${DIR}/evo-frame-plain.webp`;
/** The disc (and its highlight) sits 1 design px up and left of card-creator's place (human 2026-12-07). */
export const EVO_DISC_LIFT = CANVAS_W / 630;
/** The pie is a 280 px disc, cut to a circle of 47 % radius. */
export const evoDiscRect = (j: number): Rect => [
  210 - EVO_DISC_LIFT,
  790 - EVO_DISC_LIFT + j * EVO_STEP,
  280,
  280,
];
/**
 * Arc overlay: the same 168 × 164 layout as the ring art, so it sits on the ring's own rect and
 * the arcs lie on the ring segments. (card-creator's canvas call draws it at 88, 670, 388 × 368,
 * which leaves the arcs up to 50 units left of their segments; human 2026-12-07.)
 */
export const evoArcRect = (j: number): Rect => evoRingRect(j);
export const evoDiscSrc = (color: string) => `${DIR}/evo-${slug(color)}.webp`;
export const evoArcSrc = (color: string) => `${DIR}/evo-ring-${slug(color)}.webp`;

/** Special digivolve / DigiXros (bubble), burst (double bubble), DNA (two-colour box). */
export const BUBBLE_SRC = `${DIR}/bubble.webp`;
export const DOUBLE_BUBBLE_SRC = `${DIR}/doublebubble.webp`;
export const dnaBoxSrc = (color: string) => `${DIR}/dna-${slug(color)}.webp`;
/** Credit pen on the right edge. */
export const PEN: Rect = [2890 - (51 * 1.2) / 2, 530 - (122 * 1.2) / 2, 51 * 1.2, 122 * 1.2];
export const PEN_SRC = `${DIR}/pen.webp`;
export const ARTS_BAR_SRC = `${DIR}/arts-bar.webp`;

/* ---- Text positions (card-creator's offsets per type) ---------------------------------- */

/** card-creator's `delta_y` of the name line (also moves rarity and traits). */
export function nameDelta(kind: FrameKind, traits: boolean): number {
  let delta = 0;
  if (isPlain(kind) || kind === 'egg') delta = -125;
  else if (kind === 'mega' || kind === 'link') delta = 500;
  else if (kind === 'dual') delta = -282;
  else if (isAce(kind)) delta = 30;
  if (!traits) delta += 30;
  if (kind === 'ace-mega') delta += 200;
  return delta;
}
/** Centre line of the name (`middle` baseline at 3328 + delta). */
export const nameCenterY = (kind: FrameKind, traits: boolean) => 3328 + nameDelta(kind, traits);

/** "Lv." baseline (x 250). */
export function levelBaseline(kind: FrameKind): number {
  const offset: Partial<Record<FrameKind, number>> = {
    'ace-mega': 200,
    egg: -110,
    mega: 500,
    link: 500,
    dual: -300,
  };
  return 3500 + (offset[kind] ?? 0) + (isAce(kind) ? 40 : 0);
}

/** Card number: vertical centre (right edge ~2710). */
export function numberCenterY(kind: FrameKind, card: Card): number {
  // card-creator guesses "Mega layout" from the stage text ("Mega", no inherited) or a link text;
  // a Lv.6 card of another stage then gets the number over the art. We use the layout itself.
  const megaLike = kind === 'mega' || kind === 'link';
  let offset = 0;
  if (kind === 'egg') offset = 0;
  else if (kind === 'ace-mega') offset = 345;
  else if (kind === 'ace') offset = 145;
  else if (megaLike) offset = 610;
  // card-creator tests "Digimon / Option" (with spaces) while the data says "Digimon/Option", so its
  // intended -175 never applies and the number lands in the trait strip; we apply it.
  else if (kind === 'dual') offset = -175;
  else if (card.cardType === 'Digimon') offset = 120;
  return 3175 + offset;
}

/** Rarity pill centre: x 2520 (2500 for three letters), y 3300 + name delta + 100. */
export function rarityCenter(kind: FrameKind, traits: boolean, rarity: string): [number, number] {
  return [rarity.length > 2 ? 2500 : 2520, 3400 + nameDelta(kind, traits)];
}

/** Traits text: right edge 2805, vertical centre per card-creator's offsets. */
export function traitsCenterY(kind: FrameKind, card: Card): number {
  let delta = nameDelta(kind, hasTraits(card));
  if (isPlain(kind) || kind === 'egg') delta += 10;
  if (kind === 'dual') delta -= 32;
  const megaLike = kind === 'mega' || kind === 'link'; // see numberCenterY
  if (kind === 'egg') delta -= 10;
  else if (kind === 'ace-mega') delta += 35;
  else if (kind === 'ace') delta += 10;
  else if (megaLike) delta += 60;
  return 0.9 * (3880 + delta);
}

/** card-creator's `center`: pads to 16 characters, half the spare spaces (rounded down) each side. */
const center = (text: string) => {
  const pad = ' '.repeat(Math.max(0, Math.floor((16 - text.length) / 2)));
  return pad + text + pad;
};
/**
 * The traits line as card-creator spells it: form centred, attribute centred plus four spaces each
 * side, traits joined by "/" with three spaces before and five after, the parts joined by "|". The
 * trailing spaces are part of it: the line is right-aligned with them.
 */
export function traitsLine(card: Card): string {
  const types = card.digiType.map((t) => t.trim()).filter(Boolean);
  const parts: string[] = [];
  if (card.stage) parts.push(center(card.stage));
  if (card.attribute) parts.push(`    ${center(card.attribute)}    `);
  if (types.length > 0) parts.push(`   ${types.join('/')}     `);
  return parts.join('|');
}

/** First baseline of the main effect (it flows down from there, special lines stack above). */
export function mainBaseline(kind: FrameKind): number {
  let bottom = 72 + 2760;
  if (kind === 'egg' || isPlain(kind)) bottom -= 640;
  else if (kind === 'dual') bottom -= 782;
  else if (kind === 'digimon' || kind === 'link') bottom -= 500;
  else if (isAce(kind)) bottom -= 280;
  return bottom + 800 - 640 + 80;
}
/**
 * Baseline of the rule / DigiXros line: card-creator's `bottom`, but never below the art window
 * (card-creator's value puts it into the name bar on an ACE below Lv.6).
 */
export const footerBaseline = (kind: FrameKind) =>
  Math.min(mainBaseline(kind) - 80 + 640 - 10, mainEffectLimit(kind) - 15);

/**
 * Lowest canvas y the main effect's last line may reach (ADR-092): just above the bottom edge of
 * the art window, measured on the frame images (first opaque row): the window border (Digimon /
 * Link 3152, Mega 3652, ACE 3173, ACE Lv.6+ 3383), the egg / Tamer / Option outline's bottom
 * stroke (3009), the Dual name box (2938). A rule / DigiXros footer lowers nothing: the preview
 * stops the text above the footer's own top instead.
 */
export function mainEffectLimit(kind: FrameKind): number {
  const gap = 12;
  if (kind === 'dual') return DUAL_NAME_Y - gap;
  const border = borderRect(kind);
  // The border image has 42 transparent units above its opaque edge.
  if (border) return border[1] + 42 - gap;
  return 3009 - gap;
}

/**
 * Lowest canvas y of the inherited / security text (ADR-092): above the inner bottom edge of its
 * frame box (security boxes end at 4024, the egg's inherited box at 4041, measured), else above the
 * card's bottom edge (Digimon / Tamer / Option inherited boxes and ACE run off the card).
 */
export function bottomTextLimit(kind: FrameKind, security: boolean): number {
  if (kind === 'egg') return 4041 - 45;
  if (security || kind === 'tamer' || kind === 'option') return 4024 - 45;
  return 4100;
}

/** Inherited / security text: first baseline and left edge (width 2100 − 2 · dx). */
export function bottomTextAnchor(kind: FrameKind, traits: boolean): { x: number; y: number } {
  if (isPlain(kind) || kind === 'egg') return { x: 700, y: 3640 };
  if (isAce(kind)) {
    const d = nameDelta(kind, traits);
    return { x: 700 + 2 * (d - 60), y: 3740 + 2 * (d + 100) };
  }
  return { x: 700, y: 3740 };
}

/* ---- Dual ---------------------------------------------------------------------------------- */

/** Option-side colours: the option colour requirement's colours, else the card's colours. */
export function optionColors(card: Card): FrameColor[] {
  const named = (card.optionCardColorRequirement ?? '')
    .split(/[^A-Za-z]+/)
    .map((w) => FRAME_COLORS.find((c) => c.toLowerCase() === w.toLowerCase()))
    .filter((c): c is FrameColor => !!c);
  return named.length > 0 ? [...new Set(named)] : frameColors(card.color);
}

/** card-creator's colour values of the boxes it draws in code (dual name / option box). */
export const DRAWN_COLOR: Readonly<Record<FrameColor, string>> = {
  Red: '#D22E37',
  Blue: '#0096E2',
  Yellow: '#F6E01B',
  Green: '#459462',
  Black: '#201616',
  Purple: '#6053A0',
  White: '#ffffff',
};
/** Colour bars of the dual name strip, in card-creator's order. */
export const BAR_COLORS: readonly FrameColor[] = [
  'Red',
  'Blue',
  'Yellow',
  'Green',
  'Black',
  'Purple',
  'White',
];
/** Dual name box (Digimon side): octagon at y 2938, 2650 × 310, level box + trait strip in black. */
export const DUAL_NAME_Y = 2938;
/** Dual box (Option side) top: name strip 172 high, 12 gap, option part to 742. */
export const DUAL_BOX_Y = DUAL_NAME_Y + 310 + 37;
export const ARTS_BAR: Rect = [
  167 - 37.5 * 1.39,
  DUAL_BOX_Y + 742 - 37.5 * 9.95,
  2650 + 37.5 * 4.54,
  37.5 * 12.5,
];

/* ---- Multi-colour --------------------------------------------------------------------------- */

/**
 * Clip of colour slice `i` of `n`: the card is split into equal vertical strips, one per colour,
 * across the whole canvas width (card-creator's multi-colour look). Literal classes for Tailwind.
 */
const SLICES: readonly (readonly string[])[] = [
  [''],
  [''],
  ['[clip-path:inset(0_50%_0_0)]', '[clip-path:inset(0_0_0_50%)]'],
  [
    '[clip-path:inset(0_66.667%_0_0)]',
    '[clip-path:inset(0_33.333%_0_33.333%)]',
    '[clip-path:inset(0_0_0_66.667%)]',
  ],
  [
    '[clip-path:inset(0_75%_0_0)]',
    '[clip-path:inset(0_50%_0_25%)]',
    '[clip-path:inset(0_25%_0_50%)]',
    '[clip-path:inset(0_0_0_75%)]',
  ],
];
export const sliceClass = (i: number, n: number) => SLICES[n]?.[i] ?? '';

/**
 * Pie segment `i` of `n` of a digivolve disc: segments start at the upper left (-45°) and go
 * clockwise around the clip circle's centre (47 % / 47 % of the disc box). Literal mask classes for
 * Tailwind.
 */
const PIES: readonly (readonly string[])[] = [
  [''],
  [''],
  [
    '[mask-image:conic-gradient(from_-45deg_at_47%_47%,#000_0_180deg,transparent_0)]',
    '[mask-image:conic-gradient(from_135deg_at_47%_47%,#000_0_180deg,transparent_0)]',
  ],
  [
    '[mask-image:conic-gradient(from_-45deg_at_47%_47%,#000_0_120deg,transparent_0)]',
    '[mask-image:conic-gradient(from_75deg_at_47%_47%,#000_0_120deg,transparent_0)]',
    '[mask-image:conic-gradient(from_195deg_at_47%_47%,#000_0_120deg,transparent_0)]',
  ],
  [
    '[mask-image:conic-gradient(from_-45deg_at_47%_47%,#000_0_90deg,transparent_0)]',
    '[mask-image:conic-gradient(from_45deg_at_47%_47%,#000_0_90deg,transparent_0)]',
    '[mask-image:conic-gradient(from_135deg_at_47%_47%,#000_0_90deg,transparent_0)]',
    '[mask-image:conic-gradient(from_225deg_at_47%_47%,#000_0_90deg,transparent_0)]',
  ],
];
export const pieClass = (i: number, n: number) => PIES[n]?.[i] ?? '';

/**
 * card-creator's tint of a digivolve disc wedge, painted over the disc inside the wedge's clip, in
 * order: red gets a `color` fill, green a plain fill and a `luminosity` darkening, blue a
 * `luminosity` darkening; other colours none. Literal classes for Tailwind.
 */
const DISC_TINTS: Readonly<Record<string, readonly string[]>> = {
  Red: ['bg-[rgba(255,170,140,0.6)] mix-blend-color'],
  Green: ['bg-[rgba(91,161,117,0.8)]', 'bg-[rgba(70,70,70,0.5)] mix-blend-luminosity'],
  Blue: ['bg-[rgba(70,70,70,0.3)] mix-blend-luminosity'],
};
export const discTint = (color: string): readonly string[] => DISC_TINTS[color] ?? [];

/**
 * Name / evo-number colours (card-creator's rule): white; black when the card is only yellow /
 * white; white with a black edge when yellow / white is mixed with a darker colour.
 */
export function nameTone(colors: readonly string[]): 'light' | 'dark' | 'outlined' {
  const light = colors.filter((c) => c === 'Yellow' || c === 'White').length;
  if (light === colors.length) return 'dark';
  return light > 0 || colors.includes('All') ? 'outlined' : 'light';
}
/**
 * Inherited / security / link texts: white; black for a single yellow or white colour; black with
 * a white edge when several colours include yellow.
 */
export function bottomTone(colors: readonly FrameColor[]): 'light' | 'dark' | 'outlined' {
  if (colors.length === 1)
    return colors[0] === 'Yellow' || colors[0] === 'White' ? 'dark' : 'light';
  return colors.includes('Yellow') ? 'outlined' : 'light';
}
/** Card number / rarity pill: white on dark colours, black on yellow / white (last colour). */
export const darkOn = (color: FrameColor | undefined) => color === 'Yellow' || color === 'White';
