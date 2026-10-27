/**
 * In-game chat (ADR-045): a room message beside the action stream, never part of `GameState`.
 * The client sends `{ text }` as `CHAT_MESSAGE`; the room validates it (`normalizeChatText`),
 * stamps seat, server time and id, and broadcasts a `ChatMessage` under the same type.
 */
import type { Seat } from './state';

export const CHAT_MESSAGE = 'chat';

/** Longest accepted message, in UTF-16 code units after trimming. */
export const CHAT_MAX_LENGTH = 500;

/** Client → room payload. */
export interface ChatRequest {
  text: string;
}

/** Room → clients broadcast. */
export interface ChatMessage {
  id: string;
  seat: Seat;
  text: string;
  /** Server time, ms since the epoch. */
  at: number;
}

/**
 * The text to broadcast, or null to reject: non-strings, empty (after trimming) and longer than
 * `CHAT_MAX_LENGTH` (rejected, never cut). Inner whitespace and newlines are kept.
 */
export function normalizeChatText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text.length === 0 || text.length > CHAT_MAX_LENGTH) return null;
  return text;
}
