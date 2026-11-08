import type { GlobalChatMessage, GlobalChatPage } from '@drasil/shared';
import { create } from 'zustand';

export type GlobalChatStatus = 'connecting' | 'online' | 'offline';

export interface ChatThread {
  status: 'loading' | 'ready' | 'error';
  /** Reply ids, oldest → newest. */
  ids: string[];
}

interface GlobalChatState {
  status: GlobalChatStatus;
  /** Top-level message ids, oldest → newest. */
  topIds: string[];
  /** Every loaded message and reply by id. */
  byId: Record<string, GlobalChatMessage>;
  /** Older top-level messages exist on the server. */
  hasMore: boolean;
  loadingOlder: boolean;
  /** Loaded (or loading) reply threads by top-level id. */
  threads: Record<string, ChatThread>;
  /** Expanded top-level messages. */
  expanded: Record<string, true>;
  /** The latest rejected post (shown briefly); `seq` re-triggers the same text. */
  notice: { text: string; seq: number } | null;
  /** Sends a post through the open room connection; false while not connected. */
  post: ((body: string, parentId?: string) => boolean) | null;
}

const initial = (): Omit<GlobalChatState, 'post'> => ({
  status: 'connecting',
  topIds: [],
  byId: {},
  hasMore: false,
  loadingOlder: false,
  threads: {},
  expanded: {},
  notice: null,
});

/**
 * Home-page global chat (ADR-071). Written by `features/home/chat/useGlobalChatConnection.ts` (room
 * callbacks) and the REST loaders there; rows subscribe to their own message by id.
 */
export const useGlobalChat = create<GlobalChatState>()(() => ({ ...initial(), post: null }));

const set = useGlobalChat.setState;
const get = useGlobalChat.getState;

const byTime = (byId: Record<string, GlobalChatMessage>) => (a: string, b: string) => {
  const x = byId[a]!;
  const y = byId[b]!;
  return x.createdAt - y.createdAt || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
};

export const globalChat = {
  reset() {
    set({ ...initial(), post: null });
  },
  setStatus(status: GlobalChatStatus) {
    set({ status });
  },
  setPost(post: GlobalChatState['post']) {
    set({ post });
  },
  /** The join history: replaces everything (a re-join after a lost connection starts fresh). */
  setHistory(page: GlobalChatPage) {
    const byId: Record<string, GlobalChatMessage> = {};
    for (const m of page.messages) byId[m.id] = m;
    set({
      topIds: page.messages.map((m) => m.id),
      byId,
      hasMore: page.hasMore,
      loadingOlder: false,
      threads: {},
      expanded: {},
    });
  },
  setLoadingOlder(loadingOlder: boolean) {
    set({ loadingOlder });
  },
  /** An older page, put in front of the loaded messages (ids already present are skipped). */
  prependOlder(page: GlobalChatPage) {
    const { byId, topIds } = get();
    const next = { ...byId };
    const fresh = page.messages.filter((m) => !next[m.id]);
    for (const m of fresh) next[m.id] = m;
    set({
      byId: next,
      topIds: [...fresh.map((m) => m.id), ...topIds],
      hasMore: page.hasMore,
      loadingOlder: false,
    });
  },
  /** A live message: a new top-level message, or a reply (bumps the parent's count). */
  receive(message: GlobalChatMessage) {
    const { byId, topIds, threads } = get();
    if (byId[message.id]) return;
    const next = { ...byId, [message.id]: message };
    if (message.parentId === null) {
      set({ byId: next, topIds: [...topIds, message.id] });
      return;
    }
    const parent = byId[message.parentId];
    if (parent) next[parent.id] = { ...parent, replyCount: parent.replyCount + 1 };
    const thread = threads[message.parentId];
    set({
      byId: next,
      threads: thread
        ? { ...threads, [message.parentId]: { ...thread, ids: [...thread.ids, message.id] } }
        : threads,
    });
  },
  setThreadLoading(parentId: string) {
    const { threads } = get();
    set({ threads: { ...threads, [parentId]: { status: 'loading', ids: [] } } });
  },
  setThreadError(parentId: string) {
    const { threads } = get();
    const thread = threads[parentId];
    set({ threads: { ...threads, [parentId]: { status: 'error', ids: thread?.ids ?? [] } } });
  },
  /** The REST thread, merged with replies that arrived live while it loaded. */
  setThread(parentId: string, replies: GlobalChatMessage[]) {
    const { byId, threads } = get();
    const next = { ...byId };
    for (const r of replies) next[r.id] = r;
    const live = threads[parentId]?.ids ?? [];
    const ids = [...new Set([...replies.map((r) => r.id), ...live])].sort(byTime(next));
    const parent = next[parentId];
    if (parent && parent.replyCount !== ids.length) {
      next[parentId] = { ...parent, replyCount: ids.length };
    }
    set({ byId: next, threads: { ...threads, [parentId]: { status: 'ready', ids } } });
  },
  /** Expands / collapses a top-level message; true when it is now expanded. */
  toggle(id: string): boolean {
    const { expanded } = get();
    const next = { ...expanded };
    const open = !next[id];
    if (open) next[id] = true;
    else delete next[id];
    set({ expanded: next });
    return open;
  },
  notify(text: string) {
    set({ notice: { text, seq: (get().notice?.seq ?? 0) + 1 } });
  },
  clearNotice(seq: number) {
    if (get().notice?.seq === seq) set({ notice: null });
  },
};
