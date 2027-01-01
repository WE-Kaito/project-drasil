import {
  applyAction,
  createInitialState,
  indexCards,
  resolveCard,
  type Action,
  type GameState,
  type RpsStatus,
} from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  RPS_OPEN,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import {
  CARDS,
  FIXTURE_DECK,
  SHOTS,
  expectPlaygroundRunning,
  loggedIn,
  type DevGame,
} from './gameFixtures';

/*
 * Quick Play → countdown → online game, and the online board for a seat and a spectator. The
 * server is the adapter's DEV mock (`colyseusMock.ts`); the real rooms are covered by the backend
 * room tests, the full two-browser flow is a manual step (docs/progress.md).
 */

const GAME_ID = 'g-test-1';
const main = [...FIXTURE_DECK.main];
const egg = [...FIXTURE_DECK.egg];
/** Each seat's sleeves come from the room's seat info (seat 0: Amy, seat 1: Tamer / Bob). */
const AMY_SLEEVES = { main: 'default-black', egg: 'koromon' };
const TAMER_SLEEVES = { main: 'default-white', egg: 'tsunomon' };

/**
 * u1 ("Tamer", the signed-in fixture user) on seat 1, or nobody we know (spectator). Default: a
 * reload after rock-paper-scissors (board at once); `rps` given and undecided: the empty state
 * the room holds before the result.
 */
function scenario(me: 'seat' | 'spectator', rps: RpsStatus = RPS_DECIDED): GameScenario {
  const decided = rps.startingPlayer !== null;
  return {
    gameId: GAME_ID,
    rps,
    snapshot: decided
      ? { seq: 8, state: startedGame(main, egg, main, egg) }
      : { seq: 0, state: createInitialState() },
    info: {
      gameId: GAME_ID,
      format: 'standard',
      spectators: me === 'spectator' ? 1 : 0,
      seats: [
        seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck", AMY_SLEEVES),
        me === 'seat'
          ? seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck', TAMER_SLEEVES)
          : seatInfo('u-bob', 'Bob', 'pteromon', "Bob's deck", TAMER_SLEEVES),
      ],
    },
  };
}

/** The mock room sends `info` with the given mulligan flags (seat 0 = Amy, seat 1 = Tamer). */
const roomInfo = (page: Page, tamer: boolean, amy: boolean) =>
  page.evaluate(
    ({ info, tamer, amy }) => {
      info.seats[0].mulliganDecided = amy;
      info.seats[1].mulliganDecided = tamer;
      (
        globalThis as unknown as {
          __drasilGameRoom: { handlers: { onInfo(i: unknown): void } };
        }
      ).__drasilGameRoom.handlers.onInfo(info);
    },
    { info: scenario('seat').info, tamer, amy },
  );

/** The mock room broadcasts one sequenced action. */
const roomAction = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => {
    (
      globalThis as unknown as {
        __drasilGameRoom: { handlers: { onAction(a: unknown): void } };
      }
    ).__drasilGameRoom.handlers.onAction(a);
  }, action);

/** The mock room sends one rock-paper-scissors status. */
const roomRps = (page: Page, status: RpsStatus) =>
  page.evaluate((st) => {
    (
      globalThis as unknown as {
        __drasilGameRoom: { handlers: { onRps(s: unknown): void } };
      }
    ).__drasilGameRoom.handlers.onRps(st);
  }, status);

/** The mock room sends a snapshot (the start burst after the result, in one piece). */
const roomStarted = (page: Page, startingPlayer: 0 | 1) =>
  page.evaluate(
    (snap) => {
      (
        globalThis as unknown as {
          __drasilGameRoom: { handlers: { onSnapshot(s: unknown): void } };
        }
      ).__drasilGameRoom.handlers.onSnapshot(snap);
    },
    { seq: 8, state: startedGame(main, egg, main, egg, startingPlayer) },
  );

const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

test.describe('quick play → match → game', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('searching only after the server acknowledged; matched → countdown → /game/<id>', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat', RPS_OPEN));
    await page.goto('/game');
    await page.getByRole('button', { name: 'Find Game' }).click();
    await expect(page.getByRole('button', { name: 'Cancel search' })).toBeVisible();
    await expect(page.getByText('Searching for players…')).toHaveCount(0);
    const options = await page.evaluate(
      () =>
        (globalThis as unknown as { __drasilQueue: { options: unknown } }).__drasilQueue.options,
    );
    expect(options).toEqual({ format: 'standard', deckKey: 'mine:d1' });

    const fire = () =>
      page.evaluate((id) => {
        const q = (
          globalThis as unknown as {
            __drasilQueue: { handlers: { onMatched(id: string): void } };
          }
        ).__drasilQueue;
        q.handlers.onMatched(id);
      }, GAME_ID);
    const t0 = Date.now();
    await fire();
    const overlay = page.getByRole('dialog', { name: 'Match found' });
    await expect(overlay).toBeVisible();
    await expect(page.getByTestId('countdown-animation').locator('svg')).toBeVisible();
    await fire(); // a duplicate matched changes nothing
    await expect(overlay).toHaveCount(1);
    const played = await page.evaluate(
      () => (globalThis as unknown as { __drasilSfx: { played: string[] } }).__drasilSfx.played,
    );
    expect(played.filter((id) => id === 'countdown')).toHaveLength(1);
    await page.screenshot({ path: `${SHOTS}/match-countdown-1440.png` });
    // the overlay blocks the page
    await expect(page.getByRole('button', { name: 'Cancel search' })).toHaveCount(0);

    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`), { timeout: 6000 });
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeGreaterThanOrEqual(3000);
    // a fresh game opens with rock-paper-scissors, not the board (ADR-061)
    await expect(page.getByTestId('rps-stage')).toBeVisible();
    await expect(page.getByTestId('game-board')).toHaveCount(0);
  });

  test('reduced motion: a plain 3-2-1 instead of the animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto('/game');
    await page.getByRole('button', { name: 'Find Game' }).click();
    await expect(page.getByRole('button', { name: 'Cancel search' })).toBeVisible();
    await page.evaluate((id) => {
      (
        globalThis as unknown as { __drasilQueue: { handlers: { onMatched(id: string): void } } }
      ).__drasilQueue.handlers.onMatched(id);
    }, GAME_ID);
    await expect(page.getByTestId('countdown-static')).toHaveText('3');
    await expect(page.getByTestId('countdown-animation')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`), { timeout: 6000 });
  });

  test('leaving the lobby during the countdown cancels the navigation', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto('/game');
    await page.getByRole('button', { name: 'Find Game' }).click();
    await expect(page.getByRole('button', { name: 'Cancel search' })).toBeVisible();
    await page.evaluate((id) => {
      (
        globalThis as unknown as { __drasilQueue: { handlers: { onMatched(id: string): void } } }
      ).__drasilQueue.handlers.onMatched(id);
    }, GAME_ID);
    await expect(page.getByRole('dialog', { name: 'Match found' })).toBeVisible();
    await page.goBack();
    await page.waitForTimeout(3600);
    await expect(page).not.toHaveURL(new RegExp(`/game/${GAME_ID}$`));
  });
});

test.describe('online board', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('seated: own hand, mulligan through the room, opponent from the info', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('game-players')).toHaveText('Tamer vs Amy');
    await expect(page.getByTestId('spectator-badge')).toHaveCount(0);
    const dialog = page.getByRole('dialog', { name: 'Keep this hand?' });
    await expect(dialog.getByRole('img')).toHaveCount(5);
    await dialog.getByRole('button', { name: 'Keep' }).click();
    await expect.poll(() => sent(page)).toContainEqual({ mulligan: false });
    // waiting for the opponent at once (no second decision possible)
    await expect(dialog.getByTestId('mulligan-waiting')).toHaveText('Waiting for opponent…');
    await expect(dialog.getByRole('button', { name: 'Keep' })).toHaveCount(0);
    // the room announces the own decision: still waiting (security came with the start burst,
    // divergence #124: it is already on the board while the dialog shows)
    await roomInfo(page, true, false);
    await expect(page.getByTestId('security-count')).toHaveText('5');
    await page.waitForTimeout(200);
    await expect(dialog.getByTestId('mulligan-waiting')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/online-mulligan-waiting-1440.png` });
    // the opponent decides: both flags set → the dialog closes, the game starts
    await roomInfo(page, true, true);
    await roomAction(page, { type: 'setBootStage', seat: 0, stage: 3, seq: 9 });
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('hand').getByRole('img')).toHaveCount(5);
    expect(await sent(page)).toEqual([{ mulligan: false }]);
    await page.screenshot({ path: `${SHOTS}/online-seat-1440.png` });
  });

  test('mulligan: the opponent decided first → the own decision closes the dialog', async ({
    page,
  }) => {
    const s = scenario('seat');
    s.info.seats[0].mulliganDecided = true;
    await loggedIn(page);
    await installColyseusMock(page, s);
    await page.goto(`/game/${GAME_ID}`);
    const dialog = page.getByRole('dialog', { name: 'Keep this hand?' });
    await expect(dialog.getByRole('button', { name: 'Mulligan' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Mulligan' }).click();
    await expect.poll(() => sent(page)).toContainEqual({ mulligan: true });
    await roomInfo(page, true, true);
    await expect(dialog).toHaveCount(0);
  });

  test("mulligan: after a reload the room's flag restores the waiting state", async ({ page }) => {
    const s = scenario('seat');
    s.info.seats[1].mulliganDecided = true;
    await loggedIn(page);
    await installColyseusMock(page, s);
    await page.goto(`/game/${GAME_ID}`);
    const dialog = page.getByRole('dialog', { name: 'Keep this hand?' });
    await expect(dialog.getByTestId('mulligan-waiting')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Keep' })).toHaveCount(0);
  });

  test("sleeves: each seat's deck and egg sleeves from the seat info", async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('game-board')).toBeVisible();
    // own (seat 1, Tamer) piles
    await expect(page.getByTestId('deck').locator('img')).toHaveAttribute(
      'src',
      '/sleeves/main/default-white.jpg',
    );
    await expect(page.getByTestId('egg-deck').locator('img')).toHaveAttribute(
      'src',
      '/sleeves/egg/tsunomon.png',
    );
    // the opponent's (seat 0, Amy) piles
    await expect(page.getByTestId('opp-deck-sleeve')).toHaveAttribute(
      'src',
      '/sleeves/main/default-black.jpg',
    );
    await expect(page.getByTestId('opp-eggDeck-sleeve')).toHaveAttribute(
      'src',
      '/sleeves/egg/koromon.png',
    );
  });

  test('sleeves: a spectator sees seat 0 at the bottom with its sleeves, seat 1 on top', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('spectator'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    // the bottom half is read-only for spectators (ADR-081): its piles show the sleeves
    await expect(page.getByTestId('spec-deck-sleeve')).toHaveAttribute(
      'src',
      '/sleeves/main/default-black.jpg',
    );
    await expect(page.getByTestId('spec-eggDeck-sleeve')).toHaveAttribute(
      'src',
      '/sleeves/egg/koromon.png',
    );
    await expect(page.getByTestId('opp-deck-sleeve')).toHaveAttribute(
      'src',
      '/sleeves/main/default-white.jpg',
    );
    await expect(page.getByTestId('opp-eggDeck-sleeve')).toHaveAttribute(
      'src',
      '/sleeves/egg/tsunomon.png',
    );
    // the face-down hand of seat 0 shows seat 0's sleeve
    await expect(page.getByTestId('spec-hand').locator('img[data-uid]').first()).toHaveAttribute(
      'src',
      /default-black/,
    );
  });

  test('spectator: read-only, seat 0 at the bottom with a hidden hand, no menus, no chat', async ({
    page,
  }) => {
    // wide enough for the docked log / chat column
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loggedIn(page);
    await installColyseusMock(page, scenario('spectator'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    await expect(page.getByTestId('game-players')).toHaveText('Amy vs Bob');
    // no mulligan prompt for a watcher
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog', { name: 'Keep this hand?' })).toHaveCount(0);
    // seat 0's hand at the bottom, face down, in the read-only bottom half (ADR-081)
    await expect(page.getByTestId('hand')).toHaveCount(0);
    const handCards = page.getByTestId('spec-hand').locator('[data-uid]');
    await expect(handCards).toHaveCount(5);
    for (const card of await handCards.all())
      await expect(card).toHaveAttribute('data-visible', 'false');
    // right-click opens no menu
    await handCards.first().click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    // chat is read-only
    await expect(page.getByRole('textbox', { name: 'Chat message' })).toBeDisabled();
    expect(await sent(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/online-spectator-1440.png` });
  });

  test('unknown game id: a friendly message and the way back to the lobby', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto('/game/does-not-exist');
    await expect(page.getByRole('alert')).toContainText('This game does not exist');
    await page.getByRole('link', { name: 'Back to the game lobby' }).click();
    await expect(page).toHaveURL(/\/game$/);
  });

  test('/playground keeps running on the local relay', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto('/playground');
    await expectPlaygroundRunning(page);
    expect(await sent(page)).toEqual([]);
  });
});

/*
 * Look and behaviour of the "Keep this hand?" dialog (human 2026-10-24). Online only since the
 * playground skips the mulligan (human 2027-01-01, divergence #170).
 */
test.describe('mulligan dialog', () => {
  const keepDialog = (page: Page) => page.getByRole('dialog', { name: 'Keep this hand?' });
  const handCards = (page: Page) => page.getByTestId('hand').locator(':scope > [data-uid]');
  const handUids = (page: Page) =>
    page.evaluate(() =>
      (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame
        .getState()
        .hand.map((c) => c.uid),
    );
  const controlsInert = (page: Page) =>
    page
      .getByTestId('board-controls')
      .evaluate((el) => (el as unknown as { inert: boolean }).inert);

  /** Seated in a game in boot stage MULLIGAN, nobody decided yet. */
  async function openGame(page: Page, viewport: { width: number; height: number }) {
    await page.setViewportSize(viewport);
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(keepDialog(page)).toBeVisible();
    const imgs = keepDialog(page).getByTestId('mulligan-hand').locator('img');
    await expect(imgs).toHaveCount(5);
    for (const img of await imgs.all()) await expect(img).toHaveAttribute('data-face-up', 'true');
    return imgs;
  }

  /** The room: both seats decided, the game is in progress. */
  async function bothDecided(page: Page, seq: number) {
    await roomInfo(page, true, true);
    await roomAction(page, { type: 'setBootStage', seat: 0, stage: 3, seq });
    await expect(keepDialog(page)).toHaveCount(0);
  }

  test('required decision with the dealt hand face up; Keep keeps those 5 cards', async ({
    page,
  }) => {
    const imgs = await openGame(page, { width: 1920, height: 1080 });
    const dealt = await handUids(page);
    expect(dealt).toHaveLength(5);
    // the board's hand stays hidden while the dialog shows it
    await expect(page.getByTestId('hand')).toHaveAttribute('data-mulligan', 'true');
    await expect(page.getByTestId('hand').locator('img:visible')).toHaveCount(0);
    // no close button; Escape (twice) and a backdrop click do not close it
    await expect(keepDialog(page).getByRole('button', { name: 'Close' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const board = (await page.getByTestId('game-board').boundingBox())!;
    await page.mouse.click(board.x + 5, board.y + 200);
    await expect(keepDialog(page)).toBeVisible();
    // the cards have the board's card size
    const w = (await imgs.first().boundingBox())!.width;
    expect(Math.abs(w - 90)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/mulligan-1920.png` });
    await keepDialog(page).getByRole('button', { name: 'Keep' }).click();
    await bothDecided(page, 9);
    expect(await handUids(page)).toEqual(dealt);
    await expect(page.getByTestId('hand').locator('img:visible')).toHaveCount(5);
    await expect(handCards(page)).toHaveCount(5);
  });

  test('scoped to the board: header and details column stay usable, the board beneath does not', async ({
    page,
  }) => {
    const imgs = await openGame(page, { width: 1920, height: 1080 });
    // the backdrop covers exactly the board container
    const backdrop = (await page.getByTestId('board-dialog-backdrop').boundingBox())!;
    const board = (await page.getByTestId('game-board').boundingBox())!;
    for (const k of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(backdrop[k] - board[k])).toBeLessThanOrEqual(1);
    await expect(keepDialog(page)).toHaveAttribute('aria-modal', 'true');
    // the board beneath is inert and covered: the pointer hits the overlay, not the hand card
    expect(await controlsInert(page)).toBe(true);
    const handCard = (await handCards(page).first().boundingBox())!;
    expect(
      await page.evaluate<boolean>(
        `!!document.elementFromPoint(${handCard.x + handCard.width / 2}, ${handCard.y + handCard.height / 2})?.closest('[data-dialog-overlay]')`,
      ),
    ).toBe(true);
    // hovering a dialog card fills the card details column (outside the overlay)
    const name = await imgs.first().getAttribute('alt');
    await imgs.first().hover();
    const details = page.getByRole('complementary', { name: 'Card details' });
    await expect(details.getByRole('img', { name: name! })).toBeVisible();
    await details.click({ position: { x: 20, y: 20 } }); // not covered: Playwright would refuse
    // a click selects the card: the details stay after the pointer leaves
    await imgs.nth(1).click();
    await page.mouse.move(5, 1070);
    await expect(
      details.getByRole('img', { name: (await imgs.nth(1).getAttribute('alt'))! }),
    ).toBeVisible();
    // the card row has 8 px padding
    await expect(keepDialog(page).getByTestId('mulligan-hand')).toHaveCSS('padding', '8px');
    await page.screenshot({ path: `${SHOTS}/mulligan-scoped-1920.png` });
    // the pinned header stays clickable: the rematch vote goes out, the dialog stays
    await page.getByTestId('rematch-button').click();
    await expect.poll(() => sent(page)).toContainEqual({ rematch: true });
    await expect(keepDialog(page)).toBeVisible();
    // decided by both: the board is free again
    await keepDialog(page).getByRole('button', { name: 'Keep' }).click();
    await bothDecided(page, 9);
    expect(await controlsInert(page)).toBe(false);
  });

  test("Mulligan: the room's redeal shows a new hand of 5; asked only once", async ({ page }) => {
    const imgs = await openGame(page, { width: 1920, height: 1080 });
    const dealt = await handUids(page);
    await keepDialog(page).getByRole('button', { name: 'Mulligan' }).click();
    await expect.poll(() => sent(page)).toEqual([{ mulligan: true }]);
    // hand 5 + deck 40 (security is dealt): reversed, so none of the old cards comes back
    const order = Array.from({ length: 45 }, (_, i) => 44 - i);
    await roomInfo(page, true, false);
    await roomAction(page, { type: 'mulligan', seat: 1, order, seq: 9 });
    await expect
      .poll(async () => (await handUids(page)).some((u) => dealt.includes(u)))
      .toBe(false);
    expect(await handUids(page)).toHaveLength(5);
    // the dialog shows the new hand while the opponent decides, without a second question
    await expect(imgs).toHaveCount(5);
    await expect(keepDialog(page).getByTestId('mulligan-waiting')).toBeVisible();
    await expect(keepDialog(page).getByRole('button', { name: 'Mulligan' })).toHaveCount(0);
    await bothDecided(page, 10);
    await expect(handCards(page)).toHaveCount(5);
    await page.waitForTimeout(300);
    await expect(keepDialog(page)).toHaveCount(0);
  });

  test('600 (narrowest board): the dialog fits, the five cards inside it', async ({ page }) => {
    const imgs = await openGame(page, { width: 600, height: 900 });
    const box = (await keepDialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(600);
    const row = (await keepDialog(page).getByTestId('mulligan-hand').boundingBox())!;
    for (const img of await imgs.all()) {
      const r = (await img.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(row.x - 0.5);
      expect(r.x + r.width).toBeLessThanOrEqual(row.x + row.width + 0.5);
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/mulligan-600.png` });
  });

  for (const [w, h] of [
    [667, 375],
    [600, 960],
  ] as const)
    test(`${w}×${h}: the header (and its handle) stays usable while the dialog is open`, async ({
      page,
    }) => {
      await openGame(page, { width: w, height: h });
      if (h < 600) {
        // compact: the handle reveals the bar
        const handle = page.getByTestId('page-bar-handle');
        await handle.click();
        await expect(handle).toHaveAttribute('aria-expanded', 'true');
      }
      await page.getByTestId('rematch-button').click();
      await expect.poll(() => sent(page)).toContainEqual({ rematch: true });
      await expect(keepDialog(page)).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/mulligan-${w}x${h}.png` });
      await keepDialog(page).getByRole('button', { name: 'Keep' }).click();
      await expect.poll(() => sent(page)).toContainEqual({ mulligan: false });
    });
});

test.describe('rock-paper-scissors (ADR-061)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  /** Tamer (seat 1) locked `own`; `amy` whether seat 0 locked too. */
  const locked = (own: 'scissors' | 'stone' | 'paper', amy: boolean): RpsStatus => ({
    ...RPS_OPEN,
    locked: [amy, true],
    own,
  });

  test('seat: the stage before the board; a pick locks; the reveal; then board + mulligan', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat', RPS_OPEN));
    await page.goto(`/game/${GAME_ID}`);
    const stage = page.getByTestId('rps-stage');
    await expect(stage).toBeVisible();
    await expect(page.getByTestId('game-board')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Keep this hand?' })).toHaveCount(0);
    await expect(page.getByTestId('rps-status')).toHaveText('Choose scissors, stone or paper');
    await expect(page.getByTestId('rps-opponent')).toBeVisible();
    await expect(page.getByTestId('rps-opponent').locator('svg')).toHaveCount(2);
    await page.screenshot({ path: `${SHOTS}/rps-pick-1440.png` });

    await page.getByRole('button', { name: 'Stone' }).click();
    await expect.poll(() => sent(page)).toEqual([{ rps: { round: 1, choice: 'stone' } }]);
    await expect(page.getByTestId('rps-status')).toHaveText('Waiting for opponent…');
    for (const name of ['Scissors', 'Stone', 'Paper'])
      await expect(page.getByRole('button', { name })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Stone' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // the room confirms, then the opponent locks in (its move stays hidden)
    await roomRps(page, locked('stone', false));
    await expect(page.getByTestId('rps-opponent-locked')).toHaveCount(0);
    await roomRps(page, locked('stone', true));
    await expect(page.getByTestId('rps-opponent-locked')).toBeVisible();
    await expect(page.getByTestId('rps-opponent-choice')).toHaveCount(0);
    expect(await sent(page)).toHaveLength(1);
    await page.screenshot({ path: `${SHOTS}/rps-waiting-1440.png` });

    // reveal: Amy (seat 0) scissors, Tamer stone → Tamer starts; the burst arrives meanwhile
    await roomRps(page, {
      round: 1,
      locked: [true, true],
      own: 'stone',
      last: { round: 1, picks: ['scissors', 'stone'], winner: 1 },
      startingPlayer: 1,
    });
    await roomStarted(page, 1);
    const theirs = page.getByTestId('rps-opponent-choice');
    await expect(theirs).toHaveAttribute('data-rps', 'scissors');
    await expect(theirs).toHaveAttribute('alt', 'Amy chose Scissors');
    await expect(page.getByTestId('rps-status')).toHaveText('You start');
    // mirrored vertically, own move in the centre, the others gone
    await expect(theirs).toHaveCSS('transform', 'matrix(1, 0, 0, -1, 0, 0)');
    const centre = async (testId: string) => {
      const box = (await page.getByTestId(testId).boundingBox())!;
      return box.x + box.width / 2;
    };
    await expect
      .poll(async () =>
        Math.abs((await centre('rps-choice-stone')) - (await centre('rps-opponent'))),
      )
      .toBeLessThan(2);
    await expect(page.getByTestId('rps-choice-paper')).toHaveCSS('opacity', '0');
    await page.screenshot({ path: `${SHOTS}/rps-reveal-1440.png` });
    // then the board and the mulligan as usual
    await expect(page.getByTestId('game-board')).toBeVisible({ timeout: 4000 });
    await expect(stage).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Keep this hand?' })).toBeVisible();
  });

  test('a tie shows the reveal, then the choice again (round 2)', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat', RPS_OPEN));
    await page.goto(`/game/${GAME_ID}`);
    await page.getByRole('button', { name: 'Paper' }).click();
    await roomRps(page, {
      round: 2,
      locked: [false, false],
      own: null,
      last: { round: 1, picks: ['paper', 'paper'], winner: null },
      startingPlayer: null,
    });
    await expect(page.getByTestId('rps-status')).toHaveText('Draw — again');
    await expect(page.getByTestId('rps-opponent-choice')).toHaveAttribute('data-rps', 'paper');
    await expect(page.getByRole('button', { name: 'Paper' })).toBeDisabled();
    await expect(page.getByTestId('rps-status')).toContainText('Round 2', { timeout: 4000 });
    await expect(page.getByRole('button', { name: 'Scissors' })).toBeEnabled();
    await expect(page.getByTestId('rps-opponent-choice')).toHaveCount(0);
    await page.getByRole('button', { name: 'Scissors' }).click();
    await expect
      .poll(() => sent(page))
      .toEqual([{ rps: { round: 1, choice: 'paper' } }, { rps: { round: 2, choice: 'scissors' } }]);
    await expect(page.getByTestId('game-board')).toHaveCount(0);
  });

  test('reload while locked: the own move and the waiting state come back', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat', locked('paper', false)));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('rps-status')).toHaveText('Waiting for opponent…');
    await expect(page.getByRole('button', { name: 'Paper' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Stone' })).toBeDisabled();
  });

  test('reload after the result: no stage, the board at once', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('game-board')).toBeVisible();
    await expect(page.getByTestId('rps-stage')).toHaveCount(0);
  });

  test('spectator: both seats as dummies with lock marks, then the reveal; no buttons', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('spectator', RPS_OPEN));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('rps-stage')).toBeVisible();
    await expect(page.getByTestId('rps-status')).toHaveText('The players choose who starts…');
    await expect(page.getByRole('button', { name: 'Stone' })).toHaveCount(0);
    await expect(page.getByTestId('rps-bottom')).toBeVisible();
    await roomRps(page, { ...RPS_OPEN, locked: [true, false] });
    await expect(page.getByTestId('rps-bottom-locked')).toBeVisible();
    await expect(page.getByTestId('rps-opponent-locked')).toHaveCount(0);
    await roomRps(page, {
      round: 1,
      locked: [true, true],
      own: null,
      last: { round: 1, picks: ['stone', 'paper'], winner: 1 },
      startingPlayer: 1,
    });
    await roomStarted(page, 1);
    // seat 0 at the bottom (upright), seat 1 on top (mirrored)
    await expect(page.getByTestId('rps-bottom-choice')).toHaveAttribute('data-rps', 'stone');
    await expect(page.getByTestId('rps-opponent-choice')).toHaveAttribute('data-rps', 'paper');
    await expect(page.getByTestId('rps-status')).toHaveText('Bob starts');
    await expect(page.getByTestId('rps-bottom-choice')).toHaveCSS('transform', 'none');
    await expect(page.getByTestId('game-board')).toBeVisible({ timeout: 4000 });
    expect(await sent(page)).toEqual([]);
  });

  test('reduced motion: the result at once, then the board', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat', locked('paper', true)));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('rps-stage')).toBeVisible();
    await roomRps(page, {
      round: 1,
      locked: [true, true],
      own: 'paper',
      last: { round: 1, picks: ['scissors', 'paper'], winner: 0 },
      startingPlayer: 0,
    });
    await roomStarted(page, 0);
    await expect(page.getByTestId('rps-status')).toHaveText('Opponent starts', { timeout: 300 });
    await expect(page.getByTestId('game-board')).toBeVisible({ timeout: 3000 });
  });

  test('biggest tier: 450 px choices and a 450×446 opponent hexagon', async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1440 });
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat', RPS_OPEN));
    await page.goto(`/game/${GAME_ID}`);
    const choice = (await page.getByTestId('rps-choice-stone').boundingBox())!;
    expect(choice.width).toBeCloseTo(450, 0);
    expect(choice.height).toBeCloseTo((450 * 470) / 474, 0);
    const hex = (await page.getByTestId('rps-opponent').boundingBox())!;
    expect(hex.width).toBeCloseTo(450, 0);
    expect(Math.round(hex.height)).toBe(446);
    await page.screenshot({ path: `${SHOTS}/rps-pick-2560.png` });
  });

  for (const vp of [
    { width: 390, height: 844 },
    { width: 667, height: 375 },
  ]) {
    test(`phone ${vp.width}×${vp.height}: everything visible, no horizontal scroll`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await loggedIn(page);
      await installColyseusMock(page, scenario('seat', RPS_OPEN));
      await page.goto(`/game/${GAME_ID}`);
      await expect(page.getByTestId('rps-stage')).toBeVisible();
      const overflow = await page.evaluate<number>(
        'document.documentElement.scrollWidth - window.innerWidth',
      );
      expect(overflow).toBeLessThanOrEqual(0);
      for (const id of ['rps-opponent', 'rps-choice-scissors', 'rps-choice-paper']) {
        const box = (await page.getByTestId(id).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
        expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
      }
      await page.getByRole('button', { name: 'Scissors' }).click();
      await expect(page.getByTestId('rps-status')).toHaveText('Waiting for opponent…');
      await page.screenshot({ path: `${SHOTS}/rps-${vp.width}x${vp.height}.png` });
    });
  }
});

/*
 * Reveal / security-reveal flight and their sounds come from the applied relayed actions (not the
 * click): the actor sees them once on the echo, the opponent and spectators the same, a snapshot
 * (join / reload / resync) replays nothing.
 */
test.describe('reveal flights and sounds from the action stream', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };
  const run = (state: GameState, actions: Action[]) =>
    actions.reduce((st, a) => applyAction(st, a, ctx).state, state);
  /** Both seats decided the mulligan (security came with the start burst), boot over (seq 9). */
  const BOOTED: Action[] = [{ type: 'setBootStage', seat: 0, stage: 3 }] as Action[];
  const booted = () => run(startedGame(main, egg, main, egg), BOOTED);

  function playing(me: 'seat' | 'spectator', state: GameState = booted(), seq = 9): GameScenario {
    const s = scenario(me);
    s.snapshot = { seq, state };
    for (const seat of s.info.seats) seat.mulliganDecided = true;
    return s;
  }

  const played = (page: Page) =>
    page.evaluate(
      () =>
        (globalThis as unknown as { __drasilSfx?: { played: string[] } }).__drasilSfx?.played ?? [],
    );

  async function open(page: Page, s: GameScenario) {
    await loggedIn(page);
    await installColyseusMock(page, s);
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('game-board')).toBeVisible();
    // the room's snapshot applied (actions before it would be dropped)
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              globalThis as unknown as { __drasilGame: { getState(): { seq: number } } }
            ).__drasilGame.getState().seq,
        ),
      )
      .toBe(s.snapshot.seq);
    await expect(page.getByRole('dialog', { name: 'Keep this hand?' })).toHaveCount(0);
  }

  /*
   * UNSUSPEND ALL (human 2026-11-06, divergence #96) follows the relayed state: shown only on the
   * client of the seat whose UNSUSPEND phase it is (with a suspended stack), never for the other
   * seat or a spectator — they keep the invisible placeholder.
   */
  function unsuspendPhase(turn: 0 | 1): GameState {
    let st = booted();
    for (const seat of [0, 1] as const) {
      const uid = st.players[seat].hand[0]!.uid;
      st = run(st, [{ type: 'moveCard', seat, uid, to: { kind: 'newStack' } }] as Action[]);
      const stackId = st.players[seat].battleArea[0]!.id;
      st = run(st, [{ type: 'toggleSuspend', seat, stackId }] as Action[]);
    }
    return { ...st, phase: 'UNSUSPEND', turn };
  }

  for (const [who, turn, shown] of [
    ['seat', 1, true],
    ['seat', 0, false],
    ['spectator', 0, false],
    ['spectator', 1, false],
  ] as const)
    test(`UNSUSPEND ALL: ${who}, seat ${turn}'s unsuspend phase → ${shown ? 'shown' : 'placeholder'}`, async ({
      page,
    }) => {
      await open(page, playing(who, unsuspendPhase(turn)));
      await expect(page.getByTestId('phase')).toContainText('UNSUSPEND');
      await expect(page.getByTestId('unsuspend-all')).toHaveCount(shown ? 1 : 0);
      await expect(page.getByTestId('unsuspend-all-slot')).toHaveCount(shown ? 0 : 1);
    });

  /*
   * PASS TURN (human 2026-11-12, divergence #126): the same slot in every phase but UNSUSPEND, on
   * the own turn only (never the opponent's turn, never a spectator); the click sends `passTurn`,
   * the relayed action hands the turn over and gives the opponent 3 memory unless it already had
   * some. Desktop: the same box as the placeholder.
   */
  const phaseOf = (phase: GameState['phase'], turn: 0 | 1, memory = 0): GameState => ({
    ...booted(),
    phase,
    turn,
    memory,
  });
  const slotBox = async (page: Page, testId: string) => {
    const el = page.locator('[data-cell="breeding"]').getByTestId(testId);
    await expect(el).toHaveCount(1);
    return (await el.boundingBox())!;
  };

  for (const [who, phase, turn, shown] of [
    ['seat', 'DRAW', 1, true],
    ['seat', 'BREEDING', 1, true],
    ['seat', 'MAIN', 1, true],
    ['seat', 'UNSUSPEND', 1, false],
    ['seat', 'MAIN', 0, false],
    ['seat', 'DRAW', 0, false],
    ['spectator', 'MAIN', 1, false],
    ['spectator', 'MAIN', 0, false],
  ] as const)
    test(`PASS TURN: ${who}, seat ${turn}'s ${phase} → ${shown ? 'shown' : 'hidden'}`, async ({
      page,
    }) => {
      await open(page, playing(who, phaseOf(phase, turn)));
      await expect(page.getByTestId('phase')).toContainText(phase);
      await expect(page.getByTestId('pass-turn')).toHaveCount(shown ? 1 : 0);
      if (shown) {
        await expect(page.getByRole('button', { name: 'Pass turn' })).toBeVisible();
        await expect(page.getByTestId('pass-turn')).toHaveText('PASS TURN');
      } else {
        await expect(page.getByTestId('unsuspend-all-slot')).toHaveCount(1);
      }
    });

  test('PASS TURN: same box as the placeholder, one line, grey-blue; nothing else moves', async ({
    page,
  }) => {
    await open(page, playing('seat', phaseOf('MAIN', 0)));
    const slot = await slotBox(page, 'unsuspend-all-slot');
    const phaseBox = (await page.getByTestId('phase').boundingBox())!;
    const breeding = (await page.getByTestId('breeding-area').boundingBox())!;
    // the opponent passes to me: the button takes the placeholder's box exactly
    await roomAction(page, { type: 'passTurn', seat: 0, seq: 10 });
    await expect(page.getByTestId('phase')).toContainText('UNSUSPEND');
    // (the room's automation follows: nothing suspended → DRAW)
    await roomAction(page, { type: 'nextPhase', seat: 1, seq: 11 });
    await expect(page.getByTestId('phase')).toContainText('DRAW');
    const pass = page.getByTestId('pass-turn');
    const box = await slotBox(page, 'pass-turn');
    for (const k of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(box[k] - slot[k]), k).toBeLessThanOrEqual(0.5);
    expect((await page.getByTestId('phase').boundingBox())!).toEqual(phaseBox);
    expect((await page.getByTestId('breeding-area').boundingBox())!).toEqual(breeding);
    // one line (human 2026-11-12), inside the box
    const label = (await pass.getByTestId('pass-turn-label').boundingBox())!;
    await expect(pass.getByTestId('pass-turn-label')).toHaveText('PASS TURN');
    expect(label.height).toBeLessThan(box.height / 2 + 4);
    expect(label.x).toBeGreaterThanOrEqual(box.x);
    expect(label.x + label.width).toBeLessThanOrEqual(box.x + box.width);
    expect(label.y).toBeGreaterThanOrEqual(box.y);
    expect(label.y + label.height).toBeLessThanOrEqual(box.y + box.height);
    // a dim grey-blue (human 2027-01-01; before: goldenrod), the label white
    await expect(pass).toHaveCSS('border-top-color', 'rgba(170, 190, 215, 0.55)');
    await expect(pass).toHaveCSS('color', 'rgb(248, 248, 255)');
    const [bgImage, glow] = await pass.evaluate((el) => {
      const c = (
        globalThis as unknown as {
          getComputedStyle: (e: unknown) => { backgroundImage: string; boxShadow: string };
        }
      ).getComputedStyle(el);
      return [c.backgroundImage, c.boxShadow];
    });
    expect(bgImage).toContain('rgba(170, 190, 215, 0.12)');
    expect(glow).toContain('rgba(140, 170, 210, 0.7)');
    expect(glow).not.toContain('218, 165, 32');
    await page.screenshot({ path: `${SHOTS}/online-pass-turn.png` });
  });

  // (gauge from seat 0's view; I am seat 1: gauge −2 = I have 2, gauge 2 = the opponent has 2)
  for (const [gauge, mine] of [
    [0, -3], // memory 0: the opponent gets 3
    [-2, -3], // memory still on my side: the opponent gets 3
    [2, -2], // already on the opponent's side: kept
  ] as const)
    test(`PASS TURN click: gauge ${gauge} → my memory ${mine}; the turn passes`, async ({
      page,
    }) => {
      await open(page, playing('seat', phaseOf('BREEDING', 1, gauge)));
      const dialog = page.getByTestId('pass-turn-dialog');
      if (mine === -3) {
        // memory not used up (human 2026-11-12): a confirmation first; Cancel sends nothing
        await page.getByTestId('pass-turn').click();
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText(
          "You didn't use all your memory. Do you really want to pass turn?",
        );
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).toBeHidden();
        expect(await sent(page)).not.toContainEqual({ action: { type: 'passTurn', seat: 1 } });
        await page.getByTestId('pass-turn').click();
        await dialog.getByRole('button', { name: 'Pass turn' }).click();
      } else {
        await page.getByTestId('pass-turn').click();
        await expect(dialog).toBeHidden();
      }
      await expect.poll(() => sent(page)).toContainEqual({ action: { type: 'passTurn', seat: 1 } });
      await roomAction(page, { type: 'passTurn', seat: 1, seq: 10 });
      await expect(page.getByTestId('phase')).toHaveAttribute('data-state', 'theirs');
      await expect(page.getByTestId('pass-turn')).toHaveCount(0);
      await expect(page.getByTestId('unsuspend-all-slot')).toHaveCount(1);
      await expect(page.getByRole('button', { name: `Memory ${mine}` })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

  test("opponent's deck reveal and security reveal: same flight, glow and sound as the actor's", async ({
    page,
  }) => {
    await open(page, playing('seat'));
    const flight = page.getByTestId('reveal-flight');
    // Amy (seat 0, the opponent) reveals her top deck card
    await roomAction(page, { type: 'revealFromDeck', seat: 0, position: 'top', seq: 10 });
    await expect(flight).toBeVisible();
    await expect(flight).toHaveAttribute('data-side', 'opp');
    await expect(flight).toHaveAttribute('data-source', 'deck');
    await expect(flight.getByTestId('security-animation')).toHaveCount(0);
    // her sleeve on the back
    await expect(flight.locator('img').first()).toHaveAttribute('src', /default-black/);
    const landed = page.getByTestId('opp-reveal').locator('[data-card-uid]');
    await expect(landed).toHaveCount(1);
    const slot = page.getByTestId('opp-reveal').locator(':scope > div > div');
    await expect(slot).toHaveClass(/invisible/);
    expect(await played(page)).toEqual(['reveal-card']);
    await expect(flight).toHaveCount(0, { timeout: 4000 });
    await expect(slot).not.toHaveClass(/invisible/);
    // then her top security card: the security flight with the APNG around it
    await roomAction(page, { type: 'securityTopToReveal', seat: 0, seq: 11 });
    await expect(flight).toHaveAttribute('data-source', 'security');
    await expect(flight).toHaveAttribute('data-side', 'opp');
    await expect(flight.getByTestId('security-animation')).toBeVisible();
    // the opponent's colouring (red), not the own APNG
    await expect(flight.getByTestId('security-animation')).toHaveAttribute(
      'src',
      '/animations/opponent-security-apng.png',
    );
    // the asset exists and decodes (250², like the own one)
    await expect
      .poll(() =>
        flight
          .getByTestId('security-animation')
          .evaluate((img) => (img as unknown as { naturalWidth: number }).naturalWidth),
      )
      .toBe(250);
    await page.waitForTimeout(1100);
    await page.screenshot({ path: `${SHOTS}/online-opp-security-reveal-1440.png` });
    await expect(flight).toHaveCount(0, { timeout: 4000 });
    await expect(landed).toHaveCount(2);
    expect(await played(page)).toEqual(['reveal-card', 'security-reveal']);
  });

  test('own reveal: nothing on the click, the flight and sound exactly once on the echo', async ({
    page,
  }) => {
    await open(page, playing('seat'));
    const flight = page.getByTestId('reveal-flight');
    await page.getByRole('button', { name: 'Reveal top deck card' }).click();
    await expect
      .poll(async () => JSON.stringify(await sent(page)))
      .toContain('"type":"revealFromDeck"');
    // no prediction: neither the card nor the flight nor the sound before the room echoes it
    await page.waitForTimeout(200);
    await expect(flight).toHaveCount(0);
    await expect(page.getByTestId('reveal')).toHaveCount(0);
    expect(await played(page)).not.toContain('reveal-card');
    await roomAction(page, { type: 'revealFromDeck', seat: 1, position: 'top', seq: 10 });
    await expect(flight).toHaveAttribute('data-side', 'own');
    await expect(flight).toHaveAttribute('data-source', 'deck');
    await expect(flight.locator('img').first()).toHaveAttribute('src', /default-white/);
    await expect(flight).toHaveCount(0, { timeout: 4000 });
    // the same action again (duplicate seq) is ignored
    await roomAction(page, { type: 'revealFromDeck', seat: 1, position: 'top', seq: 10 });
    await page.waitForTimeout(200);
    await expect(flight).toHaveCount(0);
    expect((await played(page)).filter((id) => id === 'reveal-card')).toHaveLength(1);
    await expect(page.getByTestId('reveal').locator('[data-uid]')).toHaveCount(1);
  });

  test('snapshots (join / reload / resync) replay no flight and no sound', async ({ page }) => {
    // the room already holds revealed cards when we join (a reload mid-reveal)
    const revealed = run(booted(), [
      { type: 'revealFromDeck', seat: 0, position: 'top' },
      { type: 'securityTopToReveal', seat: 0 },
    ] as Action[]);
    await open(page, playing('seat', revealed, 11));
    await expect(page.getByTestId('opp-reveal').locator('[data-card-uid]')).toHaveCount(2);
    await page.waitForTimeout(400);
    await expect(page.getByTestId('reveal-flight')).toHaveCount(0);
    expect(await played(page)).toEqual([]);
    // a resync snapshot with one more revealed card: applied silently
    const more = run(revealed, [{ type: 'securityTopToReveal', seat: 0 }] as Action[]);
    await page.evaluate(
      (snap) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSnapshot(s: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSnapshot(snap),
      { seq: 12, state: more },
    );
    await expect(page.getByTestId('opp-reveal').locator('[data-card-uid]')).toHaveCount(3);
    await page.waitForTimeout(400);
    await expect(page.getByTestId('reveal-flight')).toHaveCount(0);
    expect(await played(page)).toEqual([]);
    // and a real reload: the same
    await page.reload();
    await expect(page.getByTestId('opp-reveal').locator('[data-card-uid]')).toHaveCount(2);
    await page.waitForTimeout(400);
    await expect(page.getByTestId('reveal-flight')).toHaveCount(0);
    expect(await played(page)).toEqual([]);
  });

  test("spectator: either seat's reveal flies and sounds, from seat 0's side", async ({ page }) => {
    await open(page, playing('spectator'));
    const flight = page.getByTestId('reveal-flight');
    // seat 1 (Bob, on top) reveals a security card
    await roomAction(page, { type: 'securityTopToReveal', seat: 1, seq: 10 });
    await expect(flight).toHaveAttribute('data-side', 'opp');
    await expect(flight).toHaveAttribute('data-source', 'security');
    await expect(flight.getByTestId('security-animation')).toBeVisible();
    await expect(flight.getByTestId('security-animation')).toHaveAttribute(
      'src',
      '/animations/opponent-security-apng.png',
    );
    await expect(flight).toHaveCount(0, { timeout: 4000 });
    await expect(page.getByTestId('opp-reveal').locator('[data-card-uid]')).toHaveCount(1);
    expect(await played(page)).toEqual(['security-reveal']);
  });

  test('reduced motion: the sound, but no flight', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, playing('seat'));
    await roomAction(page, { type: 'securityTopToReveal', seat: 0, seq: 10 });
    await expect(page.getByTestId('opp-reveal').locator('[data-card-uid]')).toHaveCount(1);
    await page.waitForTimeout(200);
    await expect(page.getByTestId('reveal-flight')).toHaveCount(0);
    expect(await played(page)).toEqual(['security-reveal']);
    // no security slide either
    expect(await page.evaluate<number[]>(slides('opp'))).toEqual([0, 0, 0, 0]);
  });

  const trash = (seat: 0 | 1, uid: string) => ({
    type: 'moveCard',
    seat,
    uid,
    to: { kind: 'pile', zone: 'trash', position: 'top' },
  });

  /** Per security slot of `side`: its running `security-slide` animations (page-side string). */
  const slides = (side: 'own' | 'opp') =>
    `[...document.querySelectorAll('[data-security-zone="${side}"] [data-security-uid]')].map((el) => el.getAnimations().filter((a) => a.id === 'security-slide' && a.playState !== 'finished').length)`;

  test('security slide (human 2026-11-05): from the stream on either side; never from a snapshot', async ({
    page,
  }) => {
    await open(page, playing('seat'));
    const oppTop = () => page.locator('[data-security-zone="opp"] [data-security-uid]').last();
    const before = (await oppTop().boundingBox())!;
    // Amy (the opponent, mirrored: top card at the bottom) reveals her top security card
    await roomAction(page, { type: 'securityTopToReveal', seat: 0, seq: 10 });
    await expect.poll(() => page.evaluate<number[]>(slides('opp'))).toEqual([1, 1, 1, 1]);
    expect(await page.evaluate<number[]>(slides('own'))).toEqual([0, 0, 0, 0, 0]);
    await expect
      .poll(() => page.evaluate<number[]>(slides('opp')), { timeout: 2000 })
      .toEqual([0, 0, 0, 0]);
    // the stack closed down: the new top card ends where the old one stood
    const after = (await oppTop().boundingBox())!;
    expect(Math.abs(after.y + after.height - (before.y + before.height))).toBeLessThanOrEqual(1);
    // she trashes it (one seat reveals at a time), then my top security card, on the echo
    const amyTop = booted().players[0].security[0]!.uid;
    await roomAction(page, { ...trash(0, amyTop), seq: 11 });
    await roomAction(page, { type: 'securityTopToReveal', seat: 1, seq: 12 });
    await expect.poll(() => page.evaluate<number[]>(slides('own'))).toEqual([1, 1, 1, 1]);
    // a resync snapshot with one security card less on each side: no slide
    await expect
      .poll(() => page.evaluate<number[]>(slides('own')), { timeout: 2000 })
      .toEqual([0, 0, 0, 0]);
    const start = booted();
    const fewer = {
      ...start,
      players: start.players.map((p) => ({
        ...p,
        hand: [...p.hand, ...p.security.slice(0, 2)],
        security: p.security.slice(2),
      })),
    };
    await page.evaluate(
      (snap) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSnapshot(s: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSnapshot(snap),
      { seq: 13, state: fewer },
    );
    await expect(page.getByTestId('opp-security-count')).toHaveText('3');
    await expect(page.getByTestId('security-count')).toHaveText('3');
    expect(await page.evaluate<number[]>(slides('opp'))).toEqual([0, 0, 0]);
    expect(await page.evaluate<number[]>(slides('own'))).toEqual([0, 0, 0]);
  });

  /** The running draw / hatch flights (page-side string: no DOM lib). */
  const FLIGHTS = `[...document.querySelectorAll('[data-testid="card-flight"]')].map((el) => ({ kind: el.dataset.kind, side: el.dataset.side, flip: el.dataset.flip, srcs: [...el.querySelectorAll('img')].map((i) => i.getAttribute('src')) }))`;
  type Flight = { kind: string; side: string; flip: string; srcs: string[] };
  const flights = (page: Page) => page.evaluate<Flight[]>(FLIGHTS);

  test("draw / hatch flights (human 2026-11-05): own draw flips on the echo, the opponent's stays face down, hatches flip for both", async ({
    page,
  }) => {
    await open(page, playing('seat'));
    // Amy (the opponent) draws: her sleeve slides into her hand, no flip, no face anywhere
    await roomAction(page, { type: 'draw', seat: 0, seq: 10 });
    await expect.poll(() => flights(page)).toHaveLength(1);
    const [opp] = await flights(page);
    expect(opp).toMatchObject({ kind: 'draw', side: 'opp', flip: 'false' });
    expect(opp!.srcs).toEqual([expect.stringMatching(/default-black/)]);
    await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
    // my draw: nothing on the click, the flight on the echo, sleeve → face
    await page.getByTestId('deck').click();
    await page.waitForTimeout(200);
    expect(await flights(page)).toHaveLength(0);
    await roomAction(page, { type: 'draw', seat: 1, seq: 11 });
    await expect.poll(() => flights(page)).toHaveLength(1);
    const [own] = await flights(page);
    expect(own).toMatchObject({ kind: 'draw', side: 'own', flip: 'true' });
    expect(own!.srcs[0]).toMatch(/default-white/);
    expect(own!.srcs[1]).not.toMatch(/sleeves/);
    await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
    // Amy hatches: her egg slides up into her breeding area and flips face up (for me too)
    await roomAction(page, { type: 'hatch', seat: 0, seq: 12 });
    await expect.poll(() => flights(page)).toHaveLength(1);
    const [hatch] = await flights(page);
    expect(hatch).toMatchObject({ kind: 'hatch', side: 'opp', flip: 'true' });
    expect(hatch!.srcs[0]).toMatch(/koromon/);
    await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
    // a resync snapshot with drawn and hatched cards: no flight
    const more = run(booted(), [
      { type: 'draw', seat: 0 },
      { type: 'draw', seat: 1, count: 2 },
      { type: 'hatch', seat: 0 },
      { type: 'hatch', seat: 1 },
    ] as Action[]);
    await page.evaluate(
      (snap) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSnapshot(s: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSnapshot(snap),
      { seq: 20, state: more },
    );
    await expect(page.getByTestId('opp-breeding').getByTestId('opp-stack')).toHaveCount(1);
    await page.waitForTimeout(100);
    expect(await flights(page)).toHaveLength(0);
  });

  test("draw / hatch flights: spectators see both seats' draws face down; reduced motion: none", async ({
    page,
  }) => {
    await open(page, playing('spectator'));
    await roomAction(page, { type: 'draw', seat: 0, seq: 10 });
    await expect.poll(() => flights(page)).toHaveLength(1);
    expect((await flights(page))[0]).toMatchObject({ kind: 'draw', side: 'own', flip: 'false' });
    await roomAction(page, { type: 'draw', seat: 1, seq: 11 });
    await expect
      .poll(() => flights(page))
      .toContainEqual(expect.objectContaining({ side: 'opp', flip: 'false' }));
    for (const f of await flights(page)) for (const src of f.srcs) expect(src).toMatch(/sleeves/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
    await roomAction(page, { type: 'draw', seat: 1, seq: 12 });
    await roomAction(page, { type: 'hatch', seat: 1, seq: 13 });
    await expect(page.getByTestId('opp-breeding').getByTestId('opp-stack')).toHaveCount(1);
    await page.waitForTimeout(100);
    expect(await flights(page)).toHaveLength(0);
  });

  test('security slide: spectators see it from the stream', async ({ page }) => {
    await open(page, playing('spectator'));
    await roomAction(page, { type: 'securityTopToReveal', seat: 1, seq: 10 });
    await expect.poll(() => page.evaluate<number[]>(slides('opp'))).toEqual([1, 1, 1, 1]);
    await roomAction(page, { ...trash(1, booted().players[1].security[0]!.uid), seq: 11 });
    await roomAction(page, { type: 'securityTopToReveal', seat: 0, seq: 12 });
    await expect.poll(() => page.evaluate<number[]>(slides('own'))).toEqual([1, 1, 1, 1]);
  });

  /** The computed animation name of the first element matching `selector`. */
  const animationOf = (page: Page, selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate(
        (el) =>
          (
            globalThis as unknown as { getComputedStyle(e: unknown): { animationName: string } }
          ).getComputedStyle(el).animationName,
      );

  test('snapshot indicators and highlights appear static; live ones animate', async ({ page }) => {
    // Seat 1 (me) trashed a card and targeted it; an attack indicator from my hand to Amy's trash.
    const base = run(booted(), [{ type: 'deckTopToTrash', seat: 1 }] as Action[]);
    const trashed = base.players[1].trash[0]!.uid;
    const from = base.players[1].hand[0]!.uid;
    const state = run(base, [
      { type: 'addHighlight', seat: 1, cardId: trashed, kind: 'target' },
      {
        type: 'addIndicator',
        seat: 1,
        id: 'i1',
        fromCardId: from,
        toCardId: 'zone:0:trash',
        kind: 'attack',
      },
    ] as Action[]);
    const check = async () => {
      await expect(page.locator('g[data-indicator="i1"]')).toHaveAttribute('data-settled', 'true');
      expect(await animationOf(page, 'g[data-indicator="i1"] .indicator-meteor')).toBe('none');
      await expect(page.locator('[data-aimed="attack"]')).toHaveAttribute('data-aim-settled', '');
      expect(await animationOf(page, '[data-aimed="attack"]')).toBe('none');
      const glow = page.locator('.trash-pile[data-highlight="target"]');
      await expect(glow).toHaveAttribute('data-settled', '');
      expect(await animationOf(page, '.trash-pile[data-highlight="target"]')).toBe('none');
    };
    await open(page, playing('seat', state, 12));
    await check();
    // a live indicator (another target) runs its meteor and pulse
    await roomAction(page, {
      type: 'addIndicator',
      seat: 1,
      id: 'i2',
      fromCardId: base.players[1].hand[1]!.uid,
      toCardId: 'zone:0:security',
      kind: 'effect',
      seq: 13,
    });
    await expect(page.locator('g[data-indicator="i2"]')).not.toHaveAttribute('data-settled', /.*/);
    expect(await animationOf(page, 'g[data-indicator="i2"] .indicator-meteor')).toBe(
      'indicator-meteor',
    );
    await expect(page.locator('[data-aimed="effect"]')).not.toHaveAttribute(
      'data-aim-settled',
      /.*/,
    );
    expect(await animationOf(page, '[data-aimed="effect"]')).toBe('aimed-pulse');
    // the snapshot one stays static
    await expect(page.locator('g[data-indicator="i1"]')).toHaveAttribute('data-settled', 'true');
    // a live re-target of the same card glows again
    await roomAction(page, {
      type: 'addHighlight',
      seat: 1,
      cardId: trashed,
      kind: 'target',
      seq: 14,
    });
    const glow = page.locator('.trash-pile[data-highlight="target"]');
    await expect(glow).not.toHaveAttribute('data-settled', /.*/);
    expect(await animationOf(page, '.trash-pile[data-highlight="target"]')).toBe('board-highlight');
    // a reload: the room's snapshot again, nothing replays
    await page.reload();
    await expect(page.getByTestId('game-board')).toBeVisible();
    await check();
  });
});

/*
 * Log and chat history (ADR-060 revision 2026-11-04): every room snapshot carries the room's log
 * lines and chat messages; the client replaces its log / chat with them, so a reload, a late join
 * or a resync shows the full history exactly once.
 */
test.describe('log and chat history from the room snapshot', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };
  const run = (state: GameState, actions: Action[]) =>
    actions.reduce((st, a) => applyAction(st, a, ctx).state, state);
  const booted = () =>
    run(startedGame(main, egg, main, egg), [
      { type: 'setBootStage', seat: 0, stage: 3 },
      { type: 'setMemory', seat: 0, value: 3 },
    ] as Action[]);
  const LOG = [{ seq: 10, entry: { kind: 'memory', from: 0, to: 3, seat: 0 } }];
  const CHAT = [
    { id: 'c1', seat: 0, text: 'hi from Amy', at: Date.UTC(2026, 10, 4, 12, 0) },
    { id: 'c2', seat: 1, text: 'hello Amy', at: Date.UTC(2026, 10, 4, 12, 1) },
  ];

  function withHistory(me: 'seat' | 'spectator'): GameScenario {
    const s = scenario(me);
    s.snapshot = { seq: 10, state: booted(), log: LOG, chat: CHAT } as GameScenario['snapshot'];
    for (const seat of s.info.seats) seat.mulliganDecided = true;
    return s;
  }

  const logEntries = (page: Page) =>
    page.getByRole('log', { name: 'Game log' }).getByTestId('log-entry');
  const messages = (page: Page) => page.getByTestId('chat-message');
  const handlers = (page: Page, run: string, arg: unknown) =>
    page.evaluate(
      ({ run, arg }) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: Record<string, (x: unknown) => void> };
          }
        ).__drasilGameRoom.handlers[run]!(arg),
      { run, arg },
    );

  test('reload keeps the log and chat; live lines append; a resync adds no duplicates', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, withHistory('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(logEntries(page)).toHaveCount(1);
    await expect(logEntries(page).first()).toHaveAttribute('data-kind', 'memory');
    await expect(messages(page)).toHaveText([/hi from Amy/, /hello Amy/]);
    // live: one action line, one message
    await roomAction(page, { type: 'setMemory', seat: 0, value: 5, seq: 11 });
    await handlers(page, 'onChat', { id: 'c3', seat: 0, text: 'gl hf', at: Date.now() });
    await expect(logEntries(page)).toHaveCount(2);
    await expect(messages(page)).toHaveCount(3);
    // resync: the room's snapshot holds the same history → nothing doubles
    const state = run(booted(), [{ type: 'setMemory', seat: 0, value: 5 }] as Action[]);
    await handlers(page, 'onSnapshot', {
      seq: 11,
      state,
      log: [...LOG, { seq: 11, entry: { kind: 'memory', from: 3, to: 5, seat: 0 } }],
      chat: [...CHAT, { id: 'c3', seat: 0, text: 'gl hf', at: Date.now() }],
    });
    await page.waitForTimeout(200);
    await expect(logEntries(page)).toHaveCount(2);
    await expect(messages(page)).toHaveCount(3);
    // a reload: the room's history again, once
    await page.reload();
    await expect(page.getByTestId('game-board')).toBeVisible();
    await expect(logEntries(page)).toHaveCount(1);
    await expect(messages(page)).toHaveText([/hi from Amy/, /hello Amy/]);
    await page.waitForTimeout(300); // the adapter's second (idempotent) snapshot changes nothing
    await expect(logEntries(page)).toHaveCount(1);
    await expect(messages(page)).toHaveCount(2);
  });

  test('mulligan "no": a room-made line, once for the decider, the opponent and spectators; kept on reload', async ({
    page,
  }) => {
    const keep = (seat: 0 | 1) => ({
      seq: 8,
      entry: { kind: 'mulligan', taken: false, seat },
    });
    const mulliganLines = () => logEntries(page).and(page.locator('[data-kind="mulligan"]'));
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    const dialog = page.getByRole('dialog', { name: 'Keep this hand?' });
    await dialog.getByRole('button', { name: 'Keep' }).click();
    await expect.poll(() => sent(page)).toContainEqual({ mulligan: false });
    // no local line any more: it comes from the room
    await page.waitForTimeout(200);
    await expect(mulliganLines()).toHaveCount(0);
    await handlers(page, 'onLog', keep(1));
    await expect(mulliganLines()).toHaveCount(1);
    // the opponent's "Keep" shows as well
    await handlers(page, 'onLog', keep(0));
    await expect(mulliganLines()).toHaveCount(2);
  });

  test('mulligan "no" lines: spectators see them; the history keeps them once', async ({
    page,
  }) => {
    const s = scenario('spectator');
    s.snapshot = {
      ...s.snapshot,
      log: [{ seq: 8, entry: { kind: 'mulligan', taken: false, seat: 1 } }],
      chat: [],
    } as GameScenario['snapshot'];
    const mulliganLines = () => logEntries(page).and(page.locator('[data-kind="mulligan"]'));
    await loggedIn(page);
    await installColyseusMock(page, s);
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    await expect(mulliganLines()).toHaveCount(1);
    await handlers(page, 'onLog', { seq: 8, entry: { kind: 'mulligan', taken: false, seat: 0 } });
    await expect(mulliganLines()).toHaveCount(2);
    // reload: the room's history (here: the one line it held at join), once
    await page.reload();
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    await expect(mulliganLines()).toHaveCount(1);
    await page.waitForTimeout(300);
    await expect(mulliganLines()).toHaveCount(1);
  });

  test('a late spectator sees the same log and chat (read-only)', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, withHistory('spectator'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    await expect(logEntries(page)).toHaveCount(1);
    await expect(messages(page)).toHaveText([/hi from Amy/, /hello Amy/]);
    await expect(page.getByRole('textbox', { name: 'Chat message' })).toBeDisabled();
  });
});
