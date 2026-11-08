/**
 * Global chat on the home page (ADR-071): one shared Colyseus room for live traffic, Postgres
 * (`chat_messages`) for storage, REST (`/api/chat`) for older pages and reply threads. Messages are
 * plain text; replies are one level deep (a reply's parent is always a top-level message).
 */

/** Colyseus room name of the one shared global chat room. */
export const GLOBAL_CHAT_ROOM = 'global_chat';

/** Room → joining client: the newest top-level messages (`GlobalChatPage`). */
export const GLOBAL_CHAT_HISTORY = 'history';
/** Client → room: `GlobalChatPost`. */
export const GLOBAL_CHAT_POST = 'post';
/** Room → every client: one new message or reply (`GlobalChatMessage`). */
export const GLOBAL_CHAT_MESSAGE = 'message';
/** Room → the posting client: its post or delete was rejected (`GlobalChatError`). */
export const GLOBAL_CHAT_ERROR = 'error';
/** Client → room: delete one of the sender's own messages (`GlobalChatDelete`). */
export const GLOBAL_CHAT_DELETE = 'delete';
/** Room → every client: a message was deleted (`GlobalChatDeleted`); a top-level one with its replies. */
export const GLOBAL_CHAT_DELETED = 'deleted';

/** Longest accepted body, in UTF-16 code units after trimming. */
export const GLOBAL_CHAT_MAX_LENGTH = 500;
/** Top-level messages per page (join history and each older page). */
export const GLOBAL_CHAT_PAGE_SIZE = 50;
/** At most one accepted post per user in this window, ms. */
export const GLOBAL_CHAT_RATE_LIMIT_MS = 2000;
/** At most one accepted delete per user in this window, ms. */
export const GLOBAL_CHAT_DELETE_RATE_LIMIT_MS = 1000;
/** Retention: at most this many rows (replies included) … */
export const GLOBAL_CHAT_MAX_MESSAGES = 10_000;
/** … and nothing older than this, ms (7 days). */
export const GLOBAL_CHAT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Who wrote a message, as the avatar logic elsewhere needs it (ADR-065). */
export interface GlobalChatAuthor {
  id: string;
  displayName: string;
  /** Sprite avatar (`AVATARS` id). */
  avatarId: string;
  /** The Discord avatar URL when the option is on and unlocked, else null (the sprite shows). */
  discordAvatarUrl: string | null;
}

export interface GlobalChatMessage {
  id: string;
  /** null for a top-level message, else the top-level message it replies to. */
  parentId: string | null;
  body: string;
  /** Server time, ms since the epoch. */
  createdAt: number;
  author: GlobalChatAuthor;
  /** Replies of a top-level message at send time; always 0 for a reply. */
  replyCount: number;
}

/** Client → room payload. */
export interface GlobalChatPost {
  body: string;
  parentId?: string;
}

/** One page of top-level messages, oldest → newest; `hasMore`: older ones exist. */
export interface GlobalChatPage {
  messages: GlobalChatMessage[];
  hasMore: boolean;
}

/** `GET /api/chat/messages/:id/replies`: every reply of the thread, oldest → newest. */
export interface GlobalChatReplies {
  messages: GlobalChatMessage[];
}

/** Client → room payload of `GLOBAL_CHAT_DELETE`. */
export interface GlobalChatDelete {
  id: string;
}

/**
 * Room → every client after a hard delete. `parentId` null: a top-level message, its replies are
 * gone too (DB cascade); else a reply of that top-level message (its reply count drops by one).
 */
export interface GlobalChatDeleted {
  id: string;
  parentId: string | null;
}

export type GlobalChatErrorCode =
  | 'invalid_body'
  | 'invalid_parent'
  | 'rate_limited'
  | 'failed'
  | 'not_found'
  | 'not_allowed'
  | 'delete_rate_limited'
  | 'delete_failed';

export interface GlobalChatError {
  code: GlobalChatErrorCode;
  /** Short, user-facing text. */
  message: string;
}

export const GLOBAL_CHAT_ERROR_TEXT: Record<GlobalChatErrorCode, string> = {
  invalid_body: `Messages need 1–${GLOBAL_CHAT_MAX_LENGTH} characters.`,
  invalid_parent: 'That message can no longer be replied to.',
  rate_limited: 'Slow down: one message every 2 seconds.',
  failed: 'Message could not be sent.',
  not_found: 'That message no longer exists.',
  not_allowed: 'You can only delete your own messages.',
  delete_rate_limited: 'Slow down: one delete per second.',
  delete_failed: 'Message could not be deleted.',
};

export type GlobalChatPostCheck =
  | { ok: true; body: string; parentId: string | null }
  | { ok: false; code: 'invalid_body' | 'invalid_parent' };

/**
 * Shape check of a client post (pure): the body is trimmed and must hold 1–`GLOBAL_CHAT_MAX_LENGTH`
 * characters (longer is rejected, never cut; inner whitespace and newlines are kept); `parentId`,
 * when present, must be a non-empty string. Whether the parent exists and is top-level is the
 * server's database check.
 */
export function checkGlobalChatPost(raw: unknown): GlobalChatPostCheck {
  if (typeof raw !== 'object' || raw === null) return { ok: false, code: 'invalid_body' };
  const { body, parentId } = raw as { body?: unknown; parentId?: unknown };
  if (typeof body !== 'string') return { ok: false, code: 'invalid_body' };
  const text = body.trim();
  if (text.length === 0 || text.length > GLOBAL_CHAT_MAX_LENGTH) {
    return { ok: false, code: 'invalid_body' };
  }
  if (parentId === undefined || parentId === null) return { ok: true, body: text, parentId: null };
  if (typeof parentId !== 'string' || parentId.length === 0 || parentId.length > 64) {
    return { ok: false, code: 'invalid_parent' };
  }
  return { ok: true, body: text, parentId };
}

/** Shape check of a client delete (pure): the message id, or null when malformed. */
export function checkGlobalChatDelete(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id } = raw as { id?: unknown };
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null;
  return id;
}

/**
 * Rate limit (pure): a post at `now` is allowed when the user's last accepted post (`lastAt`, ms;
 * undefined = none) lies at least `GLOBAL_CHAT_RATE_LIMIT_MS` back.
 */
export const globalChatRateLimited = (
  lastAt: number | undefined,
  now: number,
  windowMs: number = GLOBAL_CHAT_RATE_LIMIT_MS,
) => lastAt !== undefined && now - lastAt < windowMs;

/** Cursor of an older page: the oldest loaded top-level message, `<createdAt>_<id>`. */
export const globalChatCursor = (message: Pick<GlobalChatMessage, 'createdAt' | 'id'>) =>
  `${message.createdAt}_${message.id}`;

/** Parses `globalChatCursor` output; null when malformed. */
export function parseGlobalChatCursor(raw: unknown): { createdAt: number; id: string } | null {
  if (typeof raw !== 'string') return null;
  const cut = raw.indexOf('_');
  if (cut <= 0) return null;
  const createdAt = Number(raw.slice(0, cut));
  const id = raw.slice(cut + 1);
  if (!Number.isSafeInteger(createdAt) || createdAt < 0 || id.length === 0 || id.length > 64) {
    return null;
  }
  return { createdAt, id };
}

/** "1 reply" / "3 replies"; empty for 0 (the label is hidden). */
export const replyCountLabel = (count: number) =>
  count <= 0 ? '' : count === 1 ? '1 reply' : `${count} replies`;
