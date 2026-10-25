/*
 * The only module that talks to Colyseus (@colyseus/sdk, the 0.18 successor of colyseus.js).
 * Components call the exported functions and read the stores; they never import Colyseus.
 */
import { Client, type Room } from '@colyseus/sdk';
import { PRESENCE_MESSAGE, PRESENCE_ROOM, type PresenceMessage } from '@drasil/shared';
import { usePresenceStore } from '../state/presenceStore';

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

let presenceRoom: Room | null = null;
/** True from connectPresence() until disconnectPresence(); false means "stay offline". */
let wanted = false;
/** True while a join is in flight, so concurrent connectPresence() calls do nothing. */
let joining = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

const store = () => usePresenceStore.getState();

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
    room.onMessage(PRESENCE_MESSAGE, (message: PresenceMessage) => store().setUsers(message.users));
    room.onLeave(() => {
      if (presenceRoom !== room) return;
      presenceRoom = null;
      scheduleRetry();
    });
    presenceRoom = room;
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
  if (room?.connection.isOpen) void room.leave();
  store().setUsers([]);
  store().setStatus('offline');
}
