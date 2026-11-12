/*
 * The only module that talks to Colyseus (@colyseus/sdk, the 0.18 successor of colyseus.js).
 * Components call the exported functions and read the stores; they never import Colyseus.
 */
import { Client, type Room } from '@colyseus/sdk';
import {
  ACCOUNT_BANNED,
  BANNED_CLOSE_CODE,
  CHAT_MESSAGE,
  FRIENDS_EVENT,
  GAME_ACTION,
  GAME_DECK_PICK,
  GAME_INACTIVITY,
  GAME_INFO,
  GAME_LOG,
  GAME_MULLIGAN,
  GAME_PILE_PEEK,
  GAME_REMATCH,
  GAME_RPS,
  GAME_SNAPSHOT,
  GAME_SPECTATE,
  GAME_SPECTATOR_CHAT,
  GLOBAL_CHAT_DELETE,
  GLOBAL_CHAT_DELETED,
  GLOBAL_CHAT_ERROR,
  GLOBAL_CHAT_HISTORY,
  GLOBAL_CHAT_MESSAGE,
  GLOBAL_CHAT_POST,
  GLOBAL_CHAT_ROOM,
  PRESENCE_MESSAGE,
  PRESENCE_ROOM,
  QUICK_PLAY_MATCHED,
  QUICK_PLAY_QUEUED,
  QUICK_PLAY_REPLACED_CODE,
  QUICK_PLAY_ROOM,
  type ChatMessage,
  type ClientAction,
  type DeckPickRequest,
  type FriendsEvent,
  type DeckPickStatus,
  type GameRoomInfo,
  type GameSnapshot,
  type GlobalChatDelete,
  type GlobalChatDeleted,
  type GlobalChatError,
  type GlobalChatMessage,
  type GlobalChatPage,
  type GlobalChatPost,
  type InactivityStatus,
  type MulliganRequest,
  type PilePeekRequest,
  type PilePeekStatus,
  type PresenceMessage,
  type PresenceUser,
  type GameJoinOptions,
  type QuickPlayFormat,
  type QuickPlayJoinOptions,
  type QuickPlayMatched,
  type RoomLogItem,
  type QuickPlayQueued,
  type RematchStatus,
  type RematchVote,
  type RpsChoice,
  type RpsPick,
  type RpsStatus,
  type ServerAction,
  type SpectateListing,
  type SpectatorChatMessage,
  type SpectatorUpdate,
} from '@drasil/shared';
import { usePresenceStore } from '../state/presenceStore';
// Custom rooms (ADR-078): lobby stage, room list, invites over presence.
import {
  GAME_LOBBY,
  GAME_LOBBY_CLOSED_CODE,
  GAME_LOBBY_KICKED_CODE,
  LOBBY_INVITE,
  LOBBY_INVITES,
  LOBBY_INVITE_DECLINE,
  ROOM_LIST,
  ROOM_LIST_ROOM,
  type LobbyInviteDecline,
  type LobbyInviteRequest,
  type LobbyInviteResult,
  type LobbyInvitesMessage,
  type LobbyRequest,
  type LobbyStatus,
  type RoomListMessage,
  type RoomListing,
} from '@drasil/shared';
import { useLobbyInviteStore } from '../state/lobbyInviteStore';
// Private chat (ADR-079) rides on the presence connection.
import {
  DM_DELIVERED,
  DM_ERROR,
  DM_MESSAGES,
  DM_PENDING,
  DM_SEND,
  type DirectMessageBatch,
  type DirectMessageDelivered,
  type DirectMessageError,
  type DirectMessagePending,
  type DirectMessageSend,
} from '@drasil/shared';
import { dm } from '../state/dmStore';

/**
 * Empty `VITE_WS_URL` (LAN dev, `.env.lan`): the page's own origin — the Vite dev server proxies
 * matchmaking and room sockets to the backend, so the phone needs only one origin.
 */
const wsUrl =
  import.meta.env.VITE_WS_URL ||
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
const client = new Client(wsUrl);

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 15_000;
const RETRY_LIMIT = 10;

/** The open presence connection: a real room, or the e2e mock's handle. */
let presenceRoom: {
  leave(): void;
  isOpen(): boolean;
  /** Client → room message (private chat sends, ADR-079). */
  send(type: string, payload: unknown): void;
} | null = null;
/** True from connectPresence() until disconnectPresence(); false means "stay offline". */
let wanted = false;
/** True while a join is in flight, so concurrent connectPresence() calls do nothing. */
let joining = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

const store = () => usePresenceStore.getState();

/** Friends events (ADR-076) pushed to this user's presence connection; see `onFriendsEvent`. */
const friendsListeners = new Set<(event: FriendsEvent) => void>();

function emitFriendsEvent(event: FriendsEvent) {
  for (const listener of friendsListeners) listener(event);
}

/**
 * Subscribes to the presence room's friends events (someone sent me a request, accepted mine,
 * ended a friendship; my own change in another tab). Returns the unsubscribe function.
 */
export function onFriendsEvent(listener: (event: FriendsEvent) => void): () => void {
  friendsListeners.add(listener);
  return () => friendsListeners.delete(listener);
}

/** Live ban (ADR-083) listeners; see `onAccountBanned`. */
const bannedListeners = new Set<() => void>();

function emitAccountBanned() {
  for (const listener of bannedListeners) listener();
}

/**
 * Subscribes to the live ban (ADR-083): the presence room said `ACCOUNT_BANNED`, or a room closed
 * this connection with `BANNED_CLOSE_CODE`. The session layer then refetches `/api/me`, which
 * answers banned and shows the banned login screen. Returns the unsubscribe function.
 */
export function onAccountBanned(listener: () => void): () => void {
  bannedListeners.add(listener);
  return () => bannedListeners.delete(listener);
}

/** Handlers of the presence connection (also the e2e mock's interface). */
export interface PresenceHandlers {
  onPresence(users: PresenceUser[]): void;
  onFriendsEvent(event: FriendsEvent): void;
  /** Private chat (ADR-079): messages for me, echoes of my sends, queued ones on join. */
  onDirectMessages(batch: DirectMessageBatch): void;
  onDirectMessagesDelivered(delivered: DirectMessageDelivered): void;
  onDirectMessagesPending(pending: DirectMessagePending): void;
  onDirectMessageError(error: DirectMessageError): void;
  /** Custom-room invites (ADR-078): my pending ones; the answer to my latest invite. */
  onLobbyInvites?(message: LobbyInvitesMessage): void;
  onLobbyInviteResult?(result: LobbyInviteResult): void;
  /** Live ban (ADR-083): this user was banned; the connection closes right after. */
  onBanned?(): void;
  onClosed(): void;
}

const presenceHandlers = (isCurrent: () => boolean): PresenceHandlers => ({
  onPresence: (users) => store().setUsers(users),
  onFriendsEvent: emitFriendsEvent,
  onDirectMessages: (batch) => dm.receive(batch.messages),
  onDirectMessagesDelivered: (delivered) => dm.delivered(delivered),
  onDirectMessagesPending: (pending) => dm.pending(pending),
  onDirectMessageError: (error) => dm.error(error),
  onLobbyInvites: (message) => useLobbyInviteStore.getState().setInvites(message.invites),
  onLobbyInviteResult: (result) => useLobbyInviteStore.getState().setResult(result),
  onBanned: () => {
    if (!isCurrent()) return;
    // Banned: stay offline (a rejoin would be refused anyway), then let the session refetch.
    wanted = false;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    presenceRoom = null;
    store().setUsers([]);
    store().setStatus('offline');
    emitAccountBanned();
  },
  onClosed: () => {
    if (!isCurrent()) return;
    presenceRoom = null;
    scheduleRetry();
  },
});

async function fetchToken(): Promise<string | null> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/token`, {
    credentials: 'include',
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`/api/auth/token failed with ${res.status}`);
  return ((await res.json()) as { token: string }).token;
}

function scheduleRetry() {
  if (!wanted) return;
  if (retries >= RETRY_LIMIT) {
    wanted = false;
    store().setStatus('offline');
    return;
  }
  const delay = Math.min(RETRY_BASE_MS * 2 ** retries, RETRY_MAX_MS);
  retries += 1;
  store().setStatus('reconnecting');
  retryTimer = setTimeout(() => void join(), delay);
}

async function join() {
  retryTimer = undefined;
  if (!wanted || joining || presenceRoom) return;
  joining = true;
  try {
    const fake = mock()?.joinPresence;
    if (fake) {
      let handle: { leave(): void; send?(type: string, payload: unknown): void } | null = null;
      const conn = {
        leave: () => handle?.leave(),
        isOpen: () => presenceRoom === conn,
        send: (type: string, payload: unknown) => handle?.send?.(type, payload),
      };
      handle = await fake(presenceHandlers(() => presenceRoom === conn));
      presenceRoom = conn;
      retries = 0;
      store().setStatus('online');
      return;
    }
    const token = await fetchToken();
    if (!token) {
      // Not logged in (or banned): stay offline quietly, no retries.
      wanted = false;
      store().setUsers([]);
      store().setStatus('offline');
      return;
    }
    const room = await client.joinOrCreate(PRESENCE_ROOM, { token });
    if (!wanted) {
      // disconnectPresence() ran while we were joining.
      void room.leave();
      return;
    }
    // Reconnects go through join() with a fresh token, not the SDK's own reconnection.
    room.reconnection.enabled = false;
    const conn = {
      leave: () => void room.leave(),
      isOpen: () => room.connection.isOpen,
      send: (type: string, payload: unknown) => room.send(type, payload),
    };
    const handlers = presenceHandlers(() => presenceRoom === conn);
    room.onMessage(PRESENCE_MESSAGE, (message: PresenceMessage) =>
      handlers.onPresence(message.users),
    );
    room.onMessage(FRIENDS_EVENT, (event: FriendsEvent) => handlers.onFriendsEvent(event));
    room.onMessage(DM_MESSAGES, (batch: DirectMessageBatch) => handlers.onDirectMessages(batch));
    room.onMessage(DM_DELIVERED, (delivered: DirectMessageDelivered) =>
      handlers.onDirectMessagesDelivered(delivered),
    );
    room.onMessage(DM_PENDING, (pending: DirectMessagePending) =>
      handlers.onDirectMessagesPending(pending),
    );
    room.onMessage(DM_ERROR, (error: DirectMessageError) => handlers.onDirectMessageError(error));
    room.onMessage(LOBBY_INVITES, (message: LobbyInvitesMessage) =>
      handlers.onLobbyInvites?.(message),
    );
    room.onMessage(LOBBY_INVITE, (result: LobbyInviteResult) =>
      handlers.onLobbyInviteResult?.(result),
    );
    room.onMessage(ACCOUNT_BANNED, () => handlers.onBanned?.());
    room.onLeave((code) =>
      code === BANNED_CLOSE_CODE ? handlers.onBanned?.() : handlers.onClosed(),
    );
    presenceRoom = conn;
    retries = 0;
    store().setStatus('online');
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === 401 || code === 403) {
      // The server rejected the session itself; retrying cannot help.
      wanted = false;
      store().setStatus('offline');
      return;
    }
    scheduleRetry();
  } finally {
    joining = false;
  }
}

/** Joins the global presence room. Idempotent: does nothing while connecting or connected. */
export function connectPresence() {
  if (wanted) return;
  wanted = true;
  retries = 0;
  store().setStatus('connecting');
  void join();
}

/** Leaves the presence room on purpose (logout, shell unmount); no reconnect follows. */
export function disconnectPresence() {
  wanted = false;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  const room = presenceRoom;
  presenceRoom = null;
  if (room?.isOpen()) room.leave();
  useLobbyInviteStore.getState().setInvites([]);
  store().setUsers([]);
  store().setStatus('offline');
}

/**
 * Sends a private chat message to friend `to` (ADR-079) over the presence connection. False while
 * not connected (nothing was sent). The server echoes it back to all my tabs, or rejects it with a
 * `DM_ERROR` (shown in that friend's window).
 */
export function sendDirectMessage(to: string, body: string): boolean {
  const room = presenceRoom;
  if (!room?.isOpen()) return false;
  const message: DirectMessageSend = { to, body };
  try {
    room.send(DM_SEND, message);
    return true;
  } catch {
    return false;
  }
}

/**
 * Invites friend `userId` into custom room `gameId` (ADR-078) over the presence connection; the
 * answer arrives as `LobbyInviteResult` (`useLobbyInviteStore.result`). False while not connected.
 */
export function sendLobbyInvite(gameId: string, userId: string): boolean {
  const room = presenceRoom;
  if (!room?.isOpen()) return false;
  const message: LobbyInviteRequest = { gameId, userId };
  try {
    room.send(LOBBY_INVITE, message);
    return true;
  } catch {
    return false;
  }
}

/** Declines one of my custom-room invites (ADR-078); the room pushes the shorter list. */
export function declineLobbyInvite(inviteId: string): void {
  const room = presenceRoom;
  if (!room?.isOpen()) return;
  const message: LobbyInviteDecline = { inviteId };
  try {
    room.send(LOBBY_INVITE_DECLINE, message);
  } catch {
    // Offline: the invite simply stays until it expires.
  }
}

// ---------------------------------------------------------------------------------------------
// Quick Play queue and online game rooms (ADR-060). Callback based: the callers (Quick Play
// store, game relay hook) own their stores; this module only speaks Colyseus.

/** A join the server refused (`code`: HTTP-like status or Colyseus matchmake code). */
export class RoomJoinError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

/** Unknown or expired room id (Colyseus `MATCHMAKE_INVALID_ROOM_ID` / `MATCHMAKE_EXPIRED`). */
export const isRoomGone = (error: unknown) =>
  error instanceof RoomJoinError && (error.code === 522 || error.code === 524);

function joinError(error: unknown): RoomJoinError {
  if (error instanceof RoomJoinError) return error;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return new RoomJoinError(
    typeof code === 'number' ? code : 0,
    typeof message === 'string' ? message : 'join failed',
  );
}

async function sessionToken(): Promise<string> {
  const token = await fetchToken().catch(() => null);
  if (!token) throw new RoomJoinError(401, 'unauthenticated');
  return token;
}

export interface QuickPlayHandlers {
  /** Queue size (this user included), on every change. */
  onQueued(count: number): void;
  /** Paired: the game room to open. The queue connection is closed right after. */
  onMatched(gameId: string): void;
  /** The queue connection ended without a match: another tab took over, or it was lost. */
  onEnded(reason: 'replaced' | 'lost'): void;
}

export interface QuickPlaySearch {
  /** Leaves the queue (no-op once matched or ended). */
  cancel(): void;
}

export interface OnlineGameHandlers {
  onInfo(info: GameRoomInfo): void;
  /** The state plus the room's log / chat history (join, reconnect, request). */
  onSnapshot(snapshot: GameSnapshot): void;
  onAction(action: ServerAction): void;
  /** Spectators (ADR-081): one committed action, redacted (instead of `onAction`). */
  onSpectate?(update: SpectatorUpdate): void;
  /** Spectators (ADR-081): a message of the spectators' chat. */
  onSpectatorChat?(message: SpectatorChatMessage): void;
  /** Rock-paper-scissors status (ADR-061), on join / reconnect and on every change. */
  onRps(status: RpsStatus): void;
  onChat(message: ChatMessage): void;
  /** A room-made log line (e.g. a seat's "mulligan: no"); optional for older mocks. */
  onLog?(item: RoomLogItem): void;
  /** Rematch votes (ADR-063), on join / reconnect and on every change; optional for older mocks. */
  onRematch?(status: RematchStatus): void;
  /** Starter games: the deck-pick stage (ADR-066), on join / reconnect and on every change. */
  onDeckPick?(status: DeckPickStatus): void;
  /** The inactivity timer status (ADR-067), on join / reconnect / snapshot and on every change. */
  onInactivity?(status: InactivityStatus): void;
  /** "Look at top card" flags per seat (ADR-085), on join / reconnect / snapshot and on change. */
  onPilePeek?(status: PilePeekStatus): void;
  /** Custom rooms (ADR-078): the lobby stage, on join / reconnect and on every change. */
  onLobby?(status: LobbyStatus): void;
  /** Custom rooms: the leader removed me, or left (the lobby was dissolved). */
  onLobbyClosed?(reason: 'kicked' | 'dissolved'): void;
  /** `reconnecting` while the SDK retries a dropped socket; `closed` once the room is gone. */
  onConnection(status: 'online' | 'reconnecting' | 'closed'): void;
}

export interface OnlineGame {
  sendAction(action: ClientAction): void;
  decideMulligan(wanted: boolean): void;
  /** The seat's rock-paper-scissors move for `round` (the room keeps the first one). */
  pickRps(round: number, choice: RpsChoice): void;
  /** The seat's rematch vote (ADR-063): true to vote, false to take it back. */
  voteRematch(vote: boolean): void;
  /** The seat's deck-pick message (ADR-066): choose a deck, lock it, toggle the reroll vote. */
  sendDeckPick(request: DeckPickRequest): void;
  /** The opponent of the inactive seat starts its countdown (ADR-067); the room checks it. */
  startInactivityTimer(): void;
  /** Opens / closes the seat's own "Look at top card" (ADR-085); the room checks it. */
  sendPilePeek?(request: PilePeekRequest): void;
  sendChat(text: string): void;
  /** Spectators (ADR-081): a message to the spectators' chat. */
  sendSpectatorChat?(text: string): void;
  requestSnapshot(): void;
  /** Custom rooms (ADR-078): a lobby-stage request; the room checks who may do what. */
  sendLobby?(request: LobbyRequest): void;
  leave(): void;
}

/**
 * Dev / e2e seam: Playwright installs `globalThis.__drasilColyseusMock` before the app loads to
 * play the server's part (the e2e harness runs without a backend). Never read in production.
 */
interface ColyseusMock {
  joinQuickPlay?(
    options: Omit<QuickPlayJoinOptions, 'token'>,
    handlers: QuickPlayHandlers,
  ): Promise<QuickPlaySearch>;
  joinGame?(gameId: string, handlers: OnlineGameHandlers, password?: string): Promise<OnlineGame>;
  joinGlobalChat?(handlers: GlobalChatHandlers): Promise<GlobalChatConnection>;
  /** Custom rooms' live room list (ADR-078). */
  joinRoomList?(handlers: RoomListHandlers): Promise<{ leave(): void }>;
  /**
   * Presence (ADR-019 / ADR-076): online list and friends events, no token; `send` receives the
   * client's room messages (private chat, ADR-079).
   */
  joinPresence?(
    handlers: PresenceHandlers,
  ): Promise<{ leave(): void; send?(type: string, payload: unknown): void }>;
}

const mock = (): ColyseusMock | undefined =>
  import.meta.env.DEV
    ? (globalThis as { __drasilColyseusMock?: ColyseusMock }).__drasilColyseusMock
    : undefined;

/**
 * Enters the `format` queue with the deck behind `deckKey` (`mine:<id>` / `starter:<id>`); the
 * server loads and checks the deck itself. Starter searches pass null: no deck (ADR-066). Resolves once the server accepted the join (the
 * acknowledgement the lobby waits for before it shows "searching"); rejects with a
 * `RoomJoinError` otherwise (422 deck not eligible, 404 unknown deck, 503 card data not loaded,
 * 401 / 403 session).
 */
export async function joinQuickPlay(
  format: QuickPlayFormat,
  deckKey: string | null,
  handlers: QuickPlayHandlers,
): Promise<QuickPlaySearch> {
  const fake = mock()?.joinQuickPlay;
  if (fake)
    return fake(deckKey === null ? { format } : { format, deckKey }, handlers).catch(
      (error: unknown) => {
        throw joinError(error);
      },
    );
  const token = await sessionToken();
  let room: Room;
  try {
    const options: QuickPlayJoinOptions =
      deckKey === null ? { token, format } : { token, format, deckKey };
    room = await client.joinOrCreate(QUICK_PLAY_ROOM, options);
  } catch (error) {
    throw joinError(error);
  }
  room.reconnection.enabled = false;
  let done = false;
  const leave = () => {
    if (room.connection.isOpen) room.leave().catch(() => undefined);
  };
  room.onMessage(QUICK_PLAY_QUEUED, (message: QuickPlayQueued) => {
    if (!done) handlers.onQueued(message.count);
  });
  room.onMessage(QUICK_PLAY_MATCHED, (message: QuickPlayMatched) => {
    if (done) return;
    done = true;
    handlers.onMatched(message.gameId);
    leave();
  });
  room.onLeave((code) => {
    if (done) return;
    done = true;
    handlers.onEnded(code === QUICK_PLAY_REPLACED_CODE ? 'replaced' : 'lost');
  });
  return {
    cancel() {
      if (done) return;
      done = true;
      leave();
    },
  };
}

/**
 * Joins game room `gameId` (seat or spectator is the room's decision, by user id). The SDK's
 * automatic reconnection stays on; after a reconnect the room sends a fresh snapshot. Rejects
 * with a `RoomJoinError` (`isRoomGone` for an unknown / ended game).
 */
export async function joinGame(
  gameId: string,
  handlers: OnlineGameHandlers,
  /** A password room's password (human 2026-11-09); the room checks it. */
  password?: string,
): Promise<OnlineGame> {
  const fake = mock()?.joinGame;
  if (fake)
    return fake(gameId, handlers, password).catch((error: unknown) => {
      throw joinError(error);
    });
  const token = await sessionToken();
  let room: Room;
  try {
    const options: GameJoinOptions = password === undefined ? { token } : { token, password };
    room = await client.joinById(gameId, options);
  } catch (error) {
    throw joinError(error);
  }
  let left = false;
  room.onMessage(GAME_INFO, (info: GameRoomInfo) => handlers.onInfo(info));
  room.onMessage(GAME_SNAPSHOT, (snapshot: GameSnapshot) => handlers.onSnapshot(snapshot));
  room.onMessage(GAME_ACTION, (action: ServerAction) => handlers.onAction(action));
  room.onMessage(GAME_SPECTATE, (update: SpectatorUpdate) => handlers.onSpectate?.(update));
  room.onMessage(GAME_SPECTATOR_CHAT, (message: SpectatorChatMessage) =>
    handlers.onSpectatorChat?.(message),
  );
  room.onMessage(GAME_RPS, (status: RpsStatus) => handlers.onRps(status));
  room.onMessage(CHAT_MESSAGE, (message: ChatMessage) => handlers.onChat(message));
  room.onMessage(GAME_LOG, (item: RoomLogItem) => handlers.onLog?.(item));
  room.onMessage(GAME_REMATCH, (status: RematchStatus) => handlers.onRematch?.(status));
  room.onMessage(GAME_DECK_PICK, (status: DeckPickStatus) => handlers.onDeckPick?.(status));
  room.onMessage(GAME_INACTIVITY, (status: InactivityStatus) => handlers.onInactivity?.(status));
  room.onMessage(GAME_PILE_PEEK, (status: PilePeekStatus) => handlers.onPilePeek?.(status));
  room.onMessage(GAME_LOBBY, (status: LobbyStatus) => handlers.onLobby?.(status));
  room.onDrop(() => handlers.onConnection('reconnecting'));
  room.onReconnect(() => handlers.onConnection('online'));
  room.onLeave((code) => {
    if (left) return;
    // Live ban (ADR-083): the session layer takes over (banned login screen).
    if (code === BANNED_CLOSE_CODE) emitAccountBanned();
    if (code === GAME_LOBBY_KICKED_CODE) handlers.onLobbyClosed?.('kicked');
    else if (code === GAME_LOBBY_CLOSED_CODE) handlers.onLobbyClosed?.('dissolved');
    else handlers.onConnection('closed');
  });
  // The join snapshot may race the handlers above on a slow device: ask once more (idempotent).
  room.send(GAME_SNAPSHOT);
  return {
    sendAction: (action) => room.send(GAME_ACTION, action),
    decideMulligan: (wanted) => {
      const request: MulliganRequest = { wanted };
      room.send(GAME_MULLIGAN, request);
    },
    pickRps: (round, choice) => {
      const pick: RpsPick = { round, choice };
      room.send(GAME_RPS, pick);
    },
    voteRematch: (vote) => {
      const message: RematchVote = { vote };
      room.send(GAME_REMATCH, message);
    },
    sendDeckPick: (request) => room.send(GAME_DECK_PICK, request),
    startInactivityTimer: () => room.send(GAME_INACTIVITY),
    sendPilePeek: (request) => room.send(GAME_PILE_PEEK, request),
    sendChat: (text) => room.send(CHAT_MESSAGE, { text }),
    sendSpectatorChat: (text) => room.send(GAME_SPECTATOR_CHAT, { text }),
    requestSnapshot: () => room.send(GAME_SNAPSHOT),
    sendLobby: (request) => room.send(GAME_LOBBY, request),
    leave: () => {
      left = true;
      if (room.connection.isOpen) room.leave().catch(() => undefined);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Global chat on the home page (ADR-071). Callback based like the game room: the home chat hook
// owns the store. Joined only while the home page is mounted.

export interface GlobalChatHandlers {
  /** The newest top-level page, sent by the room right after the join. */
  onHistory(page: GlobalChatPage): void;
  /** A new top-level message or reply from anyone (own posts included). */
  onMessage(message: GlobalChatMessage): void;
  /** A message was deleted by its author (a top-level one with its replies). */
  onDeleted(deleted: GlobalChatDeleted): void;
  /** The room rejected this client's post or delete. */
  onError(error: GlobalChatError): void;
  /** The connection ended without `leave()` (server restart, network loss). */
  onClosed(): void;
}

export interface GlobalChatConnection {
  post(body: string, parentId?: string): void;
  /** Asks the room to delete one of the user's own messages. */
  remove(id: string): void;
  leave(): void;
}

/**
 * Joins the shared global chat room. No SDK reconnection (the room keeps no per-client state):
 * after `onClosed` the caller joins again and gets a fresh history. Rejects with a
 * `RoomJoinError` (401 / 403 session).
 */
export async function joinGlobalChat(handlers: GlobalChatHandlers): Promise<GlobalChatConnection> {
  const fake = mock()?.joinGlobalChat;
  if (fake)
    return fake(handlers).catch((error: unknown) => {
      throw joinError(error);
    });
  const token = await sessionToken();
  let room: Room;
  try {
    room = await client.joinOrCreate(GLOBAL_CHAT_ROOM, { token });
  } catch (error) {
    throw joinError(error);
  }
  room.reconnection.enabled = false;
  let left = false;
  room.onMessage(GLOBAL_CHAT_HISTORY, (page: GlobalChatPage) => handlers.onHistory(page));
  room.onMessage(GLOBAL_CHAT_MESSAGE, (message: GlobalChatMessage) => handlers.onMessage(message));
  room.onMessage(GLOBAL_CHAT_DELETED, (deleted: GlobalChatDeleted) => handlers.onDeleted(deleted));
  room.onMessage(GLOBAL_CHAT_ERROR, (error: GlobalChatError) => handlers.onError(error));
  room.onLeave((code) => {
    if (code === BANNED_CLOSE_CODE) emitAccountBanned();
    if (!left) handlers.onClosed();
  });
  return {
    post: (body, parentId) => {
      const message: GlobalChatPost = parentId === undefined ? { body } : { body, parentId };
      room.send(GLOBAL_CHAT_POST, message);
    },
    remove: (id) => {
      const message: GlobalChatDelete = { id };
      room.send(GLOBAL_CHAT_DELETE, message);
    },
    leave: () => {
      left = true;
      if (room.connection.isOpen) room.leave().catch(() => undefined);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Custom rooms' live room list (ADR-078) and the Spectate list (ADR-081): joined only while the
// Play view, the Spectate view or the friends panel needs it.

export interface RoomListHandlers {
  /** The rooms this user may join (listed public lobbies without a blocked participant). */
  onRooms(rooms: RoomListing[]): void;
  /** Running games this user may spectate (ADR-081), on the same pushes. */
  onGames?(games: SpectateListing[]): void;
  /** The connection ended without `leave()`. */
  onClosed(): void;
}

/** Joins the room list room. Rejects with a `RoomJoinError` (401 / 403 session, 503 blocks). */
export async function joinRoomList(handlers: RoomListHandlers): Promise<{ leave(): void }> {
  const fake = mock()?.joinRoomList;
  if (fake)
    return fake(handlers).catch((error: unknown) => {
      throw joinError(error);
    });
  const token = await sessionToken();
  let room: Room;
  try {
    room = await client.joinOrCreate(ROOM_LIST_ROOM, { token });
  } catch (error) {
    throw joinError(error);
  }
  room.reconnection.enabled = false;
  let left = false;
  room.onMessage(ROOM_LIST, (message: RoomListMessage) => {
    handlers.onRooms(message.rooms);
    handlers.onGames?.(message.games ?? []);
  });
  room.onLeave((code) => {
    if (code === BANNED_CLOSE_CODE) emitAccountBanned();
    if (!left) handlers.onClosed();
  });
  return {
    leave: () => {
      left = true;
      if (room.connection.isOpen) room.leave().catch(() => undefined);
    },
  };
}
