import {
  DM_ERROR_TEXT,
  addDmEntries,
  dmPeer,
  dmUnreadCount,
  markDmDelivered,
  mergeDmBooks,
  parseDmBook,
  pruneDmBook,
  settleDmQueued,
  toDmLogEntry,
  type DirectMessage,
  type DirectMessageDelivered,
  type DirectMessageError,
  type DirectMessagePending,
  type DmBook,
  type DmLogEntry,
  type FriendUser,
} from '@drasil/shared';
import { create } from 'zustand';

/*
 * Private chat (ADR-079): the signed-in user's conversations, read marks and the one open chat
 * window. Written by `colyseus/adapter.ts` (server events) and the chat UI (open / close / read);
 * components read it with primitive selectors (`useDmUnread`, `useDmUnreadTotal`).
 *
 * Storage: the server keeps no history, so this store is it. One `localStorage` key per user,
 * `drasil.dm.<userId>`, a JSON `DmBook` (friend id → messages, friend id → read mark), pruned to
 * 3 days / 200 messages per friend on load and on every write (shared `pruneDmLog`). Every access
 * is wrapped: without storage the history lives for this page only. Another tab's write arrives
 * as a `storage` event and is merged (union by id, later read mark).
 */

const keyOf = (meId: string) => `drasil.dm.${meId}`;

interface DmState {
  /** Owner of the loaded book; null while signed out. */
  meId: string | null;
  book: DmBook;
  /** The friend whose chat window is open (one at a time). */
  open: FriendUser | null;
  /** The latest rejected send (shown briefly in that friend's window); `seq` re-triggers. */
  notice: { peer: string; text: string; seq: number } | null;
}

const EMPTY_BOOK: DmBook = { convos: {}, readAt: {} };
const EMPTY: DmLogEntry[] = [];

export const useDm = create<DmState>()(() => ({
  meId: null,
  book: EMPTY_BOOK,
  open: null,
  notice: null,
}));

const get = useDm.getState;
const set = useDm.setState;

function load(meId: string): DmBook {
  try {
    const raw = globalThis.localStorage?.getItem(keyOf(meId));
    return parseDmBook(raw ? JSON.parse(raw) : null, Date.now());
  } catch {
    return { convos: {}, readAt: {} };
  }
}

function persist(book: DmBook) {
  const { meId } = get();
  if (meId === null) return;
  try {
    globalThis.localStorage?.setItem(keyOf(meId), JSON.stringify(book));
  } catch {
    // Storage full or unavailable: the history holds for this page only.
  }
}

/** Replaces the book (pruned) and writes it through. */
function commit(book: DmBook) {
  const pruned = pruneDmBook(book, Date.now());
  set({ book: pruned });
  persist(pruned);
}

/** Read mark = the newest message from the friend (their messages only). */
function readMarkOf(entries: readonly DmLogEntry[], current: number) {
  let mark = current;
  for (const e of entries) if (!e.mine && e.createdAt > mark) mark = e.createdAt;
  return mark;
}

/** Server events that arrived before the owner was known (presence joins first). */
let buffered: Array<() => void> = [];

let unlistenStorage: (() => void) | null = null;

function listenStorage(meId: string) {
  unlistenStorage?.();
  unlistenStorage = null;
  if (typeof window === 'undefined') return;
  const onStorage = (event: StorageEvent) => {
    if (event.key !== keyOf(meId) || get().meId !== meId) return;
    let other: DmBook;
    try {
      other = parseDmBook(event.newValue ? JSON.parse(event.newValue) : null, Date.now());
    } catch {
      return;
    }
    // Merged in memory only: writing back would bounce events between tabs.
    set({ book: mergeDmBooks(get().book, other, Date.now()) });
  };
  window.addEventListener('storage', onStorage);
  unlistenStorage = () => window.removeEventListener('storage', onStorage);
}

/** While the window is open and the page visible, what arrives from that friend is read. */
const isVisible = () => typeof document === 'undefined' || !document.hidden;

export const dm = {
  /** The signed-in user changed (null: signed out): loads their stored history. */
  begin(meId: string | null) {
    if (get().meId === meId) return;
    unlistenStorage?.();
    unlistenStorage = null;
    if (meId === null) {
      buffered = [];
      set({ meId: null, book: EMPTY_BOOK, open: null, notice: null });
      return;
    }
    const book = load(meId);
    set({ meId, book, open: null, notice: null });
    persist(book);
    listenStorage(meId);
    const pending = buffered;
    buffered = [];
    for (const run of pending) run();
  },

  /** Live messages, echoes of my own sends, or queued messages delivered on join. */
  receive(messages: readonly DirectMessage[]) {
    const { meId } = get();
    if (meId === null) {
      buffered.push(() => dm.receive(messages));
      return;
    }
    const byPeer = new Map<string, DmLogEntry[]>();
    for (const m of messages) {
      if (m.fromUserId !== meId && m.toUserId !== meId) continue;
      const peer = dmPeer(meId, m);
      byPeer.set(peer, [...(byPeer.get(peer) ?? []), toDmLogEntry(meId, m)]);
    }
    if (byPeer.size === 0) return;
    const { book, open } = get();
    const now = Date.now();
    const convos = { ...book.convos };
    const readAt = { ...book.readAt };
    for (const [peer, entries] of byPeer) {
      convos[peer] = addDmEntries(convos[peer] ?? EMPTY, entries, now);
      if (open?.id === peer && isVisible()) readAt[peer] = readMarkOf(entries, readAt[peer] ?? 0);
    }
    commit({ convos, readAt });
  },

  /** Queued messages of mine reached `toUserId`: their hint goes. */
  delivered({ toUserId, ids }: DirectMessageDelivered) {
    if (get().meId === null) {
      buffered.push(() => dm.delivered({ toUserId, ids }));
      return;
    }
    const { book } = get();
    const list = book.convos[toUserId];
    if (!list) return;
    const next = markDmDelivered(list, new Set(ids));
    if (next !== list) commit({ ...book, convos: { ...book.convos, [toUserId]: next } });
  },

  /** On every presence join: which of mine are still queued (all others were delivered). */
  pending({ ids }: DirectMessagePending) {
    if (get().meId === null) {
      buffered.push(() => dm.pending({ ids }));
      return;
    }
    const { book } = get();
    const still = new Set(ids);
    let changed = false;
    const convos: DmBook['convos'] = {};
    for (const [peer, list] of Object.entries(book.convos)) {
      convos[peer] = settleDmQueued(list, still);
      if (convos[peer] !== list) changed = true;
    }
    if (changed) commit({ ...book, convos });
  },

  /** The room rejected one of this tab's sends. */
  error(error: DirectMessageError) {
    const seq = (get().notice?.seq ?? 0) + 1;
    const text = DM_ERROR_TEXT[error.code] ?? error.message;
    set({ notice: { peer: error.to, text, seq } });
  },

  /** A local notice in `peer`'s window (e.g. not connected). */
  notify(peer: string, text: string) {
    set({ notice: { peer, text, seq: (get().notice?.seq ?? 0) + 1 } });
  },

  clearNotice(seq: number) {
    if (get().notice?.seq === seq) set({ notice: null });
  },

  /** Opens `friend`'s chat window (replacing any other) and marks their messages read. */
  open(friend: FriendUser) {
    set({ open: friend });
    dm.markRead(friend.id);
  },

  close() {
    set({ open: null });
  },

  markRead(peer: string) {
    const { book } = get();
    const current = book.readAt[peer] ?? 0;
    const mark = readMarkOf(book.convos[peer] ?? EMPTY, current);
    if (mark !== current) commit({ ...book, readAt: { ...book.readAt, [peer]: mark } });
  },
};

/** Unread messages from `peer` (0 when none or no history). */
export const useDmUnread = (peer: string) =>
  useDm((s) => dmUnreadCount(s.book.convos[peer] ?? EMPTY, s.book.readAt[peer] ?? 0));

/** Unread messages over the given friends (`peers`: ids joined by ","; former friends ignored). */
export const useDmUnreadTotal = (peers: string) =>
  useDm((s) => {
    if (!peers) return 0;
    let total = 0;
    for (const peer of peers.split(',')) {
      total += dmUnreadCount(s.book.convos[peer] ?? EMPTY, s.book.readAt[peer] ?? 0);
    }
    return total;
  });

/** The conversation with `peer`, oldest → newest (stable reference until it changes). */
export const useDmConversation = (peer: string) => useDm((s) => s.book.convos[peer] ?? EMPTY);
