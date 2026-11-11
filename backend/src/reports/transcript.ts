import {
  logEntryText,
  type ChatMessage,
  type RoomLogItem,
  type Seat,
  type SpectatorChatMessage,
} from '@drasil/shared';

/*
 * Report transcripts (human 2026-11-11, ADR-084): a plain-text file attached to the Discord
 * webhook post of a report from a game. A seat's report (`game`) gets the players' chat and the
 * full, unredacted game log (admins only, hidden cards marked); a spectator's report of a
 * spectator-chat message (`spectatorChat`) gets the spectator chat only. The game room snapshots
 * its history at the moment of the report (`GameRoom.reportTranscript`); this module only writes
 * the text. Pure.
 */

/** Which transcript a report asks the room for. */
export type TranscriptKind = 'game' | 'spectatorChat';

/** What the room hands out for a transcript (plain data: it may cross the IPC boundary). */
export type TranscriptData =
  | {
      kind: 'game';
      /** Seat order (index = `Seat`). */
      players: [string, string];
      format: string;
      capturedAt: number;
      log: RoomLogItem[];
      chat: ChatMessage[];
    }
  | {
      kind: 'spectatorChat';
      players: [string, string];
      format: string;
      capturedAt: number;
      messages: SpectatorChatMessage[];
    };

/**
 * `GameRoom.reportTranscript`: the data, or why there is none (`not_member`: the reporter was no
 * seat of the game / never a spectator of it).
 */
export type RoomTranscript =
  { ok: true; data: TranscriptData } | { ok: false; reason: 'not_member' };

/** Discord's attachment limit for webhooks without a boosted server (8 MB), with headroom. */
export const TRANSCRIPT_MAX_BYTES = 8 * 1024 * 1024 - 64 * 1024;

export const TRANSCRIPT_FILENAME: Record<TranscriptKind, string> = {
  game: 'game-transcript.txt',
  spectatorChat: 'spectator-chat-transcript.txt',
};

const pad = (n: number) => String(n).padStart(2, '0');

/** "14:03:22" in UTC. */
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
};

/** "2026-11-11" in UTC. */
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Continuation lines of a multi-line chat text, indented under their message. */
const indent = (text: string) => text.replace(/\r?\n/g, '\n    ');

interface Line {
  at: number;
  text: string;
}

/**
 * Lines in time order (both inputs are already chronological; at equal times the game log comes
 * first), with a "--- date ---" line whenever the UTC day changes.
 */
function merge(a: readonly Line[], b: readonly Line[]): string[] {
  const out: string[] = [];
  let i = 0;
  let j = 0;
  let lastDay = '';
  while (i < a.length || j < b.length) {
    const next = j >= b.length || (i < a.length && a[i]!.at <= b[j]!.at) ? a[i++]! : b[j++]!;
    const d = day(next.at);
    if (d !== lastDay) {
      out.push(`--- ${d} ---`);
      lastDay = d;
    }
    out.push(`[${clock(next.at)} UTC] ${next.text}`);
  }
  return out;
}

/** Keeps the newest lines within `maxBytes` (header included); says how many older ones went. */
function fit(header: string[], lines: string[], maxBytes: number): string {
  const bytes = (s: string) => Buffer.byteLength(s, 'utf8') + 1;
  let total = header.reduce((n, l) => n + bytes(l), 0);
  let start = lines.length;
  // A reserve for the "omitted" note.
  const reserve = 120;
  while (start > 0 && total + bytes(lines[start - 1]!) + reserve <= maxBytes) {
    start -= 1;
    total += bytes(lines[start]!);
  }
  const kept = lines.slice(start);
  const note = start > 0 ? [`… ${start} older lines omitted (size limit)`] : [];
  return [...header, ...note, ...kept].join('\n') + '\n';
}

/** The transcript file's text. */
export function buildTranscriptText(
  data: TranscriptData,
  maxBytes: number = TRANSCRIPT_MAX_BYTES,
): string {
  const seatName = (seat: Seat) => `Seat ${seat + 1} · ${data.players[seat]}`;
  const header = [
    data.kind === 'game'
      ? "Drasil game transcript: players' chat and full game log"
      : 'Drasil spectator chat transcript',
    `Players: ${seatName(0)}, ${seatName(1)}`,
    `Format: ${data.format}`,
    `Captured: ${day(data.capturedAt)} ${clock(data.capturedAt)} UTC`,
    data.kind === 'game'
      ? 'Times are UTC. Cards hidden from the other seat are named and marked "(hidden)".'
      : 'Times are UTC.',
    '',
  ];
  if (data.kind === 'spectatorChat') {
    const lines = merge(
      data.messages.map((m) => ({
        at: m.at,
        text: `${m.displayName} (spectator chat): ${indent(m.text)}`,
      })),
      [],
    );
    return fit(header, lines.length ? lines : ['(no spectator messages)'], maxBytes);
  }
  // A line without a time (an older room) takes the previous one's.
  let last = 0;
  const log = data.log.map((item) => {
    last = item.at ?? last;
    const text = logEntryText(item.entry, undefined, (seat) => seatName(seat));
    return { at: last, text: `${seatName(item.entry.seat)}: ${text}` };
  });
  const chat = data.chat.map((m) => ({
    at: m.at,
    text: `${data.players[m.seat]} (chat): ${indent(m.text)}`,
  }));
  const lines = merge(log, chat);
  return fit(header, lines.length ? lines : ['(nothing logged yet)'], maxBytes);
}
