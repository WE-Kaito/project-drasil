import {
  GLOBAL_CHAT_ERROR_TEXT,
  globalChatCursor,
  globalChatRateLimited,
  type GlobalChatMessage,
} from '@drasil/shared';
import { useEffect } from 'react';
import { RoomJoinError, joinGlobalChat } from '../../../../colyseus/adapter';
import { fetchChatReplies, fetchOlderChat } from '../../../../data/globalChat';
import { globalChat, useGlobalChat } from '../../../../state/globalChatStore';

const RETRY_MS = 3000;
const RETRY_LIMIT = 5;

/**
 * Keeps the global chat room joined while the home page is mounted (ADR-071) and leaves it on
 * unmount. A lost connection is re-joined a few times (fresh history each time); a rejected
 * session is not retried. Renders nothing itself.
 */
export function useGlobalChatConnection() {
  useEffect(() => {
    let disposed = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let leave: (() => void) | undefined;

    const connect = () => {
      timer = undefined;
      globalChat.setStatus('connecting');
      joinGlobalChat({
        onHistory: (page) => {
          if (!disposed) globalChat.setHistory(page);
        },
        onMessage: (message) => {
          if (!disposed) globalChat.receive(message);
        },
        onDeleted: (deleted) => {
          if (!disposed) globalChat.remove(deleted);
        },
        onError: (error) => {
          if (!disposed) globalChat.notify(error.message || GLOBAL_CHAT_ERROR_TEXT[error.code]);
        },
        onClosed: () => {
          if (disposed) return;
          leave = undefined;
          globalChat.setPost(null);
          globalChat.setRemove(null);
          retry();
        },
      }).then(
        (connection) => {
          if (disposed) return connection.leave();
          retries = 0;
          leave = connection.leave;
          globalChat.setPost((body, parentId) => {
            connection.post(body, parentId);
            return true;
          });
          globalChat.setRemove(connection.remove);
          globalChat.setStatus('online');
        },
        (error: unknown) => {
          if (disposed) return;
          if (error instanceof RoomJoinError && (error.code === 401 || error.code === 403)) {
            globalChat.setStatus('offline');
            return;
          }
          retry();
        },
      );
    };

    const retry = () => {
      if (retries >= RETRY_LIMIT) {
        globalChat.setStatus('offline');
        return;
      }
      retries += 1;
      globalChat.setStatus('connecting');
      timer = setTimeout(connect, RETRY_MS);
    };

    globalChat.reset();
    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      leave?.();
      globalChat.reset();
    };
  }, []);
}

let lastPostAt: number | undefined;

/**
 * Sends a post. The 2 s limit is checked here first (the room checks it again), so a too-quick
 * post keeps its text. True when it went out.
 */
export function sendGlobalChat(body: string, parentId?: string): boolean {
  const post = useGlobalChat.getState().post;
  if (!post) return false;
  const now = Date.now();
  if (globalChatRateLimited(lastPostAt, now)) {
    globalChat.notify(GLOBAL_CHAT_ERROR_TEXT.rate_limited);
    return false;
  }
  if (!post(body, parentId)) return false;
  lastPostAt = now;
  return true;
}

/**
 * Asks the room to delete an own message (after the confirmation). The row goes when the room's
 * `deleted` broadcast arrives, like everyone else's view; a rejection shows as the notice.
 */
export function deleteGlobalChat(id: string) {
  const remove = useGlobalChat.getState().remove;
  if (remove) remove(id);
  else globalChat.notify(GLOBAL_CHAT_ERROR_TEXT.delete_failed);
}

/** Loads the next older page (scrolled to the top); no-op while loading or when none is left. */
export function loadOlderGlobalChat() {
  const { hasMore, loadingOlder, topIds, byId } = useGlobalChat.getState();
  const oldest: GlobalChatMessage | undefined = byId[topIds[0] ?? ''];
  if (!hasMore || loadingOlder || !oldest) return;
  globalChat.setLoadingOlder(true);
  fetchOlderChat(globalChatCursor(oldest)).then(
    (page) => globalChat.prependOlder(page),
    () => globalChat.setLoadingOlder(false),
  );
}

/** Expands / collapses a top-level message; the first expand loads its replies. */
export function toggleGlobalChatThread(id: string) {
  const open = globalChat.toggle(id);
  const thread = useGlobalChat.getState().threads[id];
  if (!open || (thread && thread.status !== 'error')) return;
  globalChat.setThreadLoading(id);
  fetchChatReplies(id).then(
    (replies) => globalChat.setThread(id, replies.messages),
    () => globalChat.setThreadError(id),
  );
}
