import type { ReportReason } from '@drasil/shared';
import type { ReportSubject } from './reportSubject';

/*
 * The Discord webhook post of a new report (ADR-083). The message is built here from server data
 * only (never from a client-built body, unlike the old app's report forwarder) and posted best
 * effort: a missing URL skips it, a failure is logged and never fails the report.
 */

export interface ReportWebhookInput {
  reporter: { displayName: string; discordId: string };
  reported: { displayName: string; discordId: string };
  reason: ReportReason;
  /** What it is about, resolved on the server (`resolveReportSubject`); no raw ids shown. */
  subject: ReportSubject;
  /** The reported user's active reports after this one. */
  stats: { total: number; distinctReporters: number };
}

/** Text inside a Discord message: markdown and mentions neutralised, length capped. */
const plain = (text: string, max = 100) =>
  text.replace(/[\\`*_~|>#[\]()@<]/g, (c) => `\\${c}`).slice(0, max);

/** Discord's own timestamp markup: shown in each reader's time zone. */
const discordTime = (ms: number) => `<t:${Math.floor(ms / 1000)}:f>`;

/** Embed fields describing the subject (chat message / game); extend here for a transcript. */
export function subjectFields(
  subject: ReportSubject,
): { name: string; value: string; inline: boolean }[] {
  if (subject === null) return [{ name: 'Where', value: 'Not given', inline: false }];
  if (subject.kind === 'chat') {
    const m = subject.message;
    if (!m) {
      return [
        { name: 'Where', value: 'Global chat', inline: false },
        { name: 'Message', value: 'The message no longer exists (deleted).', inline: false },
      ];
    }
    return [
      { name: 'Where', value: 'Global chat', inline: false },
      {
        name: 'Message author',
        value: `${plain(m.authorName)}${m.authorMismatch ? ' (not the reported user)' : ''} · ${discordTime(m.createdAt)}`,
        inline: false,
      },
      { name: 'Message', value: plain(m.body, 1000) || '(empty)', inline: false },
    ];
  }
  const fields = [
    {
      name: 'Where',
      value: subject.game
        ? `Online game: ${plain(subject.game.players[0])} vs ${plain(subject.game.players[1])} (${subject.game.format})`
        : 'Online game (the room has already closed)',
      inline: false,
    },
  ];
  if (subject.transcriptUrl) {
    fields.push({ name: 'Transcript', value: subject.transcriptUrl, inline: false });
  }
  return fields;
}

/** The webhook JSON body (Discord "Execute Webhook"): one embed, no mentions parsed. */
export function buildReportWebhookBody(input: ReportWebhookInput) {
  return {
    username: 'Drasil Reports',
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: 'New user report',
        color: 0xf59e0b,
        fields: [
          {
            name: 'Reported',
            value: `${plain(input.reported.displayName)} (${input.reported.discordId})`,
            inline: true,
          },
          {
            name: 'Reporter',
            value: `${plain(input.reporter.displayName)} (${input.reporter.discordId})`,
            inline: true,
          },
          { name: 'Reason', value: input.reason, inline: false },
          ...subjectFields(input.subject),
          {
            name: 'Active reports (90 days)',
            value: `${input.stats.total} total, ${input.stats.distinctReporters} distinct reporters`,
            inline: false,
          },
        ],
      },
    ],
  };
}

/** Posts the message when a URL is configured. Never throws; returns whether it was delivered. */
export async function postReportWebhook(
  url: string | undefined,
  input: ReportWebhookInput,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildReportWebhookBody(input)),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.error('report webhook failed with', res.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error('report webhook failed', error);
    return false;
  }
}
