import { applyAction, indexCards, resolveCard, type GameState } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import { CARDS, FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';

/*
 * Inactivity timer and early exits (human 2026-11-07, ADR-067, #105) through the adapter's DEV
 * mock: the opponent's notice and "Start inactivity timer", the red stopwatch in the page bar
 * (compact: next to the memory column), the reset on activity, and the end screen's reason line
 * for a relay-issued `forfeit`.
 */

const GAME_ID = 'g-idle-1';
const main = [...FIXTURE_DECK.main];
const egg = [...FIXTURE_DECK.egg];
const index = indexCards(CARDS);
const ctx = { catalog: (id: string) => resolveCard(index, id) };

/** Seat 0 = Amy, seat 1 = the signed-in "Tamer"; the game runs (boot stage 3), Amy's turn. */
function running(): GameState {
  let s = startedGame(main, egg, main, egg, 0);
  for (const a of [{ type: 'setBootStage', seat: 0, stage: 3 }] as const)
    s = applyAction(s, a, ctx).state;
  return s;
}

function scenario() {
  return {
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
  };
}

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

/** The room's inactivity status; `deadlineIn`: a running countdown ending that many ms from now. */
const status = (
  page: Page,
  inactiveSeat: 0 | 1 | null,
  opts: { notice?: boolean; deadlineIn?: number; claims?: [number, number] } = {},
) =>
  page.evaluate(
    ({ inactiveSeat, notice, deadlineIn, claims }) => {
      const handlers = (globalThis as unknown as { __drasilGameRoom: { handlers: Handlers } })
        .__drasilGameRoom.handlers;
      // The room's clock runs 5 s ahead of the page's: the display must use the offset.
      const serverNow = Date.now() + 5000;
      handlers.onInactivity!({
        inactiveSeat,
        noticeAvailable: notice ?? false,
        deadline: deadlineIn === undefined ? null : serverNow + deadlineIn,
        claims: claims ?? [0, 0],
        serverNow,
      });
    },
    { inactiveSeat, notice: opts.notice, deadlineIn: opts.deadlineIn, claims: opts.claims },
  );

const seconds = (text: string | null) => {
  const [m, s] = (text ?? '').split(':').map(Number);
  return m! * 60 + s!;
};

async function openGame(page: Page) {
  await loggedIn(page);
  await installColyseusMock(page, scenario());
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.getByTestId('game-players')).toHaveText('Tamer vs Amy');
}

test.describe('inactivity timer', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the opponent gets the notice and starts the timer; the red stopwatch counts down; an action cancels it', async ({
    page,
  }) => {
    await openGame(page);
    const notice = page.getByTestId('inactivity-notice');
    await expect(notice).toHaveCount(0);

    // Amy (seat 0, her turn) idles for 2 minutes: Tamer (seat 1) is told.
    await status(page, 0, { notice: true });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Your opponent has been inactive for 2 minutes.');
    // the countdown hands the turn over; nothing was claimed yet (human 2026-12-31)
    await expect(notice.getByTestId('inactivity-claims')).toHaveCount(0);
    const start = notice.getByRole('button', { name: 'Claim turn' });
    await expect(start).toHaveAttribute(
      'title',
      /the turn passes to you \(1 of 2; after that you win/,
    );
    await expect(start).toBeVisible();
    await expect(notice.locator('svg[data-icon="stopwatch"]')).toBeAttached();
    await page.screenshot({ path: `${SHOTS}/inactivity-notice-1440.png` });
    await start.click();
    await expect.poll(() => sent(page)).toContainEqual({ inactivity: 'start' });

    // The room starts the 60 s countdown: notice gone, the stopwatch in the page bar.
    await status(page, 0, { deadlineIn: 60_000 });
    await expect(notice).toHaveCount(0);
    const bar = page.getByRole('navigation', { name: 'Page' });
    const watch = bar.getByTestId('inactivity-stopwatch-bar');
    await expect(watch).toBeVisible();
    await expect(watch).toHaveAttribute(
      'title',
      'Inactivity timer: Amy (the turn is claimed at 0:00)',
    );
    const first = seconds(await watch.locator('span').last().textContent());
    expect(first).toBeGreaterThanOrEqual(59);
    expect(first).toBeLessThanOrEqual(60);
    // Tailwind red-400
    await expect(watch).toHaveCSS('color', 'oklch(0.704 0.191 22.216)');
    await expect(watch.locator('svg')).toHaveClass(/animate-pulse/);
    // Outside compact the board's copy stays hidden.
    await expect(page.getByTestId('inactivity-stopwatch-board')).toBeHidden();
    await expect
      .poll(async () => seconds(await watch.locator('span').last().textContent()), {
        timeout: 4000,
      })
      .toBeLessThanOrEqual(first - 2);
    await page.screenshot({ path: `${SHOTS}/inactivity-stopwatch-bar-1440.png` });

    // Amy acts: the room resets the status, the stopwatch disappears.
    await room(page, 'onAction', { type: 'draw', seat: 0, seq: 10 });
    await status(page, null);
    await expect(watch).toHaveCount(0);
    await expect(notice).toHaveCount(0);
  });

  test('claimed turns are counted in the notice; with none left the button claims the victory', async ({
    page,
  }) => {
    await openGame(page);
    const notice = page.getByTestId('inactivity-notice');
    // Amy's (seat 0) turn was claimed once: one claim left
    await status(page, 0, { notice: true, claims: [1, 0] });
    await expect(notice.getByTestId('inactivity-claims')).toHaveText('(turn claimed 1×)');
    await expect(notice.getByRole('button', { name: 'Claim turn' })).toHaveAttribute(
      'title',
      /2 of 2/,
    );
    // claimed twice: the third countdown ends the game
    await status(page, 0, { notice: true, claims: [2, 0] });
    await expect(notice.getByTestId('inactivity-claims')).toHaveText('(turn claimed 2×)');
    const win = notice.getByRole('button', { name: 'Claim victory' });
    await expect(win).toHaveAttribute('title', /you win the game/);
    await expect(notice.getByRole('button', { name: 'Claim turn' })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/inactivity-notice-last-1440.png` });
    await win.click();
    await expect.poll(() => sent(page)).toContainEqual({ inactivity: 'start' });
    await status(page, 0, { deadlineIn: 60_000, claims: [2, 0] });
    await expect(page.getByTestId('inactivity-stopwatch-bar')).toHaveAttribute(
      'title',
      'Inactivity timer: Amy (the game ends at 0:00)',
    );
    // the other seat's count does not matter for Amy's notice
    await status(page, 0, { notice: true, claims: [0, 2] });
    await expect(notice.getByRole('button', { name: 'Claim turn' })).toBeVisible();
    await expect(notice.getByTestId('inactivity-claims')).toHaveCount(0);
  });

  test('the inactive seat itself sees no notice, but its own countdown ("You")', async ({
    page,
  }) => {
    await openGame(page);
    await status(page, 1, { notice: true });
    await page.waitForTimeout(200);
    await expect(page.getByTestId('inactivity-notice')).toHaveCount(0);
    await status(page, 1, { deadlineIn: 30_000 });
    const watch = page.getByTestId('inactivity-stopwatch-bar');
    await expect(watch).toHaveAttribute(
      'title',
      'Inactivity timer: You (the turn is claimed at 0:00)',
    );
    expect(seconds(await watch.locator('span').last().textContent())).toBeLessThanOrEqual(30);
  });

  test('a timeout result: the end screen with the reason line, the log line', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGame(page);
    await status(page, 0, { deadlineIn: 1000 });
    await room(page, 'onAction', { type: 'forfeit', seat: 0, reason: 'timeout', seq: 10 });
    await status(page, null);
    const end = page.getByTestId('game-end');
    await expect(end).toHaveAttribute('data-stage', 'done');
    await expect(page.getByTestId('game-end-headline')).toHaveText('You win!');
    await expect(page.getByTestId('game-end-reason')).toHaveText('Opponent timed out');
    await expect(page.getByTestId('inactivity-stopwatch-bar')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/inactivity-timeout-end-1440.png` });
    await end.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('ran out of time').first()).toBeAttached();
  });

  test('own timeout: "You timed out"; the opponent left: "Opponent left"', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGame(page);
    await room(page, 'onAction', { type: 'forfeit', seat: 1, reason: 'timeout', seq: 10 });
    await expect(page.getByTestId('game-end-headline')).toHaveText('Game Over');
    await expect(page.getByTestId('game-end-reason')).toHaveText('You timed out');

    await page.reload();
    await expect(page.getByTestId('game-players')).toHaveText('Tamer vs Amy');
    await room(page, 'onAction', { type: 'forfeit', seat: 0, reason: 'left', seq: 10 });
    await expect(page.getByTestId('game-end-headline')).toHaveText('You win!');
    await expect(page.getByTestId('game-end-reason')).toHaveText('Opponent left');
    await page.getByTestId('game-end').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('left the game').first()).toBeAttached();
  });
});

test.describe('inactivity timer, compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('the stopwatch sits at the left end of the opponent hand strip, right of their trash (#139)', async ({
    page,
  }) => {
    await openGame(page);
    await status(page, 0, { notice: true });
    const notice = page.getByTestId('inactivity-notice');
    await expect(notice).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/inactivity-notice-compact-667.png` });
    await status(page, 0, { deadlineIn: 45_000 });
    const watch = page.getByTestId('inactivity-stopwatch-board');
    await expect(watch).toBeVisible();
    const w = (await watch.boundingBox())!;
    const board = (await page.getByTestId('game-board').boundingBox())!;
    const oppTrash = (await page.locator('[data-opp-cell="trash"]').boundingBox())!;
    const oppHand = (await page.locator('[data-opp-cell="hand"]').boundingBox())!;
    // their trash and deck fill the strip's ends (#135 / #139): at the hand strip's left end,
    // right of their trash, close to it
    expect(w.x).toBeGreaterThan(oppTrash.x + oppTrash.width);
    expect(Math.abs(w.x - oppHand.x)).toBeLessThanOrEqual(8);
    expect(w.y - board.y).toBeLessThanOrEqual(8);
    expect(w.y + w.height).toBeLessThanOrEqual(375);
    expect(seconds(await watch.locator('span').last().textContent())).toBeLessThanOrEqual(45);
    await page.screenshot({ path: `${SHOTS}/inactivity-stopwatch-compact-667.png` });
  });
});
