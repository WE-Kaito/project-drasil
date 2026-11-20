import {
  CUSTOM_CARD_IMAGE_MAX_BYTES,
  CUSTOM_CARD_SAVES_PER_WINDOW,
  MAX_CUSTOM_CARDS,
  REPORT_PAIR_COOLDOWN_MS,
  SYSTEM_REPORTER_NAME,
  nsfwRejected,
  parseArtUrl,
  parseCustomCard,
  parseCustomCardArt,
  parseCustomCardNumber,
  verifyImageRateLimited,
  VERIFY_IMAGE_WINDOW_MS,
  type BannedResponse,
  type Card,
  type CustomCardDto,
  type CustomCardError,
  type CustomCardErrorCode,
  type CustomCardList,
  type NsfwPrediction,
  type VerifyImageErrorCode,
  type VerifyImageResponse,
} from '@drasil/shared';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { isAdminDiscordId } from '../auth/admin';
import { requireSession, type SessionVariables } from '../auth/middleware';
import {
  approvedCustomCards,
  getApprovedCustomCards,
  reloadApprovedCustomCards,
} from '../customCards/approvedCards';
import { toCustomCardDto } from '../customCards/customCardDto';
import {
  countOwned,
  createCustomCard,
  deleteOwnCustomCard,
  findCustomCardImage,
  listOwnCustomCards,
  updateOwnCustomCard,
  type CustomCardWrite,
} from '../customCards/customCardStore';
import {
  CardImageError,
  ImageCheckError,
  embedArt,
  imageCheck,
  prepareCardImage,
} from '../customCards/imageCheck';
import { ImageFetchError, validateImageUrl } from '../customCards/imageFetch';
import type { User } from '../db/schema';
import { activeReportStats, insertReport } from '../reports/reportStore';
import { reportWebhook } from './reports';

/*
 * REST `/api/custom-cards` (ADR-088 / ADR-090 / ADR-091), cookie auth.
 *
 * - `POST /verify-image { url }`: the art check the Save button runs first. The server downloads
 *   the URL (SSRF-guarded), classifies it with NSFWJS and answers `{ accepted, predictions,
 *   artDataUrl }` (accepted: the checked image re-encoded, for the client's card render); a
 *   rejection files a SYSTEM report (reporter null, "NSFW content", context `customCardArt`,
 *   ref = the URL) and posts it to the report webhook (best effort).
 * - `GET /mine`, `POST /` (create), `PUT /:number` (update, resets the approval),
 *   `DELETE /:number`: the owner's cards. A save checks the card (`parseCustomCard`), the art URL
 *   (accepted by this user's verify within `ART_VERIFIED_MS`, else checked again) and the rendered
 *   image (`prepareCardImage` + NSFWJS on its pixels); a rejection is a SYSTEM report + 422 `nsfw`.
 * - `GET /approved`: every approved card as `Card` (the clients' card index).
 * - `GET /image/:number`: the rendered image. Approved cards: every signed-in user, `public`
 *   cache; pending ones: the owner and admins, `private`. `?v=` (the version the DTOs carry)
 *   makes it immutable for a year.
 */

const STATUS: Record<CustomCardErrorCode, ContentfulStatusCode> = {
  invalid_url: 400,
  blocked_host: 400,
  fetch_failed: 422,
  not_image: 422,
  too_large: 413,
  rate_limited: 429,
  busy: 503,
  unavailable: 503,
  invalid_card: 400,
  invalid_image: 400,
  card_limit: 409,
  not_found: 404,
  nsfw: 422,
};

/** Clock of the rate limits (tests move it). */
export const customCardsClock = { now: () => Date.now() };

/** An art URL this user's verify accepted counts as checked for a save this long. */
export const ART_VERIFIED_MS = 30 * 60 * 1000;

/** Request body cap of a save: the base64 image (4/3 of the bytes) plus the card. */
const SAVE_BODY_MAX = Math.ceil((CUSTOM_CARD_IMAGE_MAX_BYTES * 4) / 3) + 256 * 1024;

/**
 * Process memory: check times and save times per user, the latest SYSTEM report per user + ref,
 * and the art URLs a user's verify accepted (user + URL → time).
 */
const checks = new Map<string, number[]>();
const saves = new Map<string, number[]>();
const reported = new Map<string, number>();
const verifiedArt = new Map<string, number>();

/** Tests: forget every check / save / report / verified time. */
export function resetCustomCardLimits() {
  checks.clear();
  saves.clear();
  reported.clear();
  verifiedArt.clear();
}

type Ctx = Context<{ Variables: SessionVariables }>;

/** Whether the card with this serial is in the approved set (its change must reload the set). */
const isApprovedSerial = (id: number) =>
  getApprovedCustomCards().some((card) => parseCustomCardNumber(card.uniqueCardNumber) === id);

const fail = (c: Ctx, error: CustomCardErrorCode) =>
  c.json<CustomCardError>({ error }, STATUS[error]);

/** Counts one use in a per-user sliding window; true when over the limit (then not counted). */
function overLimit(times: Map<string, number[]>, userId: string, now: number, max: number) {
  const recent = (times.get(userId) ?? []).filter((t) => now - t < VERIFY_IMAGE_WINDOW_MS);
  if (recent.length >= max) {
    times.set(userId, recent);
    return true;
  }
  times.set(userId, [...recent, now]);
  return false;
}

const prohibitedScore = (predictions: readonly NsfwPrediction[]) =>
  predictions
    .filter((p) => p.className === 'Porn' || p.className === 'Hentai')
    .reduce((sum, p) => sum + p.probability, 0);

/**
 * A SYSTEM report "NSFW content" against `me` (ADR-090), once per user + ref per cooldown, and its
 * webhook post (best effort, never awaited by the response).
 */
async function reportNsfw(me: User, ref: string, predictions: NsfwPrediction[], now: number) {
  const key = `${me.id}\u0000${ref}`;
  const last = reported.get(key);
  if (last !== undefined && now - last < REPORT_PAIR_COOLDOWN_MS) return;
  await insertReport({
    reporterId: null,
    reportedId: me.id,
    reason: 'NSFW content',
    context: 'customCardArt',
    ref,
    createdAt: new Date(now),
  });
  for (const [k, at] of reported) if (now - at >= REPORT_PAIR_COOLDOWN_MS) reported.delete(k);
  reported.set(key, now);
  const score = prohibitedScore(predictions);
  reportWebhook.last = activeReportStats(me.id, now)
    .then((stats) =>
      reportWebhook.post({
        reporter: null,
        reported: { displayName: me.displayName, discordId: me.discordId },
        reason: 'NSFW content',
        subject: { kind: 'customCardArt', url: ref, score },
        stats,
      }),
    )
    .catch((error: unknown) => {
      console.error(`${SYSTEM_REPORTER_NAME} report webhook failed`, error);
      return false;
    });
}

/** Maps a failed download / classification to its error code (logs the unexpected ones). */
function checkErrorCode(error: unknown): VerifyImageErrorCode {
  if (error instanceof ImageFetchError || error instanceof ImageCheckError) {
    if (error.code === 'unavailable') console.error('image check unavailable');
    return error.code;
  }
  console.error('image check failed', error);
  return 'unavailable';
}

export const customCardRoutes = new Hono<{ Variables: SessionVariables }>();

customCardRoutes.use(requireSession);

// Banned users may not check, save or delete; reads stay (like the deck routes).
customCardRoutes.on(['POST', 'PUT', 'DELETE'], '*', async (c, next) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  await next();
});

customCardRoutes.post('/verify-image', async (c) => {
  const me = c.get('user');
  const body: unknown = await c.req.json().catch(() => null);
  const raw =
    typeof body === 'object' && body !== null && 'url' in body
      ? (body as { url: unknown }).url
      : null;
  if (typeof raw !== 'string') return fail(c, 'invalid_url');
  let url: string;
  try {
    url = validateImageUrl(raw).href;
  } catch (error) {
    return fail(c, error instanceof ImageFetchError ? error.code : 'invalid_url');
  }

  // Every check that gets this far counts (a download + an inference each).
  const now = customCardsClock.now();
  const times = (checks.get(me.id) ?? []).filter((t) => now - t < VERIFY_IMAGE_WINDOW_MS);
  if (verifyImageRateLimited(times, now)) return fail(c, 'rate_limited');
  checks.set(me.id, [...times, now]);

  let checked;
  try {
    checked = await imageCheck.classifyUrl(url);
  } catch (error) {
    return fail(c, checkErrorCode(error));
  }
  const { predictions } = checked;

  const accepted = !nsfwRejected(predictions);
  let artDataUrl: string | null = null;
  if (accepted) {
    try {
      artDataUrl = await embedArt(checked.bytes);
    } catch (error) {
      return fail(c, checkErrorCode(error));
    }
    for (const [k, at] of verifiedArt) if (now - at >= ART_VERIFIED_MS) verifiedArt.delete(k);
    verifiedArt.set(`${me.id}\u0000${url}`, now);
  } else {
    // One SYSTEM report per user + URL per cooldown: retrying the same image does not stack.
    await reportNsfw(me, url, predictions, now);
  }

  const sorted = [...predictions].sort((a, b) => b.probability - a.probability);
  return c.json<VerifyImageResponse>({ accepted, predictions: sorted, artDataUrl });
});

/** The own cards (newest first) and the limit. */
customCardRoutes.get('/mine', async (c) => {
  const rows = await listOwnCustomCards(c.get('user').id);
  return c.json<CustomCardList>({
    cards: rows.map(toCustomCardDto),
    count: rows.length,
    max: MAX_CUSTOM_CARDS,
  });
});

/** Every approved card, as the card index merges it. */
customCardRoutes.get('/approved', async (c) => {
  const cards = await approvedCustomCards();
  c.header('Cache-Control', 'private, no-cache');
  return c.json<Card[]>([...cards]);
});

customCardRoutes.get('/image/:number', async (c) => {
  const id = parseCustomCardNumber(c.req.param('number'));
  if (id === null) return fail(c, 'not_found');
  const row = await findCustomCardImage(id);
  const me = c.get('user');
  // Unapproved images: the owner and admins only; to anyone else the card does not exist.
  if (!row || (!row.approved && row.ownerId !== me.id && !isAdminDiscordId(me.discordId)))
    return fail(c, 'not_found');
  const versioned = c.req.query('v') === String(row.updatedAt.getTime());
  const scope = row.approved ? 'public' : 'private';
  c.header('Content-Type', row.imageMime);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header(
    'Cache-Control',
    versioned ? `${scope}, max-age=31536000, immutable` : `${scope}, max-age=300`,
  );
  return c.body(new Uint8Array(row.image));
});

/** The parsed save body, or the error to answer. */
async function readSave(
  c: Ctx,
): Promise<
  | { ok: true; card: Card; art: CustomCardWrite['art']; artUrl: string | null; image: Buffer }
  | { ok: false; error: CustomCardErrorCode }
> {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'invalid_card' };
  const raw = body as Record<string, unknown>;
  const card = parseCustomCard(raw.card);
  const art = parseCustomCardArt(raw.art);
  if (!card || !art) return { ok: false, error: 'invalid_card' };
  let artUrl: string | null = null;
  if (typeof raw.artUrl === 'string' && raw.artUrl.trim() !== '') {
    if (!parseArtUrl(raw.artUrl)) return { ok: false, error: 'invalid_url' };
    try {
      artUrl = validateImageUrl(raw.artUrl).href;
    } catch (error) {
      return { ok: false, error: error instanceof ImageFetchError ? error.code : 'invalid_url' };
    }
  } else if (raw.artUrl !== null && raw.artUrl !== undefined && raw.artUrl !== '') {
    return { ok: false, error: 'invalid_url' };
  }
  if (typeof raw.image !== 'string' || raw.image.length === 0) {
    return { ok: false, error: 'invalid_image' };
  }
  const base64 = raw.image.replace(/^data:image\/(?:webp|png);base64,/, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { ok: false, error: 'invalid_image' };
  const image = Buffer.from(base64, 'base64');
  return { ok: true, card, art, artUrl, image };
}

/**
 * The checks of a save after the body (ADR-091): rate limit, the art URL (verified by this user
 * recently, else downloaded and classified now), the rendered image (format, size, re-encode,
 * classified). Returns the row values or the error to answer; NSFW rejections are reported.
 */
async function checkSave(
  c: Ctx,
): Promise<{ ok: true; write: CustomCardWrite } | { ok: false; error: CustomCardErrorCode }> {
  const me = c.get('user');
  const parsed = await readSave(c);
  if (!parsed.ok) return parsed;
  const now = customCardsClock.now();
  if (overLimit(saves, me.id, now, CUSTOM_CARD_SAVES_PER_WINDOW))
    return { ok: false, error: 'rate_limited' };

  let prepared: { image: Buffer; mime: string };
  try {
    prepared = await prepareCardImage(parsed.image);
  } catch (error) {
    if (error instanceof CardImageError) return { ok: false, error: 'invalid_image' };
    throw error;
  }

  const { artUrl } = parsed;
  if (artUrl !== null) {
    const verifiedAt = verifiedArt.get(`${me.id}\u0000${artUrl}`);
    if (verifiedAt === undefined || now - verifiedAt >= ART_VERIFIED_MS) {
      try {
        const { predictions } = await imageCheck.classifyUrl(artUrl);
        if (nsfwRejected(predictions)) {
          await reportNsfw(me, artUrl, predictions, now);
          return { ok: false, error: 'nsfw' };
        }
      } catch (error) {
        return { ok: false, error: checkErrorCode(error) };
      }
      verifiedArt.set(`${me.id}\u0000${artUrl}`, now);
    }
  }

  try {
    const predictions = await imageCheck.classifyBytes(prepared.image);
    if (nsfwRejected(predictions)) {
      await reportNsfw(me, artUrl ?? 'rendered custom card image', predictions, now);
      return { ok: false, error: 'nsfw' };
    }
  } catch (error) {
    return { ok: false, error: checkErrorCode(error) };
  }

  return {
    ok: true,
    write: {
      card: parsed.card,
      art: parsed.art,
      artUrl,
      image: prepared.image,
      imageMime: prepared.mime,
    },
  };
}

const saveBodyLimit = bodyLimit({
  maxSize: SAVE_BODY_MAX,
  onError: (c) => c.json<CustomCardError>({ error: 'invalid_image' }, 413),
});

/** A new card (unapproved); 409 `card_limit` at `MAX_CUSTOM_CARDS`. */
customCardRoutes.post('/', saveBodyLimit, async (c) => {
  const me = c.get('user');
  // Cheap limit check first: no image work for a user at the limit (the insert checks again).
  if ((await countOwned(me.id)) >= MAX_CUSTOM_CARDS) return fail(c, 'card_limit');
  const checked = await checkSave(c);
  if (!checked.ok) return fail(c, checked.error);
  const row = await createCustomCard(me.id, checked.write, new Date(customCardsClock.now()));
  if (!row) return fail(c, 'card_limit');
  return c.json<CustomCardDto>(toCustomCardDto(row), 201);
});

/** Replaces an own card; the approval is reset (it needs an admin again). */
customCardRoutes.put('/:number', saveBodyLimit, async (c) => {
  const id = parseCustomCardNumber(c.req.param('number'));
  if (id === null) return fail(c, 'not_found');
  const me = c.get('user');
  const wasApproved = isApprovedSerial(id);
  const checked = await checkSave(c);
  if (!checked.ok) return fail(c, checked.error);
  const row = await updateOwnCustomCard(me.id, id, checked.write, new Date(customCardsClock.now()));
  if (!row) return fail(c, 'not_found');
  if (wasApproved) await reloadApprovedCustomCards();
  return c.json<CustomCardDto>(toCustomCardDto(row));
});

/** Deletes an own card. Decks keep the number; it resolves to the fallback card. */
customCardRoutes.delete('/:number', async (c) => {
  const id = parseCustomCardNumber(c.req.param('number'));
  if (id === null) return fail(c, 'not_found');
  if (!(await deleteOwnCustomCard(c.get('user').id, id))) return fail(c, 'not_found');
  if (isApprovedSerial(id)) await reloadApprovedCustomCards();
  return c.body(null, 204);
});
