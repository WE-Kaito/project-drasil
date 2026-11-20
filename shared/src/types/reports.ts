/*
 * Reports, the reported-user warning, the admin area and live bans (ADR-083, human 2026-11-11).
 * REST `POST /api/reports` stores a report (cookie auth); `/api/admin/*` is for admins only
 * (`ADMIN_DISCORD_IDS`). A report counts for 90 days (`REPORT_EXPIRY_MS`); expired rows stay in the
 * table but count for nothing (stats, warning, admin list).
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The fixed reasons (single choice, required), in the dialog's order. */
export const REPORT_REASONS = [
  'Verbal Abuse',
  'Spam',
  'Inappropriate Name',
  'Slow Play',
  'Cheating',
  // Also the reason of the automatic SYSTEM report on a rejected custom card image (ADR-090).
  'NSFW content',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const isReportReason = (value: unknown): value is ReportReason =>
  typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);

/** How the admin area and the webhook name the reporter of a system report (`reporter_id` null). */
export const SYSTEM_REPORTER_NAME = 'SYSTEM';

/**
 * Where the reporter met the user: a global chat message, an online game (a seat reports the
 * other seat) or a game's spectator chat (a spectator reports another spectator's message;
 * human 2026-11-11, ADR-084).
 */
export type ReportContext = 'chat' | 'game' | 'spectatorChat';

export const isReportContext = (value: unknown): value is ReportContext =>
  value === 'chat' || value === 'game' || value === 'spectatorChat';

/**
 * Where a system report comes from (ADR-090): `customCardArt` = the custom card creator's art
 * check; its `ref` is the image URL (up to `CUSTOM_CARD_ART_URL_MAX`). Never accepted from clients.
 */
export type SystemReportContext = 'customCardArt';

/** Any stored context. */
export type AnyReportContext = ReportContext | SystemReportContext;

/** `ref` of a `spectatorChat` report: the game id and the message id. */
export const spectatorChatReportRef = (gameId: string, messageId: string) =>
  `${gameId}/${messageId}`;

/** The game id and message id of a `spectatorChat` ref; null when malformed. */
export function parseSpectatorChatReportRef(
  ref: string,
): { gameId: string; messageId: string } | null {
  const i = ref.indexOf('/');
  if (i <= 0 || i === ref.length - 1) return null;
  return { gameId: ref.slice(0, i), messageId: ref.slice(i + 1) };
}

/** Longest accepted `ref` (a chat message id / game id). */
export const REPORT_REF_MAX = 64;

/** A report counts for 90 days, then expires (kept, counts for nothing). */
export const REPORT_EXPIRY_MS = 90 * DAY_MS;

/** The oldest `created_at` (epoch ms, exclusive) that still counts at `now`. */
export const reportActiveSince = (now: number) => now - REPORT_EXPIRY_MS;

/** Whether a report made at `createdAt` still counts at `now` (younger than 90 days). */
export const isReportActive = (createdAt: number, now: number) =>
  createdAt > reportActiveSince(now);

/** Reports one user may send per `REPORT_WINDOW_MS` (sliding window, any targets). */
export const REPORTS_PER_HOUR = 10;
export const REPORT_WINDOW_MS = HOUR_MS;
/** Minimum gap between two reports of the same reporter against the same user. */
export const REPORT_PAIR_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * The reporter's rate limit: at most `REPORTS_PER_HOUR` reports in the last hour (`times`: their
 * report times, epoch ms) and none against the same user within `REPORT_PAIR_COOLDOWN_MS`
 * (`pairLastAt`: their latest report of that user).
 */
export function reportRateLimited(
  times: readonly number[],
  pairLastAt: number | undefined,
  now: number,
): boolean {
  const recent = times.filter((t) => now - t < REPORT_WINDOW_MS);
  if (recent.length >= REPORTS_PER_HOUR) return true;
  return pairLastAt !== undefined && now - pairLastAt < REPORT_PAIR_COOLDOWN_MS;
}

/** `POST /api/reports` body. */
export interface ReportRequest {
  userId: string;
  reason: ReportReason;
  context?: ReportContext | null;
  /**
   * The chat message id (`chat`), the game id (`game`) or `spectatorChatReportRef` (game id /
   * message id, `spectatorChat`).
   */
  ref?: string | null;
}

export type ReportErrorCode = 'invalid' | 'self' | 'not_found' | 'rate_limited';

export interface ReportError {
  error: ReportErrorCode;
}

export const REPORT_ERROR_TEXT: Record<ReportErrorCode, string> = {
  invalid: 'Choose a reason.',
  self: 'You cannot report yourself.',
  not_found: 'This player no longer exists.',
  rate_limited: 'Too many reports, try again later.',
};

/* ---- The warning for reported users (ReportWarningDialog) ---- */

/** Active reports from which the warning shows the first time. */
export const REPORT_WARNING_THRESHOLD = 3;
/** New reports since the dismissal needed to show it again … */
export const REPORT_WARNING_REPEAT = 3;
/** … and the time that must have passed since the dismissal. */
export const REPORT_WARNING_INTERVAL_MS = 7 * DAY_MS;

/** What the client stores when the warning is dismissed (localStorage). */
export interface ReportWarningDismissal {
  dismissedAt: number;
  countAtDismiss: number;
}

/**
 * Whether the warning shows: never dismissed → from `REPORT_WARNING_THRESHOLD` active reports on;
 * dismissed → only once `REPORT_WARNING_REPEAT` more reports arrived since the dismissal AND
 * `REPORT_WARNING_INTERVAL_MS` passed since it.
 */
export function reportWarningDue(
  activeReports: number,
  dismissal: ReportWarningDismissal | null,
  now: number,
): boolean {
  // `!(… >=)`: a missing / non-numeric count (an older backend) never shows the warning.
  if (!(activeReports >= REPORT_WARNING_THRESHOLD)) return false;
  if (!dismissal) return true;
  return (
    activeReports - dismissal.countAtDismiss >= REPORT_WARNING_REPEAT &&
    now - dismissal.dismissedAt >= REPORT_WARNING_INTERVAL_MS
  );
}

/** The stored dismissal, or null when absent / malformed. */
export function parseReportWarningDismissal(raw: string | null): ReportWarningDismissal | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ReportWarningDismissal> | null;
    if (
      value &&
      typeof value.dismissedAt === 'number' &&
      Number.isFinite(value.dismissedAt) &&
      typeof value.countAtDismiss === 'number' &&
      Number.isFinite(value.countAtDismiss)
    ) {
      return { dismissedAt: value.dismissedAt, countAtDismiss: value.countAtDismiss };
    }
  } catch {
    // malformed: as if never dismissed
  }
  return null;
}

/* ---- Statistics (admin list, webhook) ---- */

/** Active-report statistics of one reported user. */
export interface ReportStats {
  /** Active reports (all reporters, repeats included). */
  total: number;
  /** Different users among the active reports' reporters. */
  distinctReporters: number;
  /** Newest active report (epoch ms); 0 without one. */
  latestAt: number;
}

/** The active-report statistics of one user's reports at `now` (expired ones count nothing). */
export function reportStats(
  /** `reporterId` null = SYSTEM (ADR-090); it counts as one distinct reporter. */
  reports: readonly { reporterId: string | null; createdAt: number }[],
  now: number,
): ReportStats {
  const active = reports.filter((r) => isReportActive(r.createdAt, now));
  return {
    total: active.length,
    distinctReporters: new Set(active.map((r) => r.reporterId)).size,
    latestAt: active.reduce((max, r) => Math.max(max, r.createdAt), 0),
  };
}

/**
 * The admin Reports list order: most distinct reporters first, then most active reports, then the
 * newest report, then the user id (stable). The SQL of `GET /api/admin/reports` sorts the same way.
 */
export function compareReportedUsers(
  a: { id: string; distinctReporters: number; activeReports: number; latestReportAt: number },
  b: { id: string; distinctReporters: number; activeReports: number; latestReportAt: number },
): number {
  return (
    b.distinctReporters - a.distinctReporters ||
    b.activeReports - a.activeReports ||
    b.latestReportAt - a.latestReportAt ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/* ---- Admin area (REST /api/admin/*) ---- */

/** Page size of every admin list (infinite scroll). */
export const ADMIN_PAGE_SIZE = 15;

/**
 * The opaque cursor of the admin lists: the offset of the next page. Undefined / empty → 0;
 * anything but a non-negative integer → null (400).
 */
export function parseAdminCursor(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null || raw === '') return 0;
  if (!/^\d{1,9}$/.test(raw)) return null;
  return Number(raw);
}

/** The next page's cursor after a page at `offset` that found `hasMore` further rows. */
export const nextAdminCursor = (offset: number, hasMore: boolean): string | null =>
  hasMore ? String(offset + ADMIN_PAGE_SIZE) : null;

/** One user as the admin lists show them. */
export interface AdminUser {
  id: string;
  displayName: string;
  discordId: string;
  avatarId: string;
  /** The Discord avatar URL when the user turned the option on and it is unlocked; else null. */
  discordAvatarUrl: string | null;
  banned: boolean;
  /** In `ADMIN_DISCORD_IDS`: cannot be banned from the UI. */
  isAdmin: boolean;
}

/** `GET /api/admin/users?q=` and `GET /api/admin/bans` 200 body. */
export interface AdminUserPage {
  users: AdminUser[];
  /** Pass as `cursor` for the next page; null = last page. */
  nextCursor: string | null;
}

/** A user with at least one active report (`GET /api/admin/reports`). */
export interface ReportedUser extends AdminUser {
  activeReports: number;
  distinctReporters: number;
  /** Newest active report (epoch ms). */
  latestReportAt: number;
}

export interface ReportedUserPage {
  users: ReportedUser[];
  nextCursor: string | null;
}

/** One active system report (`reporter_id` null) as the admin details show it (ADR-090). */
export interface SystemReportEntry {
  reason: ReportReason;
  context: SystemReportContext | null;
  /** `customCardArt`: the rejected image URL. */
  ref: string | null;
  /** Epoch ms. */
  createdAt: number;
}

/** Most system reports the details list (newest first). */
export const SYSTEM_REPORT_DETAILS_MAX = 20;

/** `GET /api/admin/reports/:userId/details` 200 body (active reports only). */
export interface ReportDetails {
  /** Reasons with at least one active report, most frequent first (then the dialog's order). */
  reasons: { reason: ReportReason; count: number }[];
  /**
   * The distinct reporters, by display name; system reports appear once as
   * `{ id: null, displayName: SYSTEM_REPORTER_NAME }` (first).
   */
  reporters: { id: string | null; displayName: string }[];
  /** The newest active system reports (at most `SYSTEM_REPORT_DETAILS_MAX`), newest first. */
  systemReports: SystemReportEntry[];
}

/** Reason counts as `ReportDetails.reasons`: zero counts dropped, most frequent first, then the dialog's order. */
export function sortReasonCounts(
  counts: readonly { reason: ReportReason; count: number }[],
): { reason: ReportReason; count: number }[] {
  return counts
    .filter((c) => c.count > 0)
    .sort(
      (a, b) =>
        b.count - a.count || REPORT_REASONS.indexOf(a.reason) - REPORT_REASONS.indexOf(b.reason),
    );
}

export type AdminErrorCode = 'forbidden' | 'not_found' | 'self' | 'admin' | 'invalid_cursor';

export interface AdminError {
  error: AdminErrorCode;
}

/* ---- Live ban (the ban kicks at once) ---- */

/**
 * Presence room → the banned user's connections, right before they are closed with
 * `BANNED_CLOSE_CODE`: the client refetches `/api/me` and lands on the banned login screen.
 */
export const ACCOUNT_BANNED = 'banned';

/** WebSocket close code of every room connection of a user who was just banned. */
export const BANNED_CLOSE_CODE = 4403;
