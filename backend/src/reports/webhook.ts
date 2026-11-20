import { SYSTEM_REPORTER_NAME, type ReportReason } from '@drasil/shared';
import type {
  ReportAttachment,
  ReportMessage,
  ReportSubject,
  TranscriptStatus,
} from './reportSubject';

/*
 * The Discord webhook post of a new report (ADR-083). The message is built here from server data
 * only (never from a client-built body, unlike the old app's report forwarder) and posted best
 * effort: a missing URL skips it, a failure is logged and never fails the report.
 */

export interface ReportWebhookInput {
  /** Null: a SYSTEM report (ADR-090). */
  reporter: { displayName: string; discordId: string } | null;
  reported: { displayName: string; discordId: string };
  reason: ReportReason;
  /** What it is about, resolved on the server (`resolveReportSubject`); no raw ids shown. */
  subject: ReportSubject;
  /** The reported user's active reports after this one. */
  stats: { total: number; distinctReporters: number };
  /**
   * A report from a game (ADR-084): the transcript file, sent as `files[0]` of a multipart post.
   */
  attachment?: ReportAttachment | null;
}

/** Text inside a Discord message: markdown and mentions neutralised, length capped. */
const plain = (text: string, max = 100) =>
  text.replace(/[\\`*_~|>#[\]()@<]/g, (c) => `\\${c}`).slice(0, max);

/** Discord's own timestamp markup: shown in each reader's time zone. */
const discordTime = (ms: number) => `<t:${Math.floor(ms / 1000)}:f>`;

type Field = { name: string; value: string; inline: boolean };

const messageFields = (m: ReportMessage): Field[] => [
  {
    name: 'Message author',
    value: `${plain(m.authorName)}${m.authorMismatch ? ' (not the reported user)' : ''} · ${discordTime(m.createdAt)}`,
    inline: false,
  },
  { name: 'Message', value: plain(m.body, 1000) || '(empty)', inline: false },
];

/** The transcript line of a report from a game (ADR-084). */
function transcriptField(status: TranscriptStatus, spectator: boolean): Field {
  const value: Record<TranscriptStatus, string> = {
    attached: spectator ? 'Attached: spectator chat' : "Attached: players' chat and full game log",
    room_gone: 'None: the room has already closed',
    not_member: `None: the reporter was not a ${spectator ? 'spectator' : 'player'} in this game`,
    unavailable: 'None: the room did not answer',
  };
  return { name: 'Transcript', value: value[status], inline: false };
}

const gameWhere = (
  label: string,
  game: { players: [string, string]; format: string } | null,
): Field => ({
  name: 'Where',
  value: game
    ? `${label}: ${plain(game.players[0])} vs ${plain(game.players[1])} (${game.format})`
    : `${label} (the room has already closed)`,
  inline: false,
});

/** Embed fields describing the subject (chat message / game / spectator chat). */
export function subjectFields(subject: ReportSubject): Field[] {
  if (subject === null) return [{ name: 'Where', value: 'Not given', inline: false }];
  if (subject.kind === 'customCardArt') {
    return [
      { name: 'Where', value: 'Custom card creator: art check before saving', inline: false },
      // Escaped like any text: Discord shows it, but does not turn it into a link or preview.
      { name: 'Image URL', value: plain(subject.url, 1000), inline: false },
      {
        name: 'NSFW score',
        value: `${Math.round(subject.score * 100)} % Porn + Hentai`,
        inline: false,
      },
    ];
  }
  if (subject.kind === 'chat') {
    const m = subject.message;
    if (!m) {
      return [
        { name: 'Where', value: 'Global chat', inline: false },
        { name: 'Message', value: 'The message no longer exists (deleted).', inline: false },
      ];
    }
    return [{ name: 'Where', value: 'Global chat', inline: false }, ...messageFields(m)];
  }
  if (subject.kind === 'spectatorChat') {
    return [
      gameWhere('Spectator chat of the online game', subject.game),
      ...(subject.message
        ? messageFields(subject.message)
        : [{ name: 'Message', value: 'Not found in the spectator chat.', inline: false }]),
      transcriptField(subject.transcript, true),
    ];
  }
  return [gameWhere('Online game', subject.game), transcriptField(subject.transcript, false)];
}

/** The webhook JSON body (Discord "Execute Webhook"): one embed, no mentions parsed. */
export function buildReportWebhookBody(input: ReportWebhookInput) {
  return {
    username: 'Drasil Reports',
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: input.reporter ? 'New user report' : 'New system report',
        color: 0xf59e0b,
        fields: [
          {
            name: 'Reported',
            value: `${plain(input.reported.displayName)} (${input.reported.discordId})`,
            inline: true,
          },
          {
            name: 'Reporter',
            value: input.reporter
              ? `${plain(input.reporter.displayName)} (${input.reporter.discordId})`
              : SYSTEM_REPORTER_NAME,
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

/**
 * The request body: JSON, or with a transcript (ADR-084) Discord's multipart form: `payload_json`
 * (the JSON body plus `attachments: [{ id: 0, filename }]`) and the file as `files[0]`
 * (text/plain). The boundary header comes from `fetch` itself.
 */
export function webhookRequestBody(input: ReportWebhookInput): {
  headers?: Record<string, string>;
  body: string | FormData;
} {
  const json = buildReportWebhookBody(input);
  const file = input.attachment;
  if (!file) {
    return { headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) };
  }
  const form = new FormData();
  form.append(
    'payload_json',
    JSON.stringify({
      ...json,
      attachments: [{ id: 0, filename: file.filename, description: 'Report transcript' }],
    }),
  );
  form.append(
    'files[0]',
    new Blob([file.content], { type: 'text/plain; charset=utf-8' }),
    file.filename,
  );
  return { body: form };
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
      ...webhookRequestBody(input),
      signal: AbortSignal.timeout(input.attachment ? 15000 : 5000),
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
