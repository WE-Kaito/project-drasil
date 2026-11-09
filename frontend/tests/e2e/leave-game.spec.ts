import { applyAction, indexCards, resolveCard, type GameState } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import { CARDS, FIXTURE_DECK, SHOTS, loggedIn, startGame } from './gameFixtures';

/*
 * Leave confirmation on /game/:gameId (human 2026-11-08, #105 / #106, ADR-070): a data router's
 * `useBlocker` holds in-app navigation away from a game without a result (page-bar back, browser
 * back) behind "Do you want to leave this game?" — No stays, Yes leaves. With a result, and on the
 * solo /test board, navigation is free.
 */

const GAME_ID = 'g-leave-1';
const main = [...FIXTURE_DECK.main];
const egg = [...FIXTURE_DECK.egg];
const index = indexCards(CARDS);
const ctx = { catalog: (id: string) => resolveCard(index, id) };

/** Seat 0 = Amy, seat 1 = the signed-in "Tamer"; the game runs (boot stage 3). */
function running(): GameState {
  let s = startedGame(main, egg, main, egg, 0);
  for (const a of [
    { type: 'dealSecurity', seat: 0 },
    { type: 'dealSecurity', seat: 1 },
    { type: 'setBootStage', seat: 0, stage: 3 },
  ] as const)
    s = applyAction(s, a, ctx).state;
  return s;
}

const scenario = () => ({
  gameId: GAME_ID,
  rps: RPS_DECIDED,
  snapshot: { seq: 9, state: running() },
  info: {
    gameId: GAME_ID,
    format: 'standard' as const,
    spectators: 0,
    seats: [
      { ...seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"), mulliganDecided: true },
      { ...seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'), mulliganDecided: true },
    ] as [ReturnType<typeof seatInfo>, ReturnType<typeof seatInfo>],
  },
});

type Handlers = Record<string, (payload: unknown) => void>;
const room = (page: Page, handler: string, payload: unknown) =>
  page.evaluate(
    ({ handler, payload }) =>
      (globalThis as unknown as { __drasilGameRoom: { handlers: Handlers } }).__drasilGameRoom
        .handlers[handler]!(payload),
    { handler, payload },
  );
const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

const back = (page: Page) =>
  page.getByRole('navigation', { name: 'Page' }).getByRole('button', { name: 'Back' });

async function openGame(page: Page) {
  await loggedIn(page);
  await installColyseusMock(page, scenario());
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.getByTestId('game-players')).toHaveText('Tamer vs Amy');
}

test.describe('leave confirmation', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('page-bar back: No / Escape stay, Yes leaves the room', async ({ page }) => {
    await openGame(page);
    const dialog = page.getByTestId('leave-game-dialog');

    // No: the dialog closes, the game stays.
    await back(page).click();
    await expect(dialog).toContainText('Do you want to leave this game?');
    await expect(page.getByRole('dialog', { name: 'Leave game?' })).toBeVisible();
    // Styled like the finishing-blow answer: filled No / Yes, 48 px apart.
    const no = (await dialog.getByRole('button', { name: 'No' }).boundingBox())!;
    const yes = (await dialog.getByRole('button', { name: 'Yes' }).boundingBox())!;
    expect(Math.round(yes.x - (no.x + no.width))).toBe(48);
    await page.screenshot({ path: `${SHOTS}/leave-game-dialog-1440.png` });
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`));
    await expect(page.getByTestId('game-players')).toBeVisible();
    expect(await sent(page)).not.toContainEqual({ leave: true });

    // Escape is "No" as well.
    await back(page).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`));

    // Yes: off to the lobby, the room is left (the server then forfeits the seat).
    await back(page).click();
    await dialog.getByRole('button', { name: 'Yes' }).click();
    await expect(page).toHaveURL(/\/game$/);
    await expect(dialog).toBeHidden();
    await expect.poll(() => sent(page)).toContainEqual({ leave: true });
  });

  test('browser back (from the lobby into the game via Quick Play): No stays, Yes leaves', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await installColyseusMock(page, scenario());
    await page.goto('/game');
    await page.getByRole('button', { name: 'Find Game' }).click();
    await expect(page.getByRole('button', { name: 'Cancel search' })).toBeVisible();
    await page.evaluate((id) => {
      (
        globalThis as unknown as { __drasilQueue: { handlers: { onMatched(id: string): void } } }
      ).__drasilQueue.handlers.onMatched(id);
    }, GAME_ID);
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`), { timeout: 6000 });
    await expect(page.getByTestId('game-players')).toHaveText('Tamer vs Amy');
    const dialog = page.getByTestId('leave-game-dialog');

    await page.goBack();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`));
    await expect(page.getByTestId('game-players')).toBeVisible();
    await page.goBack();
    await dialog.getByRole('button', { name: 'Yes' }).click();
    await expect(page).toHaveURL(/\/game$/);
    await expect(page.getByRole('button', { name: 'Find Game' })).toBeVisible();
  });

  test('no dialog once the game has a result: end-screen Leave and page-bar back are free', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGame(page);
    await room(page, 'onAction', { type: 'forfeit', seat: 0, reason: 'left', seq: 10 });
    const end = page.getByTestId('game-end');
    await expect(end).toHaveAttribute('data-stage', 'done');
    await page.getByTestId('game-end-leave').click();
    await expect(page).toHaveURL(/\/game$/);
    await expect(page.getByTestId('leave-game-dialog')).toBeHidden();

    // Back into the game (its snapshot has no result), a result again, then page-bar back.
    await page.goBack();
    await expect(page.getByTestId('game-players')).toBeVisible();
    await room(page, 'onAction', { type: 'surrender', seat: 1, seq: 10 });
    await expect(end).toHaveAttribute('data-stage', 'done');
    await end.getByRole('button', { name: 'Close' }).click();
    await back(page).click();
    await expect(page).toHaveURL(/\/game$/);
    await expect(page.getByTestId('leave-game-dialog')).toBeHidden();
  });

  test('/test (solo board): leaving is free', async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    await back(page).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('leave-game-dialog')).toBeHidden();
  });
});

test.describe('leave confirmation, compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('the dialog over the board', async ({ page }) => {
    await openGame(page);
    await page.getByTestId('page-bar-handle').click();
    await back(page).click();
    const dialog = page.getByTestId('leave-game-dialog');
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/leave-game-dialog-compact-667.png` });
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`));
  });
});
