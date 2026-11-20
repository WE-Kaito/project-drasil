import {
  REPORT_REASONS,
  SYSTEM_REPORTER_NAME,
  SYSTEM_REPORT_DETAILS_MAX,
  reportActiveSince,
  sortReasonCounts,
  type AdminUser,
  type AnyReportContext,
  type ReportDetails,
  type ReportReason,
  type ReportedUser,
} from '@drasil/shared';
import { and, asc, count, desc, eq, gt, ilike, isNull, or, sql } from 'drizzle-orm';
import { isAdminDiscordId } from '../auth/admin';
import { seatDiscordAvatarUrl } from '../auth/discordAvatar';
import { db } from '../db/client';
import { reports, users } from '../db/schema';

/*
 * Database side of reports and the admin area (ADR-083). The routes go through these functions
 * only, so their tests mock this module (no DB in tests). "Active" = younger than 90 days
 * (`reportActiveSince`); expired rows are never deleted, they just count for nothing. A null
 * `reporter_id` is a SYSTEM report (ADR-090): it counts as one distinct reporter.
 */

/** Distinct reporters with SYSTEM (null) counted once (user ids are never empty). */
const distinctReporters = sql<number>`count(distinct coalesce(${reports.reporterId}, ''))::int`;

const userColumns = {
  id: users.id,
  displayName: users.displayName,
  discordId: users.discordId,
  avatarId: users.avatarId,
  banned: users.banned,
  discordAvatar: users.discordAvatar,
  winsStandard: users.winsStandard,
  winsStarter: users.winsStarter,
  useDiscordAvatar: users.useDiscordAvatar,
};

type UserRow = {
  id: string;
  displayName: string;
  discordId: string;
  avatarId: string;
  banned: boolean;
  discordAvatar: string | null;
  winsStandard: number;
  winsStarter: number;
  useDiscordAvatar: boolean;
};

export const toAdminUser = (row: UserRow): AdminUser => ({
  id: row.id,
  displayName: row.displayName,
  discordId: row.discordId,
  avatarId: row.avatarId,
  discordAvatarUrl: seatDiscordAvatarUrl(row),
  banned: row.banned,
  isAdmin: isAdminDiscordId(row.discordId),
});

/** A report target / ban target as the routes need it. */
export interface StoreUser {
  id: string;
  displayName: string;
  discordId: string;
  banned: boolean;
}

export async function findUser(id: string): Promise<StoreUser | null> {
  const [row] = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      discordId: users.discordId,
      banned: users.banned,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return row ?? null;
}

export async function insertReport(report: {
  /** Null = SYSTEM (ADR-090). */
  reporterId: string | null;
  reportedId: string;
  reason: ReportReason;
  context: AnyReportContext | null;
  ref: string | null;
  createdAt: Date;
}): Promise<void> {
  await db.insert(reports).values(report);
}

const activeOf = (userId: string, now: number) =>
  and(eq(reports.reportedId, userId), gt(reports.createdAt, new Date(reportActiveSince(now))));

/** Active reports of `userId` (all reporters, repeats included). */
export async function countActiveReports(userId: string, now: number): Promise<number> {
  const [row] = await db.select({ n: count() }).from(reports).where(activeOf(userId, now));
  return row?.n ?? 0;
}

/** Active total and distinct reporters of `userId` (the webhook message). */
export async function activeReportStats(
  userId: string,
  now: number,
): Promise<{ total: number; distinctReporters: number }> {
  const [row] = await db
    .select({
      total: count(),
      distinctReporters,
    })
    .from(reports)
    .where(activeOf(userId, now));
  return { total: row?.total ?? 0, distinctReporters: row?.distinctReporters ?? 0 };
}

/** LIKE pattern for a substring, with `%`, `_` and `\` escaped. */
const containsPattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Admin search (`offset`, `limit` rows): display name contains `q` (case-insensitive) or the exact
 * Discord id; by display name (case-insensitive), then id.
 */
export async function searchUsers(q: string, offset: number, limit: number): Promise<AdminUser[]> {
  const rows = await db
    .select(userColumns)
    .from(users)
    .where(or(ilike(users.displayName, containsPattern(q)), eq(users.discordId, q)))
    .orderBy(asc(sql`lower(${users.displayName})`), asc(users.id))
    .offset(offset)
    .limit(limit);
  return rows.map(toAdminUser);
}

/** Banned users by display name (case-insensitive), then id. */
export async function listBanned(offset: number, limit: number): Promise<AdminUser[]> {
  const rows = await db
    .select(userColumns)
    .from(users)
    .where(eq(users.banned, true))
    .orderBy(asc(sql`lower(${users.displayName})`), asc(users.id))
    .offset(offset)
    .limit(limit);
  return rows.map(toAdminUser);
}

/** Sets the ban flag (no reason: `ban_reason` stays null). False when the user does not exist. */
export async function setBanned(userId: string, banned: boolean): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ banned, banReason: null })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return rows.length > 0;
}

/**
 * Every user with at least one active report, unfiltered: distinct reporters desc, active total
 * desc, newest report desc, id (= the shared `compareReportedUsers`).
 */
export async function listReported(
  now: number,
  offset: number,
  limit: number,
): Promise<ReportedUser[]> {
  const since = new Date(reportActiveSince(now));
  const total = count();
  const distinct = distinctReporters;
  const latest = sql<Date>`max(${reports.createdAt})`;
  const rows = await db
    .select({
      ...userColumns,
      activeReports: total,
      distinctReporters: distinct,
      latestReportAt: latest,
    })
    .from(reports)
    .innerJoin(users, eq(users.id, reports.reportedId))
    .where(gt(reports.createdAt, since))
    .groupBy(users.id)
    .orderBy(desc(distinct), desc(total), desc(latest), asc(users.id))
    .offset(offset)
    .limit(limit);
  return rows.map((row) => ({
    ...toAdminUser(row),
    activeReports: row.activeReports,
    distinctReporters: row.distinctReporters,
    // `max()` comes back as a string from the pg driver (no column type mapping in aggregates).
    latestReportAt: new Date(row.latestReportAt).getTime(),
  }));
}

/**
 * The active reports of `userId`: count per reason, the distinct reporters by name (SYSTEM first
 * when there is a system report) and the newest system reports with their refs (ADR-090).
 */
export async function reportDetails(userId: string, now: number): Promise<ReportDetails> {
  const where = activeOf(userId, now);
  const [reasonRows, reporterRows, systemRows] = await Promise.all([
    db
      .select({ reason: reports.reason, count: count() })
      .from(reports)
      .where(where)
      .groupBy(reports.reason),
    db
      .selectDistinct({ id: users.id, displayName: users.displayName })
      .from(reports)
      .innerJoin(users, eq(users.id, reports.reporterId))
      .where(where),
    db
      .select({
        reason: reports.reason,
        context: reports.context,
        ref: reports.ref,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .where(and(where, isNull(reports.reporterId)))
      .orderBy(desc(reports.createdAt))
      .limit(SYSTEM_REPORT_DETAILS_MAX),
  ]);
  const isReason = (reason: string): reason is ReportReason =>
    (REPORT_REASONS as readonly string[]).includes(reason);
  const systemReports = systemRows.flatMap((r) =>
    isReason(r.reason)
      ? [
          {
            reason: r.reason,
            context: r.context === 'customCardArt' ? r.context : null,
            ref: r.ref,
            createdAt: r.createdAt.getTime(),
          },
        ]
      : [],
  );
  const named = reporterRows.sort(
    (a, b) =>
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }) ||
      a.id.localeCompare(b.id),
  );
  return {
    reasons: sortReasonCounts(
      reasonRows.filter((r): r is { reason: ReportReason; count: number } => isReason(r.reason)),
    ),
    reporters:
      systemReports.length > 0
        ? [{ id: null, displayName: SYSTEM_REPORTER_NAME }, ...named]
        : named,
    systemReports,
  };
}
