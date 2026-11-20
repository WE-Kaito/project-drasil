/*
 * Custom card creator (ADR-088) — the art URL check before a save (ADR-090). The server fetches
 * the image, classifies it with NSFWJS and applies `nsfwRejected`; a rejection files a SYSTEM
 * report (reason "NSFW content", context `customCardArt`, ref = the URL).
 */

/** The classes of the NSFWJS model, as it names them. */
export const NSFW_CLASSES = ['Drawing', 'Hentai', 'Neutral', 'Porn', 'Sexy'] as const;
export type NsfwClass = (typeof NSFW_CLASSES)[number];

/** Classes that are not allowed on a custom card (human 2026-11-16); Sexy / Drawing / Neutral are. */
export const PROHIBITED_NSFW_CLASSES: readonly NsfwClass[] = ['Porn', 'Hentai'];

/**
 * Rejected from this combined Porn + Hentai probability on. 0.75 (human 2026-11-16, was 0.5):
 * topless men scored as Porn above 0.5; topless is allowed for everyone, clear porn scores higher.
 * Provisional, tuned with the score readout on /custom-card.
 */
export const NSFW_REJECT_THRESHOLD = 0.75;

export interface NsfwPrediction {
  className: NsfwClass;
  probability: number;
}

/**
 * The acceptance rule (ADR-090): rejected when Porn + Hentai together reach
 * `NSFW_REJECT_THRESHOLD`, i.e. when the model puts at least half of its belief on a prohibited
 * class. Unlike "top class is Porn / Hentai" it also catches a split such as Porn 0.30 / Hentai
 * 0.30 / Sexy 0.40. Missing classes count 0; non-finite values count 0.
 */
export function nsfwRejected(predictions: readonly NsfwPrediction[]): boolean {
  const prohibited = predictions
    .filter((p) => PROHIBITED_NSFW_CLASSES.includes(p.className))
    .reduce((sum, p) => sum + (Number.isFinite(p.probability) ? p.probability : 0), 0);
  return prohibited >= NSFW_REJECT_THRESHOLD;
}

/** Longest art URL the check (and later the save) accepts. */
export const CUSTOM_CARD_ART_URL_MAX = 2048;

/** Largest image the server downloads for the check. */
export const CUSTOM_CARD_ART_MAX_BYTES = 8 * 1024 * 1024;

/** Checks one user may run per `VERIFY_IMAGE_WINDOW_MS` (sliding window). */
export const VERIFY_IMAGE_PER_WINDOW = 10;
export const VERIFY_IMAGE_WINDOW_MS = 10 * 60 * 1000;

/** Whether a user with these earlier check times (epoch ms) is over the limit at `now`. */
export function verifyImageRateLimited(times: readonly number[], now: number): boolean {
  return times.filter((t) => now - t < VERIFY_IMAGE_WINDOW_MS).length >= VERIFY_IMAGE_PER_WINDOW;
}

/**
 * The client-side shape check of an art URL: an absolute `https:` URL without credentials, at most
 * `CUSTOM_CARD_ART_URL_MAX` long. The server repeats it and also checks where the host resolves to.
 */
export function parseArtUrl(raw: string): URL | null {
  const text = raw.trim();
  if (text.length === 0 || text.length > CUSTOM_CARD_ART_URL_MAX) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
  if (url.hostname === '') return null;
  return url;
}

/** `POST /api/custom-cards/verify-image` body. */
export interface VerifyImageRequest {
  url: string;
}

/** 200 body: the verdict and the model's predictions (most likely first). */
export interface VerifyImageResponse {
  accepted: boolean;
  predictions: NsfwPrediction[];
  /**
   * Accepted images only (ADR-091): the checked image itself, re-encoded by the server as a WebP
   * data URL (longest side at most `CUSTOM_CARD_ART_EMBED_MAX` px). The client renders the card
   * image for the save with it: the art host usually sends no CORS headers, so the remote image
   * would taint the canvas; this way the embedded art is exactly the checked one.
   */
  artDataUrl: string | null;
}

/** Longest side of the art the check hands back for the card render (2× the card height). */
export const CUSTOM_CARD_ART_EMBED_MAX = 1760;

export type VerifyImageErrorCode =
  | 'invalid_url'
  | 'blocked_host'
  | 'fetch_failed'
  | 'not_image'
  | 'too_large'
  | 'rate_limited'
  | 'busy'
  | 'unavailable';

export interface VerifyImageError {
  error: VerifyImageErrorCode;
}

export const VERIFY_IMAGE_ERROR_TEXT: Record<VerifyImageErrorCode, string> = {
  invalid_url: 'Enter a valid https:// image URL.',
  blocked_host: 'This address cannot be used for card art.',
  fetch_failed: 'The image could not be loaded from this URL.',
  not_image: 'The URL does not point to a supported image (JPEG, PNG, WebP or GIF).',
  too_large: 'The image is too large (max. 8 MB).',
  rate_limited: 'Too many checks, try again in a few minutes.',
  busy: 'The image check is busy, try again in a moment.',
  unavailable: 'The image check is unavailable right now, try again later.',
};

export * from './ids';
export * from './cards';
