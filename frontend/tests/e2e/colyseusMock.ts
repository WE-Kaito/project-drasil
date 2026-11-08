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

export interface GameScenario {
  gameId: string;
  info: GameRoomInfo;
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
          sendChat: (text: string) => sent.push({ chat: text }),
          requestSnapshot: () => handlers.onSnapshot!(scenario.snapshot),
          leave: () => sent.push({ leave: true }),
        });
      },
    };
  }, scenario);
}
