import {
  REPORT_PAIR_COOLDOWN_MS,
  REPORT_REF_MAX,
  REPORT_WINDOW_MS,
  isReportContext,
  isReportReason,
  reportRateLimited,
  type BannedResponse,
  type ReportError,
  type ReportErrorCode,
} from '@drasil/shared';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { env } from '../env';
import { activeReportStats, findUser, insertReport } from '../reports/reportStore';
import { resolveReportSubject } from '../reports/reportSubject';
import { postReportWebhook } from '../reports/webhook';

/*
 * REST `POST /api/reports` (ADR-083), cookie auth. The report is stored first; the Discord webhook
 * post follows best effort (server-built message, never awaited by the response).
 */

const STATUS: Record<ReportErrorCode, ContentfulStatusCode> = {
  invalid: 400,
  self: 400,
  not_found: 404,
  rate_limited: 429,
};

/** Clock of the rate limit (tests move it). */
export const reportsClock = { now: () => Date.now() };

/** Webhook seam: tests replace `post` (or `fetch` underneath) and await `last`. */
export const reportWebhook = {
  post: (input: Parameters<typeof postReportWebhook>[1]) =>
    postReportWebhook(env.discordWebhookUrl, input),
  /** The latest webhook post in flight (tests await it). */
  last: Promise.resolve(false) as Promise<boolean>,
};

/**
 * Accepted reports per reporter (epoch ms) and the latest per reporter → reported pair. Process
 * memory like the friends limiter (one backend instance); a restart forgets it.
 */
const sent = new Map<string, number[]>();
const pairs = new Map<string, number>();

/** Tests: forget every report time. */
export function resetReportLimiter() {
  sent.clear();
  pairs.clear();
}

type Ctx = Context<{ Variables: SessionVariables }>;

const fail = (c: Ctx, error: ReportErrorCode) => c.json<ReportError>({ error }, STATUS[error]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const reportRoutes = new Hono<{ Variables: SessionVariables }>();

reportRoutes.use(requireSession);

reportRoutes.use(async (c, next) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  await next();
});

reportRoutes.post('/', async (c) => {
  const me = c.get('user');
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body)) return fail(c, 'invalid');
  const { userId, reason } = body;
  const context = body.context ?? null;
  const ref = body.ref ?? null;
  if (
    typeof userId !== 'string' ||
    userId.length === 0 ||
    userId.length > 64 ||
    !isReportReason(reason) ||
    (context !== null && !isReportContext(context)) ||
    (ref !== null && (typeof ref !== 'string' || ref.length === 0 || ref.length > REPORT_REF_MAX))
  ) {
    return fail(c, 'invalid');
  }
  if (userId === me.id) return fail(c, 'self');

  const now = reportsClock.now();
  const times = (sent.get(me.id) ?? []).filter((t) => now - t < REPORT_WINDOW_MS);
  const pairKey = `${me.id}\u0000${userId}`;
  if (reportRateLimited(times, pairs.get(pairKey), now)) return fail(c, 'rate_limited');

  const target = await findUser(userId);
  if (!target) return fail(c, 'not_found');

  await insertReport({
    reporterId: me.id,
    reportedId: target.id,
    reason,
    context,
    ref,
    createdAt: new Date(now),
  });
  sent.set(me.id, [...times, now]);
  // Keep the maps small: stale pairs go on every accepted report (reports are rare).
  for (const [key, at] of pairs) if (now - at >= REPORT_PAIR_COOLDOWN_MS) pairs.delete(key);
  pairs.set(pairKey, now);

  // The ids the client sent are only keys: the message / game is looked up here (ADR-083).
  // A report from a game snapshots the room's transcript now (ADR-084), still unawaited.
  reportWebhook.last = Promise.all([
    activeReportStats(target.id, now),
    resolveReportSubject(context, ref, target.id, me.id),
  ])
    .then(([stats, { subject, attachment }]) =>
      reportWebhook.post({
        reporter: { displayName: me.displayName, discordId: me.discordId },
        reported: { displayName: target.displayName, discordId: target.discordId },
        reason,
        subject,
        stats,
        attachment,
      }),
    )
    .catch((error: unknown) => {
      console.error('report webhook failed', error);
      return false;
    });

  return c.body(null, 201);
});
