import { lobbyFormatLabel, type ReportContext } from '@drasil/shared';
import { findMessageForReport } from '../chat/chatStore';
import { getGame } from '../rooms/lobbyRegistry';

/*
 * What a report is about, resolved on the server for the Discord webhook (ADR-083, human
 * 2026-11-11): never the client's text, only ids it sent. A chat report shows the message as stored
 * (text, author, time); a game report the two players and the format. Raw ids stay in the DB row
 * only. A later game transcript (being designed) plugs in as `transcriptUrl`.
 */

export type ReportSubject =
  | {
      kind: 'chat';
      /** Null: the message no longer exists (deleted / pruned) or no id was sent. */
      message: {
        authorName: string;
        /** The message was written by someone else than the reported user. */
        authorMismatch: boolean;
        body: string;
        createdAt: number;
      } | null;
    }
  | {
      kind: 'game';
      /** Null: the game room is gone (or no id was sent). */
      game: { players: [string, string]; format: string } | null;
      /** Reserved for the game transcript link (not built yet). */
      transcriptUrl?: string;
    }
  | null;

export async function resolveReportSubject(
  context: ReportContext | null,
  ref: string | null,
  reportedId: string,
): Promise<ReportSubject> {
  if (context === 'chat') {
    const row = ref ? await findMessageForReport(ref) : null;
    return {
      kind: 'chat',
      message: row && {
        authorName: row.authorName,
        authorMismatch: row.userId !== reportedId,
        body: row.body,
        createdAt: row.createdAt,
      },
    };
  }
  if (context === 'game') {
    const entry = ref ? getGame(ref) : null;
    return {
      kind: 'game',
      game: entry && {
        players: [entry.listing.players[0].displayName, entry.listing.players[1].displayName],
        format: lobbyFormatLabel(entry.listing.format),
      },
    };
  }
  return null;
}
