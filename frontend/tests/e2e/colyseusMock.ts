import {
  applyAction,
  createInitialState,
  gameStartActions,
  indexCards,
  resolveCard,
  type DeckPickStatus,
  type GameRoomInfo,
  type GameState,
  type RelayRandom,
  type RpsStatus,
  type Snapshot,
} from '@drasil/shared';
import type { Page } from '@playwright/test';
import { CARDS } from './gameFixtures';

/*
 * The e2e harness runs without a backend, so the server's part is played by
 * `globalThis.__drasilColyseusMock` (read by `colyseus/adapter.ts` in DEV builds only):
 * - Quick Play: a join is acknowledged after 50 ms with `queued { count: 1 }`; the test fires
 *   `matched` through `window.__drasilQueue.handlers`.
 * - Game rooms: only `scenario.gameId` exists (others fail with Colyseus' 522 "invalid room id");
 *   the room sends `info` + `rps` + `snapshot` after joining; sent actions / mulligans / RPS
 *   picks / deck picks are recorded in `window.__drasilGameSent`, and `window.__drasilGameRoom.handlers` can
 *   push server messages.
 */

/** The room info of a scenario; `spectatorList` (ADR-081) may be left out (empty list). */
export type ScenarioInfo = Omit<GameRoomInfo, 'spectatorList'> &
  Partial<Pick<GameRoomInfo, 'spectatorList'>>;

export interface GameScenario {
  gameId: string;
  info: ScenarioInfo;
  /** Rock-paper-scissors status (ADR-061); `RPS_DECIDED` skips the stage (reload after it). */
  rps: RpsStatus;
  snapshot: Snapshot;
  /** Starter games (ADR-066): the deck-pick status sent before the rps status. */
  deckPick?: DeckPickStatus;
}

/**
 * Seat 0 won round 1 (scissors vs paper; `startedGame` lets seat 0 start): the stage is history,
 * the board shows at once.
 */
export const RPS_DECIDED: RpsStatus = {
  round: 1,
  locked: [true, true],
  own: null,
  last: { round: 1, picks: ['scissors', 'paper'], winner: 0 },
  startingPlayer: 0,
};

/** Nobody picked yet. */
export const RPS_OPEN: RpsStatus = {
  round: 1,
  locked: [false, false],
  own: null,
  last: null,
  startingPlayer: null,
};

/** Deterministic stand-in for the room's CSPRNG. */
function fakeRandom(): RelayRandom {
  let n = 0;
  return { id: () => `m-${++n}`, order: (len) => Array.from({ length: len }, (_, i) => i) };
}

/**
 * A fresh game as the room has it after rock-paper-scissors: both seats set up, hands dealt, boot
 * stage MULLIGAN; `startingPlayer` = the winner (default seat 0).
 */
export function startedGame(
  main0: string[],
  egg0: string[],
  main1: string[],
  egg1: string[],
  startingPlayer: 0 | 1 = 0,
): GameState {
  const index = indexCards(CARDS);
  const ctx = { catalog: (id: string) => resolveCard(index, id) };
  return gameStartActions(
    [
      { main: main0, egg: egg0 },
      { main: main1, egg: egg1 },
    ],
    startingPlayer,
    fakeRandom(),
  ).reduce((s, a) => applyAction(s, a, ctx).state, createInitialState());
}

export function seatInfo(
  userId: string,
  displayName: string,
  avatarId: string,
  deckName: string,
  sleeves: { main: string; egg: string } = { main: 'default', egg: 'default' },
  discordAvatarUrl: string | null = null,
) {
  return {
    userId,
    displayName,
    avatarId,
    discordAvatarUrl,
    deckName,
    mainSleeveId: sleeves.main,
    eggSleeveId: sleeves.egg,
    mulliganDecided: false,
    connected: true,
  };
}

export async function installColyseusMock(page: Page, scenario: GameScenario | null = null) {
  await page.addInitScript((scenario: GameScenario | null) => {
    type Handlers = Record<string, (...args: unknown[]) => void>;
    const w = globalThis as unknown as Record<string, unknown>;
    w.__drasilGameSent = [];
    w.__drasilColyseusMock = {
      joinQuickPlay(options: unknown, handlers: Handlers) {
        const queue = { options, handlers, cancelled: false };
        w.__drasilQueue = queue;
        return new Promise((resolve) =>
          setTimeout(() => {
            handlers.onQueued!(1);
            resolve({ cancel: () => (queue.cancelled = true) });
          }, 50),
        );
      },
      joinGame(gameId: string, handlers: Handlers) {
        if (!scenario || scenario.gameId !== gameId)
          return Promise.reject({ code: 522, message: 'room not found' });
        const sent = w.__drasilGameSent as unknown[];
        w.__drasilGameRoom = { handlers };
        setTimeout(() => {
          handlers.onInfo!(scenario.info);
          if (scenario.deckPick) handlers.onDeckPick!(scenario.deckPick);
          handlers.onRps!(scenario.rps);
          handlers.onSnapshot!(scenario.snapshot);
        }, 20);
        return Promise.resolve({
          sendAction: (action: unknown) => sent.push({ action }),
          decideMulligan: (wanted: boolean) => sent.push({ mulligan: wanted }),
          pickRps: (round: number, choice: string) => sent.push({ rps: { round, choice } }),
          voteRematch: (vote: boolean) => sent.push({ rematch: vote }),
          sendDeckPick: (request: unknown) => sent.push({ deckPick: request }),
          startInactivityTimer: () => sent.push({ inactivity: 'start' }),
          sendPilePeek: (request: unknown) => sent.push({ pilePeek: request }),
          sendChat: (text: string) => sent.push({ chat: text }),
          sendSpectatorChat: (text: string) => sent.push({ spectatorChat: text }),
          requestSnapshot: () => handlers.onSnapshot!(scenario.snapshot),
          leave: () => sent.push({ leave: true }),
        });
      },
    };
  }, scenario);
}

/** Author of mocked global chat posts (the fixtures' signed-in user). */
export const CHAT_ME = {
  id: 'u1',
  displayName: 'Tamer',
  avatarId: 'pteromon',
  discordAvatarUrl: null,
};

/**
 * Global chat room mock (ADR-071), merged into `__drasilColyseusMock` (works with or without
 * `installColyseusMock`): the room sends `history` 20 ms after the join; each post is recorded in
 * `window.__drasilChatSent` and echoed as a broadcast from `CHAT_ME` (ids `sent-1`, …);
 * `window.__drasilGlobalChat.handlers` can push server messages / errors. `leaves` counts leave().
 * A delete is recorded in `window.__drasilChatDeleted` and echoed as `deleted` with the parent id
 * the mock knows (sent replies, `replyParents` for REST thread replies; else top-level).
 */
export async function installGlobalChatMock(
  page: Page,
  history: { messages: unknown[]; hasMore: boolean },
  replyParents: Record<string, string> = {},
) {
  await page.addInitScript(
    ({ history, me, replyParents }) => {
      type Handlers = Record<string, (...args: unknown[]) => void>;
      const w = globalThis as unknown as Record<string, unknown>;
      const sent: unknown[] = [];
      w.__drasilChatSent = sent;
      const deleted: string[] = [];
      w.__drasilChatDeleted = deleted;
      const parents: Record<string, string> = { ...replyParents };
      const state = { handlers: null as Handlers | null, joins: 0, leaves: 0 };
      w.__drasilGlobalChat = state;
      w.__drasilColyseusMock = {
        ...((w.__drasilColyseusMock as object | undefined) ?? {}),
        joinGlobalChat(handlers: Handlers) {
          state.handlers = handlers;
          state.joins += 1;
          setTimeout(() => handlers.onHistory!(history), 20);
          return Promise.resolve({
            post(body: string, parentId?: string) {
              sent.push(parentId === undefined ? { body } : { body, parentId });
              if (parentId !== undefined) parents[`sent-${sent.length}`] = parentId;
              setTimeout(
                () =>
                  handlers.onMessage!({
                    id: `sent-${sent.length}`,
                    parentId: parentId ?? null,
                    body: body.trim(),
                    createdAt: Date.now(),
                    author: me,
                    replyCount: 0,
                  }),
                10,
              );
            },
            remove(id: string) {
              deleted.push(id);
              setTimeout(() => handlers.onDeleted!({ id, parentId: parents[id] ?? null }), 10);
            },
            leave() {
              state.leaves += 1;
            },
          });
        },
      };
    },
    { history, me: CHAT_ME, replyParents },
  );
}
