import {
  createInitialState,
  type DeckFormat,
  type GameRoomInfo,
  type LobbyInvite,
  type LobbyStatus,
  type RoomListing,
  type SpectateListing,
} from '@drasil/shared';
import type { Page } from '@playwright/test';

/*
 * Custom rooms (ADR-078) without a backend. Merged into `__drasilColyseusMock` (install after
 * `installColyseusMock` / `installPresenceMock`, which replace or extend it):
 * - `joinGame(lobby.gameId)`: the room sends the lobby status, an open rps status and the empty
 *   snapshot; lobby requests are recorded in `window.__drasilLobby.sent`; the spec pushes
 *   statuses / info / closes through `window.__drasilLobby.handlers`.
 * - `joinRoomList`: sends `rooms` (and the Spectate list `games`, ADR-081) after 10 ms;
 *   `window.__drasilRoomList.handlers` pushes more.
 * - REST `POST /api/lobbies` answers `createdId` (201) and records the bodies.
 */

export const lobbyParticipant = (
  userId: string,
  displayName: string,
  role: 'player' | 'spectator',
  deck: {
    name: string;
    eligible: boolean;
    hasCustomCards?: boolean;
    complete?: boolean;
  } | null = null,
  deckKey: string | null = null,
) => ({
  userId,
  displayName,
  avatarId: 'coronamon',
  discordAvatarUrl: null,
  role,
  // ADR-080: the formats as the server sends them (here: Standard + Unlimited when eligible)
  deck: deck && {
    hasCustomCards: false,
    complete: true,
    ...deck,
    allowedFormats: (deck.hasCustomCards
      ? []
      : deck.eligible
        ? ['standard', 'unlimited']
        : ['unlimited']) as DeckFormat[],
  },
  deckKey,
});

export function lobbyStatus(gameId: string, patch: Partial<LobbyStatus> = {}): LobbyStatus {
  return {
    gameId,
    title: "Tamer's room",
    leaderId: 'u1',
    format: 'standard',
    visibility: 'public',
    spectatorsAllowed: true,
    hasPassword: false,
    participants: [lobbyParticipant('u1', 'Tamer', 'player')],
    started: false,
    ...patch,
  };
}

export const invite = (gameId: string, patch: Partial<LobbyInvite> = {}): LobbyInvite => ({
  id: `inv-${gameId}`,
  gameId,
  title: "Amy's room",
  format: 'starter',
  fromUserId: 'u-amy',
  fromName: 'Amy',
  fromAvatarId: 'coronamon',
  fromDiscordAvatarUrl: null,
  expiresAt: Date.now() + 600_000,
  ...patch,
});

export async function installLobbyMock(
  page: Page,
  options: {
    lobbies?: LobbyStatus[];
    rooms?: RoomListing[];
    /** Running games for the Spectate list (ADR-081). */
    games?: SpectateListing[];
    createdId?: string;
    /** Password rooms: a join with another password is refused (403 `password`). */
    passwords?: Record<string, string>;
  },
) {
  const created: unknown[] = [];
  await page.route('**/api/lobbies', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    created.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ gameId: options.createdId ?? 'g-new' }),
    });
  });
  const snapshot = { seq: 0, state: createInitialState(), log: [], chat: [] };
  await page.addInitScript(
    ({ lobbies, rooms, games, snapshot, passwords }) => {
      type Handlers = Record<string, (...args: unknown[]) => void>;
      const w = globalThis as unknown as Record<string, unknown>;
      const previous = (w.__drasilColyseusMock as Record<string, unknown> | undefined) ?? {};
      const lobbyState = {
        handlers: null as Handlers | null,
        sent: [] as unknown[],
        joins: 0,
        passwords: [] as (string | null)[],
      };
      const listState = { handlers: null as Handlers | null };
      w.__drasilLobby = lobbyState;
      w.__drasilRoomList = listState;
      const rps = { round: 1, locked: [false, false], own: null, last: null, startingPlayer: null };
      w.__drasilColyseusMock = {
        ...previous,
        joinGame(gameId: string, handlers: Handlers, password?: string) {
          const lobby = (lobbies as { gameId: string }[]).find((l) => l.gameId === gameId);
          lobbyState.passwords.push(password ?? null);
          const needed = (passwords as Record<string, string>)[gameId];
          if (needed !== undefined && password !== needed)
            return Promise.reject({ code: 403, message: 'password' });
          if (!lobby) {
            const fallback = previous.joinGame as
              ((id: string, h: Handlers) => Promise<unknown>) | undefined;
            return fallback
              ? fallback(gameId, handlers)
              : Promise.reject({ code: 522, message: 'room not found' });
          }
          lobbyState.handlers = handlers;
          lobbyState.joins += 1;
          setTimeout(() => {
            handlers.onLobby!(lobby);
            handlers.onRps!(rps);
            handlers.onSnapshot!(snapshot);
          }, 20);
          const noop = () => undefined;
          return Promise.resolve({
            sendAction: noop,
            decideMulligan: noop,
            pickRps: noop,
            voteRematch: noop,
            sendDeckPick: noop,
            startInactivityTimer: noop,
            sendChat: noop,
            requestSnapshot: () => handlers.onSnapshot!(snapshot),
            sendLobby: (request: unknown) => lobbyState.sent.push(request),
            leave: () => lobbyState.sent.push({ leave: true }),
          });
        },
        joinRoomList(handlers: Handlers) {
          listState.handlers = handlers;
          setTimeout(() => {
            handlers.onRooms!(rooms);
            handlers.onGames?.(games);
          }, 10);
          return Promise.resolve({ leave() {} });
        },
      };
    },
    {
      lobbies: options.lobbies ?? [],
      rooms: options.rooms ?? [],
      games: options.games ?? [],
      snapshot,
      passwords: options.passwords ?? {},
    },
  );
  return { created };
}

type LobbyWindow = {
  __drasilLobby: { handlers: Record<string, (p: unknown) => void>; sent: unknown[]; joins: number };
  __drasilRoomList: { handlers: Record<string, (p: unknown) => void> };
};

/** Pushes a lobby status as the room would. */
export const pushLobby = (page: Page, status: LobbyStatus) =>
  page.evaluate((s) => {
    (globalThis as unknown as LobbyWindow).__drasilLobby.handlers.onLobby!(s);
  }, status);

/** Pushes the game room info (after the start: the seats). */
export const pushInfo = (
  page: Page,
  info: Omit<GameRoomInfo, 'spectatorList'> & Partial<Pick<GameRoomInfo, 'spectatorList'>>,
) =>
  page.evaluate((i) => {
    (globalThis as unknown as LobbyWindow).__drasilLobby.handlers.onInfo!(i);
  }, info);

/** The room closes my connection: kicked or dissolved. */
export const closeLobby = (page: Page, reason: 'kicked' | 'dissolved') =>
  page.evaluate((r) => {
    (globalThis as unknown as LobbyWindow).__drasilLobby.handlers.onLobbyClosed!(r);
  }, reason);

/** The password of every game join so far (null: none). */
export const lobbyJoinPasswords = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { __drasilLobby: { passwords: (string | null)[] } }).__drasilLobby
        .passwords,
  );

/** Lobby requests sent so far (and `{ leave: true }` on leave). */
export const lobbySent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as LobbyWindow).__drasilLobby.sent);

/** Pushes a new room list. */
export const pushRooms = (page: Page, rooms: RoomListing[]) =>
  page.evaluate((r) => {
    (globalThis as unknown as LobbyWindow).__drasilRoomList.handlers.onRooms!(r);
  }, rooms);

/** Pushes a new Spectate list (ADR-081). */
export const pushGames = (page: Page, games: SpectateListing[]) =>
  page.evaluate((g) => {
    (globalThis as unknown as LobbyWindow).__drasilRoomList.handlers.onGames!(g);
  }, games);
