import { describe, expect, it } from 'vitest';
import {
  ADMIN_PAGE_SIZE,
  REPORTS_PER_HOUR,
  REPORT_EXPIRY_MS,
  REPORT_PAIR_COOLDOWN_MS,
  REPORT_REASONS,
  REPORT_WARNING_INTERVAL_MS,
  REPORT_WINDOW_MS,
  compareReportedUsers,
  isReportActive,
  isReportContext,
  isReportReason,
  nextAdminCursor,
  parseAdminCursor,
  parseReportWarningDismissal,
  reportActiveSince,
  reportRateLimited,
  reportStats,
  reportWarningDue,
  sortReasonCounts,
} from '../src/index';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 11, 12, 0, 0);

describe('report reasons (ADR-083)', () => {
  it('are the six fixed reasons in the dialog order', () => {
    expect(REPORT_REASONS).toEqual([
      'Verbal Abuse',
      'Spam',
      'Inappropriate Name',
      'Slow Play',
      'Cheating',
      'NSFW content',
    ]);
  });

  it('isReportReason accepts exactly those strings', () => {
    for (const reason of REPORT_REASONS) expect(isReportReason(reason)).toBe(true);
    expect(isReportReason('spam')).toBe(false);
    expect(isReportReason('Other')).toBe(false);
    expect(isReportReason(undefined)).toBe(false);
    expect(isReportReason(3)).toBe(false);
  });

  it('isReportContext: chat or game', () => {
    expect(isReportContext('chat')).toBe(true);
    expect(isReportContext('game')).toBe(true);
    expect(isReportContext('lobby')).toBe(false);
    expect(isReportContext(null)).toBe(false);
  });
});

describe('report expiry (90 days)', () => {
  it('a report counts for exactly 90 days', () => {
    expect(REPORT_EXPIRY_MS).toBe(90 * DAY);
    expect(reportActiveSince(NOW)).toBe(NOW - 90 * DAY);
    expect(isReportActive(NOW, NOW)).toBe(true);
    expect(isReportActive(NOW - 89 * DAY, NOW)).toBe(true);
    expect(isReportActive(NOW - 90 * DAY + 1, NOW)).toBe(true);
    expect(isReportActive(NOW - 90 * DAY, NOW)).toBe(false);
    expect(isReportActive(NOW - 200 * DAY, NOW)).toBe(false);
  });

  it('reportStats counts only active reports: total, distinct reporters, newest', () => {
    const stats = reportStats(
      [
        { reporterId: 'a', createdAt: NOW - 1 * DAY },
        { reporterId: 'a', createdAt: NOW - 2 * DAY },
        { reporterId: 'b', createdAt: NOW - 3 * DAY },
        // expired: neither counted nor a distinct reporter
        { reporterId: 'c', createdAt: NOW - 91 * DAY },
        { reporterId: 'a', createdAt: NOW - 120 * DAY },
      ],
      NOW,
    );
    expect(stats).toEqual({ total: 3, distinctReporters: 2, latestAt: NOW - 1 * DAY });
  });

  it('only expired reports: all zero', () => {
    expect(reportStats([{ reporterId: 'a', createdAt: NOW - 95 * DAY }], NOW)).toEqual({
      total: 0,
      distinctReporters: 0,
      latestAt: 0,
    });
  });
});

describe('compareReportedUsers (admin Reports order)', () => {
  const u = (id: string, distinctReporters: number, activeReports: number, latest: number) => ({
    id,
    distinctReporters,
    activeReports,
    latestReportAt: NOW - latest * DAY,
  });

  it('distinct reporters desc, then total desc, then latest desc, then id', () => {
    const list = [
      u('many-total', 1, 9, 1),
      u('two-old', 2, 2, 10),
      u('three', 3, 3, 30),
      u('two-new', 2, 2, 1),
      u('two-more', 2, 5, 40),
      u('b-tie', 1, 1, 5),
      u('a-tie', 1, 1, 5),
    ];
    expect([...list].sort(compareReportedUsers).map((x) => x.id)).toEqual([
      'three',
      'two-more',
      'two-new',
      'two-old',
      'many-total',
      'a-tie',
      'b-tie',
    ]);
  });
});

describe('sortReasonCounts', () => {
  it('drops zero counts, most frequent first, ties in the dialog order', () => {
    expect(
      sortReasonCounts([
        { reason: 'Cheating', count: 2 },
        { reason: 'Spam', count: 0 },
        { reason: 'Slow Play', count: 2 },
        { reason: 'Verbal Abuse', count: 5 },
      ]),
    ).toEqual([
      { reason: 'Verbal Abuse', count: 5 },
      { reason: 'Slow Play', count: 2 },
      { reason: 'Cheating', count: 2 },
    ]);
  });
});

describe('reportRateLimited', () => {
  it('allows up to REPORTS_PER_HOUR in the sliding hour', () => {
    const times = Array.from({ length: REPORTS_PER_HOUR - 1 }, (_, i) => NOW - i * 1000);
    expect(reportRateLimited(times, undefined, NOW)).toBe(false);
    expect(reportRateLimited([...times, NOW - 5000], undefined, NOW)).toBe(true);
  });

  it('times older than the window do not count', () => {
    const old = Array.from({ length: REPORTS_PER_HOUR }, () => NOW - REPORT_WINDOW_MS);
    expect(reportRateLimited(old, undefined, NOW)).toBe(false);
  });

  it('the same pair waits REPORT_PAIR_COOLDOWN_MS', () => {
    expect(reportRateLimited([NOW - 1000], NOW - 1000, NOW)).toBe(true);
    expect(reportRateLimited([], NOW - REPORT_PAIR_COOLDOWN_MS + 1, NOW)).toBe(true);
    expect(reportRateLimited([], NOW - REPORT_PAIR_COOLDOWN_MS, NOW)).toBe(false);
  });
});

describe('reportWarningDue', () => {
  it('never dismissed: shows from 3 active reports on', () => {
    expect(reportWarningDue(0, null, NOW)).toBe(false);
    expect(reportWarningDue(2, null, NOW)).toBe(false);
    expect(reportWarningDue(3, null, NOW)).toBe(true);
    expect(reportWarningDue(10, null, NOW)).toBe(true);
  });

  it('a missing count (older backend) never shows it', () => {
    expect(reportWarningDue(undefined as unknown as number, null, NOW)).toBe(false);
    expect(reportWarningDue(Number.NaN, null, NOW)).toBe(false);
  });

  it('dismissed: needs 3 new reports AND a week', () => {
    const dismissal = { dismissedAt: NOW, countAtDismiss: 3 };
    // a week later, but only 2 new reports
    expect(reportWarningDue(5, dismissal, NOW + REPORT_WARNING_INTERVAL_MS)).toBe(false);
    // 3 new reports, but less than a week
    expect(reportWarningDue(6, dismissal, NOW + REPORT_WARNING_INTERVAL_MS - 1)).toBe(false);
    // both
    expect(reportWarningDue(6, dismissal, NOW + REPORT_WARNING_INTERVAL_MS)).toBe(true);
    expect(reportWarningDue(9, dismissal, NOW + 30 * DAY)).toBe(true);
  });

  it('dismissed and reports expired below the threshold: hidden', () => {
    expect(reportWarningDue(2, { dismissedAt: NOW, countAtDismiss: 5 }, NOW + 30 * DAY)).toBe(
      false,
    );
  });

  it('expired reports lower the count: new ones are counted against the stored count', () => {
    // dismissed at 6, three expired since (3 left), three new arrived (6): no new ones on balance
    expect(reportWarningDue(6, { dismissedAt: NOW, countAtDismiss: 6 }, NOW + 60 * DAY)).toBe(
      false,
    );
  });
});

describe('parseReportWarningDismissal', () => {
  it('reads a valid record', () => {
    expect(parseReportWarningDismissal('{"dismissedAt":5,"countAtDismiss":3}')).toEqual({
      dismissedAt: 5,
      countAtDismiss: 3,
    });
  });

  it('missing or malformed → null', () => {
    expect(parseReportWarningDismissal(null)).toBeNull();
    expect(parseReportWarningDismissal('')).toBeNull();
    expect(parseReportWarningDismissal('nope')).toBeNull();
    expect(parseReportWarningDismissal('{"dismissedAt":"x","countAtDismiss":3}')).toBeNull();
    expect(parseReportWarningDismissal('null')).toBeNull();
  });
});

describe('admin cursor', () => {
  it('parses offsets; empty → 0; garbage → null', () => {
    expect(parseAdminCursor(undefined)).toBe(0);
    expect(parseAdminCursor('')).toBe(0);
    expect(parseAdminCursor('15')).toBe(15);
    expect(parseAdminCursor('-1')).toBeNull();
    expect(parseAdminCursor('1.5')).toBeNull();
    expect(parseAdminCursor('abc')).toBeNull();
  });

  it('next cursor: offset + page size, null on the last page', () => {
    expect(ADMIN_PAGE_SIZE).toBe(15);
    expect(nextAdminCursor(0, true)).toBe('15');
    expect(nextAdminCursor(30, true)).toBe('45');
    expect(nextAdminCursor(30, false)).toBeNull();
  });
});
