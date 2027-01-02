/*
 * Saved custom cards (ADR-091): the server-side shape check of a creator draft, the per-user
 * limit, the art view and the REST bodies of `/api/custom-cards` and `/api/admin/custom-cards`.
 */
import { CARD_TYPES } from '../decks/filter';
import { isCardRarity, type Card, type DigivolveCondition } from '../types/card';
import type { VerifyImageErrorCode } from './index';

/** Custom cards one user may own (human 2026-11-16). `POST /api/custom-cards` answers 409. */
export const MAX_CUSTOM_CARDS = 10;

/** Whether a user who owns `count` custom cards may create another one. */
export const customCardLimitReached = (count: number) => count >= MAX_CUSTOM_CARDS;

/** Saves (create + update) one user may make per `VERIFY_IMAGE_WINDOW_MS` (each one classifies). */
export const CUSTOM_CARD_SAVES_PER_WINDOW = 20;

/** Longest card name. */
export const CUSTOM_CARD_NAME_MAX = 60;
/** Longest effect text per field. */
export const CUSTOM_CARD_TEXT_MAX = 1000;
/** Longest short text (attribute, stage, trait, illustrator, colour names). */
export const CUSTOM_CARD_SHORT_MAX = 40;
export const CUSTOM_CARD_TRAITS_MAX = 6;
/** Colours per card: no real card of any type has more than three (human 2026-12-31; before: 4). */
export const CUSTOM_CARD_COLORS_MAX = 3;
export const CUSTOM_CARD_CONDITIONS_MAX = 4;
/**
 * Digivolve condition levels that are not numbers: the Appmon grades, written as the card data
 * writes them ("Ult." on a God Appmon; human 2027-01-02).
 */
export const CUSTOM_CARD_CONDITION_GRADES: readonly string[] = ['Stnd.', 'Sup.', 'Ult.', 'God'];

/** Colours a custom card (and a digivolve condition, plus "All") may have. */
export const CUSTOM_CARD_COLORS = [
  'Red',
  'Yellow',
  'Green',
  'Blue',
  'Purple',
  'Black',
  'White',
] as const;
const CONDITION_COLORS: readonly string[] = [...CUSTOM_CARD_COLORS, 'All'];

/** The creator's art view: offset in % of the card, zoom in % (the editor's slider ranges), turn. */
export interface CustomCardArt {
  x: number;
  y: number;
  scale: number;
  /**
   * Clockwise turn in whole degrees, -180 … 180 (human 2027-01-01; on 2026-12-31 only 90, 180 and
   * 270, see `customCardArtRotation`). Missing = 0: unturned art is sent and stored without it.
   */
  rotation?: number;
  /**
   * The small art crop (the picture in the inherited box and in a Link card's DP tab), moved in %
   * of the image, -40 … 40 (human 2027-01-01). Missing = 0, the default crop; 0 is not stored.
   */
  cropX?: number;
  cropY?: number;
}

export const CUSTOM_CARD_ART_OFFSET_MAX = 50;
export const CUSTOM_CARD_ART_SCALE_MIN = 50;
export const CUSTOM_CARD_ART_SCALE_MAX = 300;
export const CUSTOM_CARD_ART_ROTATION_MAX = 180;
/**
 * The crop is a tenth of the image, by default from 40 % to 50 %: moved by 40 it ends at the
 * image's edge on one side.
 */
export const CUSTOM_CARD_ART_CROP_MAX = 40;

/**
 * A stored art rotation in today's range: missing = 0, and 270 (the left quarter turn of cards
 * saved before the slider, 2026-12-31) is -90.
 */
export const customCardArtRotation = (rotation: number | undefined) =>
  rotation === 270 ? -90 : (rotation ?? 0);

/** Every effect text field of a custom card (normalised and length-checked on save). */
export const CUSTOM_CARD_EFFECT_FIELDS = [
  'mainEffect',
  'inheritedEffect',
  'aceEffect',
  'burstDigivolve',
  'digiXros',
  'dnaDigivolve',
  'securityEffect',
  'rule',
  'linkEffect',
  'linkRequirement',
  'assembly',
  'dualEffect',
  'optionCardColorRequirement',
  'optionCardEffect',
  'specialDigivolve',
] as const satisfies readonly (keyof Card)[];

/**
 * An effect text as it is stored and rendered: every line trimmed on both sides, lines that are
 * empty after trimming dropped (CRLF / CR count as line breaks), joined with `\n`. Idempotent; an
 * all-blank text becomes '' (a switched-on section stays a string, as an empty textarea is).
 */
export const normalizeEffectText = (text: string) =>
  text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');

/** `card` with every non-null effect text normalised (`normalizeEffectText`). */
export function normalizeEffectTexts(card: Card): Card {
  const next: Card = { ...card };
  for (const field of CUSTOM_CARD_EFFECT_FIELDS) {
    const text = card[field];
    if (typeof text === 'string') next[field] = normalizeEffectText(text);
  }
  return next;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A string of at most `max` characters, or null for null / undefined; `undefined` = invalid. */
function optText(value: unknown, max: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || [...value].length > max) return undefined;
  return value;
}

/**
 * An effect text, normalised first (`normalizeEffectText`) and then checked against `max`, so
 * blanks and empty lines never count towards the limit; null for null / undefined; `undefined` =
 * invalid.
 */
function optEffect(value: unknown, max: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const text = normalizeEffectText(value);
  return [...text].length > max ? undefined : text;
}

/** An integer in [min, max], or null for null / undefined; `undefined` = invalid. */
function optInt(value: unknown, min: number, max: number): number | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    return undefined;
  return value;
}

function parseCondition(value: unknown): DigivolveCondition | null {
  if (!isRecord(value)) return null;
  const { color, cost, level } = value;
  if (typeof color !== 'string' || !CONDITION_COLORS.includes(color)) return null;
  const c = optInt(cost, 0, 99);
  if (c === null || c === undefined) return null;
  // An Appmon grade, exactly as the card data writes it.
  if (typeof level === 'string' && CUSTOM_CARD_CONDITION_GRADES.includes(level))
    return { color, cost: c, level };
  // A level from 0 to 99 as text; as a number from a client before 2027-01-01.
  const l = typeof level === 'string' && /^\d{1,2}$/.test(level) ? Number(level) : level;
  const checked = optInt(l, 0, 99);
  if (checked === undefined) return null;
  return { color, cost: c, level: checked === null ? null : String(checked) };
}

/**
 * The server's check of a creator draft (ADR-091): a fresh `Card` built field by field from the
 * known fields only (unknown fields dropped), every value type- and length-checked; null when
 * anything is off. The number and image are not taken from the draft: `uniqueCardNumber` /
 * `cardNumber` are the placeholder `number` and `imgUrl` is empty (the server fills both);
 * `restrictions` is always null. The illustrator stays as entered; effect texts are stored
 * normalised (`normalizeEffectText`).
 */
export function parseCustomCard(raw: unknown, number = 'CUSTOM-XXX'): Card | null {
  if (!isRecord(raw)) return null;
  const name = optText(raw.name, CUSTOM_CARD_NAME_MAX);
  if (typeof name !== 'string' || name.trim() === '') return null;
  const cardType = raw.cardType;
  if (typeof cardType !== 'string' || !(CARD_TYPES as readonly string[]).includes(cardType))
    return null;

  const color = raw.color;
  if (
    !Array.isArray(color) ||
    color.length < 1 ||
    color.length > CUSTOM_CARD_COLORS_MAX ||
    !color.every(
      (c) => typeof c === 'string' && (CUSTOM_CARD_COLORS as readonly string[]).includes(c),
    )
  )
    return null;

  const digiType = raw.digiType ?? [];
  if (
    !Array.isArray(digiType) ||
    digiType.length > CUSTOM_CARD_TRAITS_MAX ||
    !digiType.every((t) => typeof t === 'string' && [...t].length <= CUSTOM_CARD_SHORT_MAX)
  )
    return null;

  const conditionsRaw = raw.digivolveConditions ?? [];
  if (!Array.isArray(conditionsRaw) || conditionsRaw.length > CUSTOM_CARD_CONDITIONS_MAX)
    return null;
  const digivolveConditions = conditionsRaw.map(parseCondition);
  if (digivolveConditions.some((c) => c === null)) return null;

  const attribute = optText(raw.attribute, CUSTOM_CARD_SHORT_MAX);
  const stage = optText(raw.stage, CUSTOM_CARD_SHORT_MAX);
  const illustrator = optText(raw.illustrator, CUSTOM_CARD_SHORT_MAX);
  const dp = optInt(raw.dp, 0, 99_999);
  const playCost = optInt(raw.playCost, 0, 99);
  const level = optInt(raw.level, 0, 99);
  const linkDP = optInt(raw.linkDP, 0, 99_999);
  const rarity = raw.rarity === null || raw.rarity === undefined ? null : raw.rarity;
  if (
    attribute === undefined ||
    stage === undefined ||
    illustrator === undefined ||
    dp === undefined ||
    playCost === undefined ||
    level === undefined ||
    linkDP === undefined ||
    (rarity !== null && !isCardRarity(rarity))
  )
    return null;

  const texts = {} as Record<(typeof CUSTOM_CARD_EFFECT_FIELDS)[number], string | null>;
  for (const field of CUSTOM_CARD_EFFECT_FIELDS) {
    const text = optEffect(raw[field], CUSTOM_CARD_TEXT_MAX);
    if (text === undefined) return null;
    texts[field] = text;
  }

  return {
    uniqueCardNumber: number,
    name,
    imgUrl: '',
    cardType,
    color: [...(color as string[])],
    attribute,
    cardNumber: number,
    digivolveConditions: digivolveConditions as DigivolveCondition[],
    specialDigivolve: texts.specialDigivolve,
    stage,
    digiType: [...(digiType as string[])],
    dp,
    playCost,
    level,
    mainEffect: texts.mainEffect,
    inheritedEffect: texts.inheritedEffect,
    aceEffect: texts.aceEffect,
    burstDigivolve: texts.burstDigivolve,
    digiXros: texts.digiXros,
    dnaDigivolve: texts.dnaDigivolve,
    securityEffect: texts.securityEffect,
    rule: texts.rule,
    linkDP,
    linkEffect: texts.linkEffect,
    linkRequirement: texts.linkRequirement,
    assembly: texts.assembly,
    dualEffect: texts.dualEffect,
    optionCardColorRequirement: texts.optionCardColorRequirement,
    optionCardEffect: texts.optionCardEffect,
    restrictions: null,
    illustrator,
    rarity,
  };
}

/**
 * The art view, or null when a value is missing, not finite or out of the editor's range. The
 * rotation is a whole number of degrees; it may be missing (= 0) and is only kept when it is not 0.
 * The same for the two crop offsets (any number in their range).
 */
export function parseCustomCardArt(raw: unknown): CustomCardArt | null {
  if (!isRecord(raw)) return null;
  const { x, y, scale } = raw;
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  const o = CUSTOM_CARD_ART_OFFSET_MAX;
  if (!num(x, -o, o) || !num(y, -o, o)) return null;
  if (!num(scale, CUSTOM_CARD_ART_SCALE_MIN, CUSTOM_CARD_ART_SCALE_MAX)) return null;
  const rotation = customCardArtRotation(raw.rotation as number | undefined);
  const r = CUSTOM_CARD_ART_ROTATION_MAX;
  if (raw.rotation === null || !num(rotation, -r, r) || !Number.isInteger(rotation)) return null;
  const art: CustomCardArt = { x: x as number, y: y as number, scale: scale as number };
  if (rotation !== 0) art.rotation = rotation;
  const c = CUSTOM_CARD_ART_CROP_MAX;
  for (const key of ['cropX', 'cropY'] as const) {
    const crop = raw[key] ?? 0;
    if (raw[key] === null || !num(crop, -c, c)) return null;
    if (crop !== 0) art[key] = crop as number;
  }
  return art;
}

// --- Rendered card image -------------------------------------------------------------------

/** Design size of the rendered card (10 px per mm of the printed 63 × 88 mm card). */
export const CUSTOM_CARD_IMAGE_WIDTH = 630;
export const CUSTOM_CARD_IMAGE_HEIGHT = 880;
/** Largest uploaded card image (bytes, decoded): a Safari PNG fallback still fits. */
export const CUSTOM_CARD_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

/**
 * Whether an uploaded card image has sane dimensions: 315–1890 px wide (0.5×–3× the design
 * size) and the card's 63:88 aspect within 2 %.
 */
export function customCardImageSizeOk(width: number, height: number): boolean {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return false;
  if (width < CUSTOM_CARD_IMAGE_WIDTH / 2 || width > CUSTOM_CARD_IMAGE_WIDTH * 3) return false;
  const expected = (width * CUSTOM_CARD_IMAGE_HEIGHT) / CUSTOM_CARD_IMAGE_WIDTH;
  return Math.abs(height - expected) / expected <= 0.02;
}

/**
 * Path of a custom card's image (`GET`, below the API base). With `version` (the card's
 * `updatedAt` in ms) the response is cached for a year (immutable); without, briefly (deck covers
 * know only the number).
 */
export const customCardImagePath = (number: string, version?: number) =>
  `/api/custom-cards/image/${number}${version === undefined ? '' : `?v=${version}`}`;

// --- REST ------------------------------------------------------------------------------------

/** `POST /api/custom-cards` (create) and `PUT /api/custom-cards/:number` (update) body. */
export interface CustomCardSaveRequest {
  /** The draft; number, image and restrictions are ignored (`parseCustomCard`). */
  card: Card;
  art: CustomCardArt;
  /** The art image URL (`parseArtUrl`); null / '' = no art. */
  artUrl: string | null;
  /** The rendered card as base64 (WebP, or PNG where the browser cannot encode WebP). */
  image: string;
}

/** A saved custom card as its owner (and the admin list) sees it. */
export interface CustomCardDto {
  /** `CUSTOM-001`; also `card.uniqueCardNumber` / `card.cardNumber`. */
  number: string;
  /** `imgUrl` = the versioned image path (`customCardImagePath`, relative to the API base). */
  card: Card;
  art: CustomCardArt;
  artUrl: string | null;
  /** Usable by everyone (deckbuilder, games) only once an admin approved it. */
  approved: boolean;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
}

/** `GET /api/custom-cards/mine`: own cards (newest first) and the limit. */
export interface CustomCardList {
  cards: CustomCardDto[];
  count: number;
  max: number;
}

/** One custom card in the admin's Uploads list. */
export interface AdminCustomCardDto extends CustomCardDto {
  owner: { id: string; displayName: string; discordId: string };
  approvedAt: string | null;
  /** Display name of the approving admin; null when not approved (or the admin is gone). */
  approvedBy: string | null;
}

/** `GET /api/admin/custom-cards`: pending first (oldest first), then approved (newest first). */
export interface AdminCustomCardPage {
  cards: AdminCustomCardDto[];
  nextCursor: string | null;
}

/** `GET /api/admin/custom-cards?status=` */
export type AdminCustomCardFilter = 'all' | 'pending' | 'approved';

export const isAdminCustomCardFilter = (value: unknown): value is AdminCustomCardFilter =>
  value === 'all' || value === 'pending' || value === 'approved';

export type CustomCardErrorCode =
  VerifyImageErrorCode | 'invalid_card' | 'invalid_image' | 'card_limit' | 'not_found' | 'nsfw';

export interface CustomCardError {
  error: CustomCardErrorCode;
}

export const CUSTOM_CARD_ERROR_TEXT: Record<
  Exclude<CustomCardErrorCode, VerifyImageErrorCode>,
  string
> = {
  invalid_card: 'The card has invalid or too long values.',
  invalid_image: 'The rendered card image could not be read.',
  card_limit: `You already have ${MAX_CUSTOM_CARDS} custom cards. Delete one to save a new card.`,
  not_found: 'This custom card does not exist (any more).',
  nsfw: 'The card image is not allowed.',
};
