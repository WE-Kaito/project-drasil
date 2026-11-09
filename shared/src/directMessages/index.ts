import type { FriendRelation } from '../friends/index';
import { checkGlobalChatPost } from '../types/globalChat';
import {
  DM_HISTORY_MAX,
  DM_MAX_AGE_MS,
  DM_QUEUE_MAX,
  type DirectMessage,
  type DirectMessageErrorCode,
} from '../types/directMessages';

/*
 * Pure rules of the private chat (ADR-079): the shape check and the friendship rule the presence
 * room applies, and the client-side history ("DM log") helpers the frontend store persists.
 */

export type DirectMessageSendCheck =
  | { ok: true; to: string; body: string }
  | { ok: false; code: 'invalid_body' | 'not_friends'; to: string };

/**
 * Shape check of a client `DM_SEND` payload: `to` a non-empty id (≤ 64 characters), the body the
 * same as a global chat post (trimmed, 1–`DM_MAX_LENGTH` characters, longer is rejected, never
 * cut). A missing recipient is `not_friends` (there is nobody to message).
 */
export function checkDirectMessageSend(raw: unknown): DirectMessageSendCheck {
  if (typeof raw !== 'object' || raw === null) return { ok: false, code: 'invalid_body', to: '' };
  const { to, body } = raw as { to?: unknown; body?: unknown };
  if (typeof to !== 'string' || to.length === 0 || to.length > 64) {
    return { ok: false, code: 'not_friends', to: '' };
  }
  const check = checkGlobalChatPost({ body });
  if (!check.ok) return { ok: false, code: 'invalid_body', to };
  return { ok: true, to, body: check.body };
}

/**
 * Whether `meId` may message `toId`: only accepted friends, and a block in either direction
 * forbids it (a block also deletes the friendship, this is the belt to those braces).
 */
export function directMessageDecision(
  meId: string,
  toId: string,
  relation: FriendRelation,
): { ok: true } | { error: Extract<DirectMessageErrorCode, 'not_friends'> } {
  if (meId === toId) return { error: 'not_friends' };
  if (relation.iBlocked || relation.blockedMe) return { error: 'not_friends' };
  if (relation.friendship?.status !== 'accepted') return { error: 'not_friends' };
  return { ok: true };
}

/** The pair already has `DM_QUEUE_MAX` queued messages: another one is rejected. */
export const directMessageQueueFull = (queued: number) => queued >= DM_QUEUE_MAX;

/** A queued message older than `DM_MAX_AGE_MS` at `now` is dropped instead of delivered. */
export const directMessageExpired = (createdAt: number, now: number) =>
  createdAt < now - DM_MAX_AGE_MS;

// ---------------------------------------------------------------------------------------------
// Client history.

/** One stored message of a conversation with one friend. */
export interface DmLogEntry {
  id: string;
  /** I wrote it. */
  mine: boolean;
  body: string;
  /** Server time, ms. */
  createdAt: number;
  /** Mine and still waiting on the server for the friend to come online. */
  queued: boolean;
}

/** Every stored conversation of one user: friend id → entries oldest → newest; read marks. */
export interface DmBook {
  convos: Record<string, DmLogEntry[]>;
  /** friend id → `createdAt` of the newest message from them I have seen. */
  readAt: Record<string, number>;
}

/** The friend a message belongs to, seen from `meId`. */
export const dmPeer = (meId: string, message: Pick<DirectMessage, 'fromUserId' | 'toUserId'>) =>
  message.fromUserId === meId ? message.toUserId : message.fromUserId;

/** A server message as `meId` stores it. */
export const toDmLogEntry = (meId: string, message: DirectMessage): DmLogEntry => ({
  id: message.id,
  mine: message.fromUserId === meId,
  body: message.body,
  createdAt: message.createdAt,
  queued: message.fromUserId === meId && message.queued,
});

const byTime = (a: DmLogEntry, b: DmLogEntry) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Retention: nothing older than `DM_MAX_AGE_MS` at `now`, at most `DM_HISTORY_MAX` (the newest),
 * sorted oldest → newest. Returns the same array when nothing changed.
 */
export function pruneDmLog(entries: readonly DmLogEntry[], now: number): DmLogEntry[] {
  const cutoff = now - DM_MAX_AGE_MS;
  let kept = entries.filter((e) => e.createdAt >= cutoff);
  if (kept.length > DM_HISTORY_MAX) kept = [...kept].sort(byTime).slice(-DM_HISTORY_MAX);
  return kept.length === entries.length ? (entries as DmLogEntry[]) : kept;
}

/**
 * Adds entries to a conversation: deduplicated by id (a second copy keeps `queued` only when
 * both copies are queued, so a delivered state is never undone), sorted, pruned.
 */
export function addDmEntries(
  entries: readonly DmLogEntry[],
  incoming: readonly DmLogEntry[],
  now: number,
): DmLogEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const entry of incoming) {
    const known = byId.get(entry.id);
    byId.set(entry.id, known ? { ...known, queued: known.queued && entry.queued } : entry);
  }
  return pruneDmLog([...byId.values()].sort(byTime), now);
}

/** `ids` reached the friend: their "delivered when …" hint goes. Same array when none matched. */
export function markDmDelivered(entries: DmLogEntry[], ids: ReadonlySet<string>): DmLogEntry[] {
  if (!entries.some((e) => e.queued && ids.has(e.id))) return entries;
  return entries.map((e) => (e.queued && ids.has(e.id) ? { ...e, queued: false } : e));
}

/**
 * The server's list of my still-queued ids (sent on every presence join): any of my entries
 * marked queued that is not in it was delivered while I was away. Same array when none changed.
 */
export function settleDmQueued(entries: DmLogEntry[], stillQueued: ReadonlySet<string>) {
  if (!entries.some((e) => e.queued && !stillQueued.has(e.id))) return entries;
  return entries.map((e) => (e.queued && !stillQueued.has(e.id) ? { ...e, queued: false } : e));
}

/**
 * Unread messages from the friend: newer than both the read mark and my own newest message
 * (writing implies having read what came before, like the game chat).
 */
export function dmUnreadCount(entries: readonly DmLogEntry[], readAt: number): number {
  let mark = readAt;
  for (const e of entries) if (e.mine && e.createdAt > mark) mark = e.createdAt;
  let count = 0;
  for (const e of entries) if (!e.mine && e.createdAt > mark) count += 1;
  return count;
}

const isEntry = (raw: unknown): raw is DmLogEntry => {
  if (typeof raw !== 'object' || raw === null) return false;
  const e = raw as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.mine === 'boolean' &&
    typeof e.body === 'string' &&
    typeof e.createdAt === 'number' &&
    Number.isFinite(e.createdAt) &&
    typeof e.queued === 'boolean'
  );
};

/**
 * Reads a stored book (anything: corrupt storage yields an empty book): invalid entries are
 * skipped, every conversation pruned at `now`, empty conversations and their read marks dropped.
 */
export function parseDmBook(raw: unknown, now: number): DmBook {
  const book: DmBook = { convos: {}, readAt: {} };
  if (typeof raw !== 'object' || raw === null) return book;
  const { convos, readAt } = raw as { convos?: unknown; readAt?: unknown };
  if (typeof convos === 'object' && convos !== null && !Array.isArray(convos)) {
    for (const [peer, list] of Object.entries(convos)) {
      if (!Array.isArray(list)) continue;
      const kept = addDmEntries([], list.filter(isEntry), now);
      if (kept.length > 0) book.convos[peer] = kept;
    }
  }
  if (typeof readAt === 'object' && readAt !== null && !Array.isArray(readAt)) {
    for (const [peer, at] of Object.entries(readAt)) {
      if (book.convos[peer] && typeof at === 'number' && Number.isFinite(at)) {
        book.readAt[peer] = at;
      }
    }
  }
  return book;
}

/** Prunes every conversation at `now`; drops empty ones and their read marks. */
export function pruneDmBook(book: DmBook, now: number): DmBook {
  const out: DmBook = { convos: {}, readAt: {} };
  for (const [peer, list] of Object.entries(book.convos)) {
    const kept = pruneDmLog(list, now);
    if (kept.length === 0) continue;
    out.convos[peer] = kept;
    if (book.readAt[peer] !== undefined) out.readAt[peer] = book.readAt[peer];
  }
  return out;
}

/**
 * Two copies of the same user's book (this tab and another tab's storage write): conversations
 * are united by id (delivered wins over queued), read marks take the later one.
 */
export function mergeDmBooks(a: DmBook, b: DmBook, now: number): DmBook {
  const out: DmBook = { convos: { ...a.convos }, readAt: { ...a.readAt } };
  for (const [peer, list] of Object.entries(b.convos)) {
    out.convos[peer] = addDmEntries(out.convos[peer] ?? [], list, now);
  }
  for (const [peer, at] of Object.entries(b.readAt)) {
    out.readAt[peer] = Math.max(out.readAt[peer] ?? 0, at);
  }
  return pruneDmBook(out, now);
}
