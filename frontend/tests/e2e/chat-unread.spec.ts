import { expect, test, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import { FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';

/*
 * Unread chat indicator (human 2026-11-05, divergence entry in docs/divergences.md): the chat icon
 * (log / chat pull tab; compact: the chat drawer handle) blinks neon dodgerblue while a message
 * from someone else has not been seen. The read mark is client-only (`drasil.chatSeen` in
 * localStorage, per game id); the room's chat history arrives with the snapshot (colyseusMock).
 */

const GAME_ID = 'g-chat-unread';
const main = [...FIXTURE_DECK.main];
const egg = [...FIXTURE_DECK.egg];
const T0 = Date.UTC(2026, 10, 5, 12, 0);

type Msg = { id: string; seat: 0 | 1; text: string; at: number };

/** u1 (the signed-in fixture user) on seat 1, or a spectator; mulligans decided (no dialog). */
function scenario(chat: Msg[] = [], me: 'seat' | 'spectator' = 'seat'): GameScenario {
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: {
      seq: 6,
      state: startedGame(main, egg, main, egg),
      log: [],
      chat,
    } as GameScenario['snapshot'],
    info: {
      gameId: GAME_ID,
      format: 'standard',
      spectators: me === 'spectator' ? 1 : 0,
      seats: [
        { ...seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"), mulliganDecided: true },
        {
          ...(me === 'seat'
            ? seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck')
            : seatInfo('u-bob', 'Bob', 'pteromon', "Bob's deck")),
          mulliganDecided: true,
        },
      ],
    },
  };
}

let n = 0;
/** The mock room broadcasts one chat message (seat 0 = Amy, the opponent; seat 1 = me). */
const roomChat = (page: Page, seat: 0 | 1, text = 'hey') =>
  page.evaluate(
    (m) =>
      (
        globalThis as unknown as {
          __drasilGameRoom: { handlers: { onChat(m: unknown): void } };
        }
      ).__drasilGameRoom.handlers.onChat(m),
    { id: `live-${++n}`, seat, text, at: Date.now() + n },
  );

async function open(page: Page, chat: Msg[] = [], me: 'seat' | 'spectator' = 'seat') {
  await loggedIn(page);
  await installColyseusMock(page, scenario(chat, me));
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.getByTestId('game-board')).toBeVisible();
  await waitForSnapshot(page);
}

/** The room's snapshot is applied (its chat history replaces the list, so live messages go after). */
const waitForSnapshot = (page: Page) =>
  page.waitForFunction(
    () =>
      (
        globalThis as unknown as {
          __drasilGame?: { getSession(): { status: string } };
        }
      ).__drasilGame?.getSession().status === 'playing',
  );

const tabIcon = (page: Page) => page.getByTestId('comms-side-tab').getByTestId('chat-unread-icon');
const commsTab = (page: Page) => page.getByTestId('comms-side-tab');

async function expectBlinking(page: Page, icon = tabIcon(page)) {
  await expect(icon).toHaveAttribute('data-unread', 'true');
  await expect(icon).toHaveCSS('animation-name', 'chat-unread');
  await expect(icon).toHaveCSS('animation-iteration-count', 'infinite');
  await expect(icon).toHaveCSS('color', 'rgb(30, 144, 255)');
}

test.describe('desktop 1600×900 (log / chat closed by default)', () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("an opponent's message blinks the tab icon; opening the chat clears it; while open new messages are read", async ({
    page,
  }) => {
    await open(page);
    await expect(commsTab(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    await expect(tabIcon(page)).toHaveCSS('animation-name', 'none');
    await roomChat(page, 0, 'your turn?');
    await expectBlinking(page);
    await commsTab(page).screenshot({ path: `${SHOTS}/chat-unread-tab.png` });
    await commsTab(page).click();
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    // visible: a new message is read at once
    await roomChat(page, 0, 'still there?');
    await expect(page.getByTestId('chat-message')).toHaveCount(2);
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    // closed again: nothing pending, the next one blinks
    await commsTab(page).click();
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    await roomChat(page, 0, 'hello?');
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'true');
  });

  test('own messages never count, and an own message marks what came before as read', async ({
    page,
  }) => {
    await open(page);
    await roomChat(page, 1, 'gl hf');
    await page.waitForTimeout(150);
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    await roomChat(page, 0, 'you too');
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'true');
    // the own echo (sent e.g. from another device) comes after it: read
    await roomChat(page, 1, 'thx');
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
  });

  test('reload: seen history stays quiet, messages that arrived while away blink', async ({
    page,
  }) => {
    const history: Msg[] = [
      { id: 'c1', seat: 0, text: 'hi', at: T0 },
      { id: 'c2', seat: 1, text: 'hello', at: T0 + 1000 },
      { id: 'c3', seat: 0, text: 'ready?', at: T0 + 2000 },
    ];
    await open(page, history);
    // c3 came after my last message and was never seen
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'true');
    await commsTab(page).click();
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('drasil.chatSeen') ?? 'null')),
    ).toEqual({ [GAME_ID]: T0 + 2000 });
    await commsTab(page).click();
    await expect(commsTab(page)).toHaveAttribute('aria-expanded', 'false');
    await page.reload();
    await waitForSnapshot(page);
    await expect(page.getByTestId('chat-message')).toHaveCount(3);
    await page.waitForTimeout(300);
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    await roomChat(page, 0, 'back?');
    await expectBlinking(page);
  });

  test('spectators read the chat: every message counts', async ({ page }) => {
    await open(page, [], 'spectator');
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    await roomChat(page, 1, 'watch this');
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'true');
    await commsTab(page).click();
    await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
    // no "You" for a watcher: every message is someone else's, labelled with the sender's name
    await roomChat(page, 0, 'nice');
    const messages = page.getByTestId('chat-message');
    await expect(messages).toHaveCount(2);
    await expect(messages.nth(0)).toContainText('Bob');
    await expect(messages.nth(1)).toContainText('Amy');
    for (const m of await messages.all()) {
      await expect(m).toHaveAttribute('data-mine', 'false');
      await expect(m).not.toContainText(/\bYou\b/i);
    }
  });

  test('a seated player still sees "You" and "Opponent"', async ({ page }) => {
    await open(page);
    await commsTab(page).click();
    await roomChat(page, 1, 'mine');
    await roomChat(page, 0, 'theirs');
    const messages = page.getByTestId('chat-message');
    await expect(messages.nth(0)).toContainText(/You/i);
    await expect(messages.nth(0)).toHaveAttribute('data-mine', 'true');
    await expect(messages.nth(1)).toContainText(/Opponent/i);
  });

  test('reduced motion: a steady glow instead of the blink', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await roomChat(page, 0);
    const icon = tabIcon(page);
    await expect(icon).toHaveAttribute('data-unread', 'true');
    await expect(icon).toHaveCSS('animation-name', 'none');
    await expect(icon).toHaveCSS('opacity', '1');
    await expect(icon).toHaveCSS('color', 'rgb(30, 144, 255)');
    await expect(icon).toHaveCSS('filter', /drop-shadow/);
  });
});

test('above Full HD (2560×1440): the chat is pinned open, never unread', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await open(page);
  await expect(commsTab(page)).toHaveCount(0);
  await roomChat(page, 0, 'hi');
  await expect(page.getByTestId('chat-message')).toHaveCount(1);
  await page.waitForTimeout(150);
  // nothing pending when the window shrinks to a closable width
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('drasil.chatSeen') ?? 'null')),
  ).toEqual({ [GAME_ID]: expect.any(Number) });
  await page.evaluate(() => localStorage.setItem('drasil.sidePanel.comms', 'closed'));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.reload();
  await waitForSnapshot(page);
  await expect(commsTab(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(tabIcon(page)).toHaveAttribute('data-unread', 'false');
});

test('compact 667×375: the chat drawer handle blinks; opening the drawer clears it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await open(page);
  const handle = page.getByTestId('chat-handle');
  const icon = handle.getByTestId('chat-unread-icon');
  await expect(icon).toHaveAttribute('data-unread', 'false');
  await roomChat(page, 0, 'psst');
  await expectBlinking(page, icon);
  await page.getByTestId('chat-handle-tab').screenshot({ path: `${SHOTS}/chat-unread-handle.png` });
  await handle.focus();
  await page.keyboard.press('Enter');
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
  await expect(icon).toHaveAttribute('data-unread', 'false');
  await page.keyboard.press('Escape');
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  await expect(icon).toHaveAttribute('data-unread', 'false');
  await roomChat(page, 0, 'again');
  await expect(icon).toHaveAttribute('data-unread', 'true');
});
