import type { ChatMessage, Seat } from '@drasil/shared';
import { create } from 'zustand';

/**
 * Read state of the in-game chat (unread indicator, human 2026-11-05): the server time (`at`) of
 * the newest message the reader has seen, per online game. Client only, no backend involvement:
 * the room's chat history arrives with every snapshot, so after a reload the stored mark tells
 * which of those messages are new.
 *
 * Storage: one `localStorage` key `drasil.chatSeen`, a JSON object `{ [gameId]: at }`, capped at
 * the `MAX_GAMES` most recently read games (no growing pile of keys). The local `/playground` game has
 * no game id: its mark lives in memory only (it has no opponent who could write anyway).
 */
const STORAGE_KEY = 'drasil.chatSeen';
const MAX_GAMES = 20;

type SeenMap = Record<string, number>;

function readAll(): SeenMap {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: SeenMap = {};
    for (const [id, at] of Object.entries(parsed))
      if (typeof at === 'number' && Number.isFinite(at)) out[id] = at;
    return out;
  } catch {
    return {};
  }
}

function writeSeen(gameId: string, at: number) {
  try {
    const all = readAll();
    all[gameId] = at;
    const kept = Object.entries(all)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_GAMES);
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // storage unavailable: the mark holds for this page only
  }
}

interface ChatReadState {
  /** Online game id; null for the local game (in memory only). */
  gameId: string | null;
  /** `at` of the newest seen message; 0 = nothing seen. */
  seenAt: number;
}

export const useChatRead = create<ChatReadState>()(() => ({ gameId: null, seenAt: 0 }));

export const chatRead = {
  /** A game starts (or is joined / reloaded): loads its stored mark. */
  begin(gameId: string | null) {
    useChatRead.setState({ gameId, seenAt: gameId === null ? 0 : (readAll()[gameId] ?? 0) });
  },
  /** Everything up to `at` has been seen (the chat is visible). Never moves back. */
  markRead(at: number) {
    const { gameId, seenAt } = useChatRead.getState();
    if (at <= seenAt) return;
    useChatRead.setState({ seenAt: at });
    if (gameId !== null) writeSeen(gameId, at);
  },
};

/**
 * Whether `messages` hold one from someone else that is newer than both the read mark and the
 * reader's own newest message (writing implies having read what came before). `ownSeat` null:
 * a spectator, every message is someone else's.
 */
export function hasUnreadChat(
  messages: readonly ChatMessage[],
  ownSeat: Seat | null,
  seenAt: number,
): boolean {
  let mark = seenAt;
  for (const m of messages) if (m.seat === ownSeat && m.at > mark) mark = m.at;
  return messages.some((m) => m.seat !== ownSeat && m.at > mark);
}
