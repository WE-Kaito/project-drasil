import { GLOBAL_CHAT_MAX_LENGTH } from './globalChat';

/*
 * Private chat between accepted friends (ADR-079). Live traffic goes through the presence room
 * (targeted sends to the two users' connections, never a broadcast). A message for an offline
 * friend waits in `direct_messages_pending` until their next presence join, then is delivered and
 * deleted. The server keeps no history: each client stores its conversations in localStorage
 * (at most `DM_MAX_AGE_MS` old, `DM_HISTORY_MAX` per friend).
 */

/** Client → presence room: `DirectMessageSend`. */
export const DM_SEND = 'dm_send';
/** Presence room → a user's connections: `DirectMessageBatch` (live, echo, or queued delivery). */
export const DM_MESSAGES = 'dm';
/** Presence room → the sender's connections: queued messages reached the recipient. */
export const DM_DELIVERED = 'dm_delivered';
/** Presence room → a joining connection: the ids of my messages that are still queued. */
export const DM_PENDING = 'dm_pending';
/** Presence room → the sending connection: the send was rejected (`DirectMessageError`). */
export const DM_ERROR = 'dm_error';

/** Longest body, the same rule as the global chat (trimmed, 1–500 UTF-16 code units). */
export const DM_MAX_LENGTH = GLOBAL_CHAT_MAX_LENGTH;
/** At most one accepted message per user (all tabs) in this window, ms. */
export const DM_RATE_LIMIT_MS = 1000;
/** Queued (undelivered) messages per sender → recipient pair. */
export const DM_QUEUE_MAX = 50;
/** Queued messages and stored client history older than this are dropped, ms (3 days). */
export const DM_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Messages kept per conversation in the client history (newest win). */
export const DM_HISTORY_MAX = 200;

export interface DirectMessage {
  id: string;
  fromUserId: string;
  toUserId: string;
  body: string;
  /** Server time, ms since the epoch. */
  createdAt: number;
  /**
   * Only meaningful for the sender's copy: the recipient was offline, the message waits on the
   * server until they come online (`DM_DELIVERED` clears it). Always false for the recipient.
   */
  queued: boolean;
}

/** Client → room payload of `DM_SEND`. */
export interface DirectMessageSend {
  to: string;
  body: string;
}

/** Payload of `DM_MESSAGES`, oldest → newest. */
export interface DirectMessageBatch {
  messages: DirectMessage[];
}

/** Payload of `DM_DELIVERED`: these of my queued messages to `toUserId` were delivered. */
export interface DirectMessageDelivered {
  toUserId: string;
  ids: string[];
}

/** Payload of `DM_PENDING`: every id of mine still queued on the server (all recipients). */
export interface DirectMessagePending {
  ids: string[];
}

export type DirectMessageErrorCode =
  'invalid_body' | 'not_friends' | 'rate_limited' | 'queue_full' | 'failed';

export interface DirectMessageError {
  code: DirectMessageErrorCode;
  /** The friend the rejected message was for (empty when the payload had none). */
  to: string;
  /** Short, user-facing text. */
  message: string;
}

export const DM_ERROR_TEXT: Record<DirectMessageErrorCode, string> = {
  invalid_body: `Messages need 1–${DM_MAX_LENGTH} characters.`,
  not_friends: 'You can only message your friends.',
  rate_limited: 'Slow down: one message per second.',
  queue_full: `${DM_QUEUE_MAX} messages are already waiting for this friend.`,
  failed: 'Message could not be sent.',
};
