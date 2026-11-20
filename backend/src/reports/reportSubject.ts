import { lobbyFormatLabel, parseSpectatorChatReportRef, type ReportContext } from '@drasil/shared';
import { matchMaker } from '@colyseus/core';
import { findMessageForReport } from '../chat/chatStore';
import { getGame } from '../rooms/lobbyRegistry';
import {
  TRANSCRIPT_FILENAME,
  buildTranscriptText,
  type RoomTranscript,
  type TranscriptKind,
} from './transcript';

/*
 * What a report is about, resolved on the server for the Discord webhook (ADR-083, human
 * 2026-11-11): never the client's text, only ids it sent. A chat report shows the message as stored
 * (text, author, time); a game report the two players and the format. Raw ids stay in the DB row
 * only. Reports from a game carry a transcript file (ADR-084): a seat's `game` report the players'
 * chat and the full log, a spectator's `spectatorChat` report the spectator chat only — snapshotted
 * from the room at this moment, only when the reporter was a seat / a spectator of it.
 */

/**
 * Why a game report has a transcript or not: `attached`; `room_gone` (the room has closed, or no
 * game id); `not_member` (the reporter was no seat of the game / no spectator of it);
 * `unavailable` (the room did not answer).
 */
export type TranscriptStatus = 'attached' | 'room_gone' | 'not_member' | 'unavailable';

export interface ReportGame {
  players: [string, string];
  format: string;
}

/** A chat message as the webhook shows it. */
export interface ReportMessage {
  authorName: string;
  /** The message was written by someone else than the reported user. */
  authorMismatch: boolean;
  body: string;
  createdAt: number;
}

export type ReportSubject =
  | {
      kind: 'chat';
      /** Null: the message no longer exists (deleted / pruned) or no id was sent. */
      message: ReportMessage | null;
    }
  | {
      kind: 'game';
      /** Null: the game room is gone (or no id was sent). */
      game: ReportGame | null;
      transcript: TranscriptStatus;
    }
  | {
      kind: 'spectatorChat';
      game: ReportGame | null;
      /** The reported message from the room's spectator chat; null: not found / no transcript. */
      message: ReportMessage | null;
      transcript: TranscriptStatus;
    }
  | {
      /** A SYSTEM report of the custom card art check (ADR-090). */
      kind: 'customCardArt';
      url: string;
      /** Porn + Hentai probability. */
      score: number;
    }
  | null;

/** A text file for the webhook post. */
export interface ReportAttachment {
  filename: string;
  content: string;
}

export interface ResolvedReport {
  subject: ReportSubject;
  attachment: ReportAttachment | null;
}

/** Room seam (tests replace `transcript`): the room's `reportTranscript` via the match maker. */
export const reportRooms = {
  transcript: (gameId: string, reporterId: string, kind: TranscriptKind) =>
    matchMaker.remoteRoomCall(gameId, 'reportTranscript', [reporterId, kind]) as Promise<
      RoomTranscript | undefined
    >,
};

async function roomTranscript(
  gameId: string,
  reporterId: string,
  kind: TranscriptKind,
): Promise<{ status: TranscriptStatus; result: RoomTranscript | null }> {
  try {
    const result = await reportRooms.transcript(gameId, reporterId, kind);
    if (!result) return { status: 'unavailable', result: null };
    return { status: result.ok ? 'attached' : 'not_member', result };
  } catch (error) {
    console.error('report transcript failed', error);
    return { status: 'unavailable', result: null };
  }
}

const gameOf = (gameId: string | null): ReportGame | null => {
  const entry = gameId ? getGame(gameId) : null;
  return (
    entry && {
      players: [entry.listing.players[0].displayName, entry.listing.players[1].displayName],
      format: lobbyFormatLabel(entry.listing.format),
    }
  );
};

export async function resolveReportSubject(
  context: ReportContext | null,
  ref: string | null,
  reportedId: string,
  reporterId: string,
): Promise<ResolvedReport> {
  if (context === 'chat') {
    const row = ref ? await findMessageForReport(ref) : null;
    return {
      subject: {
        kind: 'chat',
        message: row && {
          authorName: row.authorName,
          authorMismatch: row.userId !== reportedId,
          body: row.body,
          createdAt: row.createdAt,
        },
      },
      attachment: null,
    };
  }
  if (context === 'game') {
    const game = gameOf(ref);
    if (!ref || !game)
      return { subject: { kind: 'game', game, transcript: 'room_gone' }, attachment: null };
    const { status, result } = await roomTranscript(ref, reporterId, 'game');
    return {
      subject: { kind: 'game', game, transcript: status },
      attachment:
        result?.ok === true
          ? { filename: TRANSCRIPT_FILENAME.game, content: buildTranscriptText(result.data) }
          : null,
    };
  }
  if (context === 'spectatorChat') {
    const parsed = ref ? parseSpectatorChatReportRef(ref) : null;
    const game = gameOf(parsed?.gameId ?? null);
    if (!parsed || !game) {
      return {
        subject: { kind: 'spectatorChat', game, message: null, transcript: 'room_gone' },
        attachment: null,
      };
    }
    const { status, result } = await roomTranscript(parsed.gameId, reporterId, 'spectatorChat');
    const data = result?.ok === true && result.data.kind === 'spectatorChat' ? result.data : null;
    const m = data?.messages.find((x) => x.id === parsed.messageId) ?? null;
    return {
      subject: {
        kind: 'spectatorChat',
        game,
        message: m && {
          authorName: m.displayName,
          authorMismatch: m.userId !== reportedId,
          body: m.text,
          createdAt: m.at,
        },
        transcript: status,
      },
      attachment: data
        ? { filename: TRANSCRIPT_FILENAME.spectatorChat, content: buildTranscriptText(data) }
        : null,
    };
  }
  return { subject: null, attachment: null };
}
