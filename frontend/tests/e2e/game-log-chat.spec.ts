import { expect, test, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Game log + chat (divergence #67, ADR-045): side columns per width, pull tabs, structured log
 * with hoverable card references, chat echo, compact bottom sheets. Screenshots `c-*.png`.
 */

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => {
    (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a);
  }, action);

const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

/** One named (hand → battle area), one draw, one hidden (hand → deck bottom), one memory entry. */
async function seedLog(page: Page) {
  const s = await state(page);
  const [a, b] = s.hand;
  await send(page, { type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } });
  await send(page, { type: 'draw', seat: 0 });
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: b!.uid,
    to: { kind: 'pile', zone: 'deck', position: 'bottom' },
  });
  await send(page, { type: 'setMemory', seat: 0, value: -2 });
  return { named: a!, hidden: b! };
}

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

/** Panel wrapper width (0 when collapsed, panel + 12 px gap when open). */
const width = async (page: Page, testId: string) => Math.round((await box(page, testId)).width);
const tabOf = (page: Page, side: 'details' | 'comms') => page.getByTestId(`${side}-side-tab`);
/** Waits for the width animation to settle on the open / closed size. */
async function expectOpen(page: Page, side: 'details' | 'comms', open: boolean) {
  await expect(tabOf(page, side)).toHaveAttribute('aria-expanded', String(open));
  await expect
    .poll(async () => {
      const a = await width(page, `${side}-side`);
      await page.waitForTimeout(80);
      const b = await width(page, `${side}-side`);
      return a === b && (open ? a > 150 : a === 0);
    })
    .toBe(true);
}

const gameLog = (page: Page) => page.getByRole('log', { name: 'Game log' });
const detailsImg = (page: Page) =>
  page
    .getByRole('complementary', { name: 'Card details' })
    .getByTestId('details-image-box')
    .getByRole('img');

test.describe('desktop 1920×1080: both columns open by default', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loggedIn(page);
    await startGame(page);
  });

  test('full visible log (ADR-084): suspend / unsuspend lines with a dim HH:MM time', async ({
    page,
  }) => {
    const s = await state(page);
    await send(page, { type: 'moveCard', seat: 0, uid: s.hand[0]!.uid, to: { kind: 'newStack' } });
    await expect.poll(async () => (await state(page)).battleArea.length).toBe(1);
    const stackId = (await state(page)).battleArea[0]!.id;
    await send(page, { type: 'toggleSuspend', seat: 0, stackId });
    const line = gameLog(page).locator('[data-testid="log-entry"][data-kind="suspend"]');
    await expect(line).toHaveCount(1);
    await expect(line).toContainText('at Battle Area ➟ Suspend');
    const time = line.getByTestId('log-time');
    await expect(time).toHaveText(/^\d{2}:\d{2}$/);
    await expect(time).toHaveAttribute('title', /^\d{2}:\d{2}:\d{2}$/);
    await expect(time).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
    await send(page, { type: 'toggleSuspend', seat: 0, stackId });
    await expect(line.last()).toContainText('➟ Unsuspend');
    // the game start lines are there too, each with its time; setup and the security / starting
    // hand deals stay silent (human revision 2026-11-11)
    await expect(gameLog(page).locator('[data-kind="startingPlayer"]')).toHaveCount(1);
    await expect(gameLog(page).locator('[data-kind="deckReady"]')).toHaveCount(0);
    const entries = gameLog(page).getByTestId('log-entry');
    await expect(entries.getByTestId('log-time')).toHaveCount(await entries.count());
    await page.getByTestId('comms-window').screenshot({ path: `${SHOTS}/c-full-log-suspend.png` });
  });

  test('details left, log + chat right, tabs attached; the board between them', async ({
    page,
  }) => {
    await seedLog(page);
    await expectOpen(page, 'details', true);
    await expectOpen(page, 'comms', true);
    const details = await box(page, 'details-side');
    const comms = await box(page, 'comms-side');
    const board = await box(page, 'game-board');
    expect(details.x + details.width).toBeLessThanOrEqual(board.x + 1);
    expect(comms.x).toBeGreaterThanOrEqual(board.x + board.width - 1);
    // log / chat column: 2.5 × the 90 px card = 225 px + 12 px gap
    expect(Math.round(comms.width)).toBe(237);
    expect(board.width).toBeGreaterThanOrEqual(1250);
    // each tab touches its panel's inner edge
    const aside = (await page.getByRole('complementary', { name: 'Card details' }).boundingBox())!;
    const dt = (await tabOf(page, 'details').boundingBox())!;
    expect(Math.abs(dt.x - (aside.x + aside.width))).toBeLessThanOrEqual(1);
    const window = (await page.getByTestId('comms-window').boundingBox())!;
    const ct = (await tabOf(page, 'comms').boundingBox())!;
    expect(Math.abs(ct.x + ct.width - window.x)).toBeLessThanOrEqual(1);
    const log = gameLog(page);
    await expect(log).toContainText('Hand ➟ Battle Area');
    await expect(log).toContainText('Draw Card');
    await expect(log).toContainText('Hand ➟ Deck Bottom');
    await expect(log).toContainText('Memory 0 ➟ -2');
    // newest at the bottom
    await expect(page.getByTestId('log-entry').last()).toHaveAttribute('data-kind', 'memory');
    await page.screenshot({ path: `${SHOTS}/d-1920x1080-both-open.png` });
    await page.screenshot({
      path: `${SHOTS}/d-tab-attached.png`,
      clip: { x: ct.x - 60, y: ct.y - 40, width: 140, height: ct.height + 80 },
    });
  });

  test('both tabs collapse their columns: the board takes the width; remembered on reload', async ({
    page,
  }) => {
    const before = (await box(page, 'game-board')).width;
    await tabOf(page, 'details').click();
    await tabOf(page, 'comms').click();
    await expectOpen(page, 'details', false);
    await expectOpen(page, 'comms', false);
    const board = await box(page, 'game-board');
    // both columns: (3.75 + 2.5) × the 90 px card + 2 × 12 px gap = 586.5 px
    expect(board.width).toBeGreaterThan(before + 585);
    // collapsed tabs sit at the screen edges
    const dt = (await tabOf(page, 'details').boundingBox())!;
    const ct = (await tabOf(page, 'comms').boundingBox())!;
    expect(dt.x).toBeGreaterThanOrEqual(0);
    expect(dt.x).toBeLessThanOrEqual(8);
    expect(ct.x + ct.width).toBeGreaterThanOrEqual(1912);
    expect(ct.x + ct.width).toBeLessThanOrEqual(1920);
    await expect(page.getByRole('log', { name: 'Game log' })).toBeHidden();
    await page.screenshot({ path: `${SHOTS}/d-1920x1080-both-closed.png` });
    // Escape does nothing to a pushed column
    await page.keyboard.press('Escape');
    await expectOpen(page, 'comms', false);
    // a manual choice wins over the width default
    await page.reload();
    await expectOpen(page, 'details', false);
    await expectOpen(page, 'comms', false);
  });

  test('log card reference: hover shows the preview and the details, click selects', async ({
    page,
  }) => {
    const { named } = await seedLog(page);
    const ref = gameLog(page).locator(`[data-log-card="${named.cardId}"]`).first();
    const name = (await ref.textContent())!;
    const preview = page.getByTestId('log-card-preview');
    await expect(preview).toHaveAttribute('data-visible', 'false');
    await ref.hover();
    await expect(preview).toHaveAttribute('data-visible', 'true');
    await expect(preview.locator('img')).toHaveAttribute('src', new RegExp(named.cardId));
    await expect(detailsImg(page)).toHaveAttribute('alt', name);
    // the preview follows the pointer, 18 px right of and below it
    const r = (await ref.boundingBox())!;
    await page.mouse.move(r.x + 4, r.y + 4);
    await expect
      .poll(async () => {
        const p = (await preview.boundingBox())!;
        return [Math.round(p.x), Math.round(p.y)];
      })
      .toEqual([Math.round(r.x + 4 + 18), Math.round(r.y + 4 + 18)]);
    await page.screenshot({ path: `${SHOTS}/c-log-hover-preview.png` });
    // leaving clears the hover: nothing selected → empty details
    await page.mouse.move(960, 30);
    await expect(preview).toHaveAttribute('data-visible', 'false');
    await expect(detailsImg(page)).toHaveCount(0);
    // click selects: the details keep the card after the pointer left
    await ref.click();
    await page.mouse.move(960, 30);
    await expect(detailsImg(page)).toHaveAttribute('alt', name);
  });

  test("hidden cards: own ones shown with the hidden marker, the opponent's stay ❔", async ({
    page,
  }) => {
    const { hidden } = await seedLog(page);
    const log = gameLog(page);
    const own = log.getByTestId('log-entry').filter({ hasText: 'Hand ➟ Deck Bottom' });
    const ref = own.locator(`[data-log-card="${hidden.cardId}"]`);
    await expect(ref).toHaveAttribute('data-hidden', 'true');
    await expect(ref).toHaveAttribute('title', 'Hidden from your opponent');
    await ref.hover();
    await expect(page.getByTestId('log-card-preview')).toHaveAttribute('data-visible', 'true');
    await page.mouse.move(960, 30);
    // the solo opponent moves a hand card to its deck bottom (face down before and after)
    const opp = await page.evaluate(() => {
      const g = (globalThis as unknown as { __drasilGame: Record<string, any> }).__drasilGame;
      const card = g.getState().game.players[1].hand[0];
      g.relay.commit({
        type: 'moveCard',
        seat: 1,
        uid: card.uid,
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      });
      return { uid: card.uid as string, cardId: card.cardId as string };
    });
    const theirs = log
      .getByTestId('log-entry')
      .filter({ hasText: 'Hand ➟ Deck Bottom' })
      .and(log.locator('[data-mine="false"]'));
    await expect(theirs.getByTestId('log-card-hidden')).toBeVisible();
    await expect(theirs.locator('[data-log-card]')).toHaveCount(0);
    expect(await theirs.innerHTML()).not.toContain(opp.cardId);
    expect(await theirs.innerHTML()).not.toContain(opp.uid);
    await theirs.getByTestId('log-card-hidden').hover();
    await expect(page.getByTestId('log-card-preview')).toHaveAttribute('data-visible', 'false');
    await expect(detailsImg(page)).toHaveCount(0);
    // the draw names no card at all
    const draw = log.getByTestId('log-entry').filter({ hasText: 'Draw Card' });
    await expect(draw.locator('[data-log-card]')).toHaveCount(0);
  });

  test('chat: Enter sends and echoes as mine, Shift+Enter adds a line, empty cannot be sent', async ({
    page,
  }) => {
    const input = page.getByRole('textbox', { name: 'Chat message' });
    const sendButton = page.getByRole('button', { name: 'Send message' });
    await expect(sendButton).toBeDisabled();
    await input.fill('   ');
    await input.press('Enter');
    await expect(page.getByTestId('chat-message')).toHaveCount(0);
    await input.fill('good game');
    await input.press('Shift+Enter');
    await input.pressSequentially('well played');
    await input.press('Enter');
    const message = page.getByTestId('chat-message');
    await expect(message).toHaveCount(1);
    await expect(message).toHaveAttribute('data-mine', 'true');
    await expect(message).toContainText('You');
    await expect(message.locator('span').last()).toHaveText('good game\nwell played');
    await expect(input).toHaveValue('');
    // the button sends too; at most 500 characters
    await input.fill('x'.repeat(600));
    await expect(input).toHaveValue('x'.repeat(500));
    await sendButton.click();
    await expect(message).toHaveCount(2);
    await page.getByTestId('comms-window').screenshot({ path: `${SHOTS}/c-1920x1080-chat.png` });
  });

  test('log / chat split is kept apart from the card details split', async ({ page }) => {
    const before = await page.evaluate(() => localStorage.getItem('drasil.cardDetailsSplit'));
    const sep = page.getByRole('separator', { name: 'Resize log and chat' });
    await sep.focus();
    for (let i = 0; i < 5; i++) await sep.press('ArrowUp');
    await expect(sep).toHaveAttribute('aria-valuenow', '40');
    expect(await page.evaluate(() => localStorage.getItem('drasil.logChatSplit'))).toBe('40');
    expect(await page.evaluate(() => localStorage.getItem('drasil.cardDetailsSplit'))).toBe(before);
    await page.reload();
    await expect(page.getByRole('separator', { name: 'Resize log and chat' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
  });

  test('log follows new entries unless scrolled up', async ({ page }) => {
    const s = await state(page);
    for (let i = 0; i < 30; i++)
      await send(page, { type: 'setMemory', seat: 0, value: (i % 5) - 2 });
    const scroller = gameLog(page);
    const atBottom = () =>
      scroller.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
    await expect.poll(atBottom).toBe(true);
    await scroller.evaluate((el) => el.scrollTo({ top: 0 }));
    await page.waitForTimeout(100); // the scroll event lands first
    await send(page, { type: 'draw', seat: 0 });
    await page.waitForTimeout(100);
    expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0);
    await scroller.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await page.waitForTimeout(100);
    await send(page, { type: 'moveCard', seat: 0, uid: s.hand[0]!.uid, to: { kind: 'newStack' } });
    await expect.poll(atBottom).toBe(true);
  });
});

for (const [w, h] of [[1600, 900]] as const)
  test(`${w}×${h}: defaults details open / log closed; tabs push; both open still fits`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await startGame(page);
    await seedLog(page);
    await expectOpen(page, 'details', true);
    await expectOpen(page, 'comms', false);
    // the collapsed log tab sticks out of the right edge into the board at the memory bar's row
    const tab = tabOf(page, 'comms');
    const t = (await tab.boundingBox())!;
    const row = (await page.getByTestId('board-controls').boundingBox())!;
    const board = await box(page, 'game-board');
    expect(t.x + t.width).toBeGreaterThanOrEqual(w - 8);
    expect(t.x).toBeLessThan(board.x + board.width);
    expect(Math.abs(t.y + t.height / 2 - (row.y + row.height / 2))).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/d-${w}x${h}-defaults.png` });
    // open: the board gets narrower by the column, nothing overlays it
    await tab.click();
    await expectOpen(page, 'comms', true);
    const after = await box(page, 'game-board');
    const comms = await box(page, 'comms-side');
    expect(Math.round(board.width - after.width)).toBe(Math.round(comms.width));
    expect(after.x + after.width).toBeLessThanOrEqual(comms.x + 1);
    await expect(gameLog(page)).toBeVisible();
    // both open: no horizontal scroll, 5 hand cards side by side inside the hand cell
    expect(await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth')).toBe(
      0,
    );
    const hand = (await page.getByTestId('hand').boundingBox())!;
    const cards = await page
      .getByTestId('hand')
      .locator(':scope > [data-uid] img')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (const c of cards) {
      expect(c.left).toBeGreaterThanOrEqual(hand.x - 0.5);
      expect(c.right).toBeLessThanOrEqual(hand.x + hand.width + 0.5);
    }
    expect((await page.locator('[data-cell="battle"]').boundingBox())!.width).toBeGreaterThan(300);
    await page.screenshot({ path: `${SHOTS}/d-${w}x${h}-both-open.png` });
    // closing gives the width back
    await tab.click();
    await expectOpen(page, 'comms', false);
    expect(Math.round((await box(page, 'game-board')).width)).toBe(Math.round(board.width));
  });

/** Clicks the last own hand card. */
async function clickHandCard(page: Page) {
  const c = (await page.getByTestId('hand').locator(':scope > [data-uid]').last().boundingBox())!;
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
}

test('1024×768: both closed, the details forced (no tab); a card click opens the dialog', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await loggedIn(page);
  await startGame(page);
  await expectOpen(page, 'comms', false);
  await expect(page.getByTestId('details-side')).toHaveAttribute('data-open', 'false');
  await expect(tabOf(page, 'details')).toHaveCount(0);
  await clickHandCard(page);
  await expect(page.getByTestId('dialog-details-box')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dialog-details-box')).toHaveCount(0);
});

test.describe('card details forced hidden below 1180 px (+ log / chat width while open)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await loggedIn(page);
    await startGame(page);
  });

  const forced = async (page: Page) => {
    await expect(page.getByTestId('details-side')).toHaveAttribute('data-open', 'false');
    await expect(tabOf(page, 'details')).toHaveCount(0);
  };

  test('log / chat closed: 1180 has a tab and opens, 1179 forced with the dialog on tap', async ({
    page,
  }) => {
    await expectOpen(page, 'details', true);
    await expectOpen(page, 'comms', false);
    // 1180–1279: the width default is still closed (1280 px default), but the tab is there
    await page.setViewportSize({ width: 1180, height: 900 });
    await expectOpen(page, 'details', false);
    await tabOf(page, 'details').click();
    await expectOpen(page, 'details', true);
    await page.setViewportSize({ width: 1179, height: 900 });
    await forced(page);
    await expect(tabOf(page, 'comms')).toBeVisible();
    await clickHandCard(page);
    await expect(page.getByTestId('dialog-details-box')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dialog-details-box')).toHaveCount(0);
    await page.setViewportSize({ width: 1180, height: 900 });
    await expectOpen(page, 'details', true);
    await clickHandCard(page);
    await page.mouse.move(600, 30);
    await expect(detailsImg(page)).toBeVisible();
    await expect(page.getByTestId('dialog-details-box')).toHaveCount(0);
  });

  test('log / chat open: the threshold moves up by its width (1180 + 2.5 × 81 = 1382.5 px), closing it lifts the force', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1412, height: 900 });
    await tabOf(page, 'comms').click();
    await expectOpen(page, 'comms', true);
    // 2.5 × the 81 px card (≤ 953 px high) = 202.5 px, + 12 px gap
    expect(Math.round((await box(page, 'comms-side')).width)).toBe(215);
    await expectOpen(page, 'details', true);
    await page.setViewportSize({ width: 1390, height: 900 });
    await expectOpen(page, 'details', true);
    // 1383 ≥ 1382.5: still open; 1382 < 1382.5: forced
    await page.setViewportSize({ width: 1383, height: 900 });
    await expectOpen(page, 'details', true);
    await page.setViewportSize({ width: 1382, height: 900 });
    await forced(page);
    await clickHandCard(page);
    await expect(page.getByTestId('dialog-details-box')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1412, height: 900 });
    await expectOpen(page, 'details', true);
    // at 1300 px only while log / chat is open
    await page.setViewportSize({ width: 1300, height: 900 });
    await forced(page);
    await tabOf(page, 'comms').click();
    await expectOpen(page, 'comms', false);
    await expectOpen(page, 'details', true);
  });

  test('the remembered manual choice survives the force and applies again when wider', async ({
    page,
  }) => {
    await expectOpen(page, 'details', true);
    await tabOf(page, 'details').click();
    await expectOpen(page, 'details', false);
    await tabOf(page, 'details').click();
    await expectOpen(page, 'details', true);
    const stored = () => page.evaluate(() => localStorage.getItem('drasil.sidePanel.details'));
    expect(await stored()).toBe('open');
    await page.setViewportSize({ width: 1100, height: 900 });
    await forced(page);
    expect(await stored()).toBe('open');
    await page.setViewportSize({ width: 1200, height: 900 });
    await expectOpen(page, 'details', true);
    // a manual "closed" is kept the same way
    await tabOf(page, 'details').click();
    await expectOpen(page, 'details', false);
    await page.setViewportSize({ width: 1100, height: 900 });
    await forced(page);
    await page.setViewportSize({ width: 1920, height: 900 });
    await expectOpen(page, 'details', false);
    expect(await stored()).toBe('closed');
  });

  for (const [w, h, comms] of [
    [1180, 720, false],
    [1412, 800, true],
  ] as const)
    test(`${w}×${h}: the board still fits with the details docked${comms ? ' and log / chat open' : ''}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await seedLog(page);
      if (comms) await tabOf(page, 'comms').click();
      await expectOpen(page, 'comms', comms);
      if ((await tabOf(page, 'details').getAttribute('aria-expanded')) !== 'true')
        await tabOf(page, 'details').click();
      await expectOpen(page, 'details', true);
      expect(await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth')).toBe(
        0,
      );
      expect(
        await page.evaluate<number>('document.documentElement.scrollHeight - innerHeight'),
      ).toBe(0);
      const details = await box(page, 'details-side');
      const board = await box(page, 'game-board');
      expect(details.x + details.width).toBeLessThanOrEqual(board.x + 1);
      if (comms)
        expect((await box(page, 'comms-side')).x).toBeGreaterThanOrEqual(board.x + board.width - 1);
      const hand = (await page.getByTestId('hand').boundingBox())!;
      const cards = await page
        .getByTestId('hand')
        .locator(':scope > [data-uid] img')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
      for (const c of cards) {
        expect(c.left).toBeGreaterThanOrEqual(hand.x - 0.5);
        expect(c.right).toBeLessThanOrEqual(hand.x + hand.width + 0.5);
      }
      await page.screenshot({ path: `${SHOTS}/f-${w}x${h}${comms ? '-comms' : ''}.png` });
    });
});

test('1600×900: a log card reference selects into the open details', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await loggedIn(page);
  await startGame(page);
  const { named } = await seedLog(page);
  await tabOf(page, 'comms').click();
  await expectOpen(page, 'comms', true);
  const ref = gameLog(page).locator(`[data-log-card="${named.cardId}"]`).first();
  await ref.click();
  await page.mouse.move(600, 30);
  await expect(detailsImg(page)).toHaveAttribute('alt', (await ref.textContent())!);
});

test('toggling a column or crossing the forced-hide breakpoints commits no GameCard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page);
  const renders = () =>
    page.evaluate<number>(
      `[...document.querySelectorAll('[data-render-count]')].reduce((n, el) => n + Number(el.dataset.renderCount), 0)`,
    );
  await page.waitForTimeout(300);
  const before = await renders();
  for (const side of ['details', 'comms', 'details', 'comms'] as const) {
    await tabOf(page, side).click();
    await page.waitForTimeout(260);
  }
  // crossing the forced-hide breakpoints (log / chat open, then closed) commits no card either
  for (const w of [1400, 1170, 1600, 1920]) {
    await page.setViewportSize({ width: w, height: 1080 });
    await page.waitForTimeout(260);
  }
  await tabOf(page, 'comms').click();
  await page.waitForTimeout(260);
  for (const w of [1170, 1920]) {
    await page.setViewportSize({ width: w, height: 1080 });
    await page.waitForTimeout(260);
  }
  expect(await renders()).toBe(before);
});

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const handCards = (page: Page) => page.getByTestId('hand').locator(':scope > [data-uid]');

/** Board areas the compact handles must keep clear of (own and opponent side). */
async function tappableAreas(page: Page): Promise<[string, Box][]> {
  const areas: [string, Box][] = [];
  for (const sel of [
    '[data-cell="egg"]',
    '[data-cell="deck"]',
    '[data-cell="trash"]',
    '[data-cell="security"]',
    '[data-cell="avatar"]',
    '[data-opp-cell="avatar"]',
    '[data-opp-cell="deck"]',
    '[data-opp-cell="trash"]',
    '[data-opp-cell="security"]',
    '[data-opp-cell="egg"]',
    '[data-testid="phase"]',
    '[role="group"][aria-label="Memory"]',
  ]) {
    const b = await page.locator(sel).first().boundingBox();
    if (b) areas.push([sel, b]);
  }
  const cards = handCards(page);
  for (let i = 0; i < (await cards.count()); i++)
    areas.push([`hand card ${i}`, (await cards.nth(i).boundingBox())!]);
  return areas;
}

/** Bottom-left / bottom-right corner radii of an element (by test id). */
const corners = (page: Page, testId: string) =>
  page.evaluate<string[]>(
    `(() => { const c = getComputedStyle(document.querySelector('[data-testid="${testId}"]')); return [c.borderBottomLeftRadius, c.borderBottomRightRadius]; })()`,
  );

/** A slow vertical mouse drag (10 px every 30 ms: below the fling speed); `release` lifts. */
async function dragSlowly(page: Page, x: number, from: number, to: number, release = true) {
  await page.mouse.move(x, from);
  await page.mouse.down();
  const step = from > to ? -10 : 10;
  for (let y = from + step; step < 0 ? y >= to : y <= to; y += step) {
    await page.mouse.move(x, y);
    await page.waitForTimeout(30);
  }
  await page.mouse.move(x, to);
  await page.waitForTimeout(120);
  await page.mouse.move(x, to);
  if (release) await page.mouse.up();
}

/** Waits until a transform transition has settled (two equal reads). */
async function settled(page: Page, testId: string) {
  let last = '';
  await expect
    .poll(async () => {
      const b = JSON.stringify(await page.getByTestId(testId).boundingBox());
      const same = b === last;
      last = b;
      await page.waitForTimeout(60);
      return same;
    })
    .toBe(true);
  return (await page.getByTestId(testId).boundingBox())!;
}

/*
 * Compact landscape (human 2026-10-30): the page bar is a side tab at the top right, the log tab
 * directly below it at the right edge, the chat a near-full-screen drawer from the left with its
 * handle in the bottom-left corner (below the egg deck, left of the hand).
 */
for (const [w, h] of [
  [844, 390],
  [667, 375],
] as const)
  test.describe(`compact ${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test.beforeEach(async ({ page }) => {
      await loggedIn(page);
      await startGame(page, 'own');
    });

    test('header tab top right, log tab below it, chat handle bottom left; nothing overlaps', async ({
      page,
    }) => {
      await expect(page.getByTestId('comms-side')).toHaveCount(0);
      const header = (await page.getByTestId('page-bar-handle').boundingBox())!;
      const log = (await page.getByTestId('log-tab').boundingBox())!;
      const chat = (await page.getByTestId('chat-handle').boundingBox())!;
      // header tab: at the right edge, near the top
      expect(Math.round(header.x + header.width)).toBe(w);
      expect(header.y).toBeLessThan(10);
      // log tab: same right edge, directly below the header tab
      expect(Math.round(log.x + log.width)).toBe(w);
      expect(log.y).toBeGreaterThanOrEqual(header.y + header.height);
      expect(log.y - (header.y + header.height)).toBeLessThanOrEqual(12);
      // chat handle: bottom-left, below the egg deck, right of the memory bar, left of the hand
      const egg = (await page.locator('[data-cell="egg"]').boundingBox())!;
      const memory = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
      const hand = (await page.locator('[data-cell="hand"]').boundingBox())!;
      // flush with the bottom edge (hit area and visible tab), square bottom corners
      expect(Math.round(chat.y + chat.height)).toBe(h);
      const chatTab = (await page.getByTestId('chat-handle-tab').boundingBox())!;
      expect(Math.round(chatTab.y + chatTab.height)).toBe(h);
      expect(await corners(page, 'chat-handle-tab')).toEqual(['0px', '0px']);
      expect(chat.y).toBeGreaterThanOrEqual(egg.y + egg.height);
      expect(chat.x).toBeGreaterThanOrEqual(memory.x + memory.width);
      expect(chat.x + chat.width).toBeLessThanOrEqual(hand.x);
      for (const [name, area] of await tappableAreas(page))
        for (const [handle, b] of [
          ['header', header],
          ['log', log],
          ['chat', chat],
        ] as const)
          expect(overlaps(area, b), `${handle} handle over ${name}`).toBe(false);
      expect(
        await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth'),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-handles.png` });
    });

    test('a full hand (12) and UNSUSPEND ALL stay clear of the handles', async ({ page }) => {
      // a suspended stack, then through the phases to the own UNSUSPEND (the button shows)
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: (await state(page)).hand[0]!.uid,
        to: { kind: 'newStack' },
      });
      await send(page, {
        type: 'toggleSuspend',
        seat: 0,
        stackId: (await state(page)).battleArea[0]!.id,
      });
      // to MAIN, pass the turn (memory on the opponent's side): back in the own UNSUSPEND
      const phase = page.getByTestId('phase');
      for (let i = 0; i < 8 && !(await phase.textContent())!.includes('MAIN'); i++) {
        await phase.click();
        await page.waitForTimeout(150);
      }
      await send(page, { type: 'setMemory', seat: 0, value: -2 });
      await phase.click();
      const unsuspendAll = page.getByTestId('unsuspend-all');
      await expect(unsuspendAll).toBeVisible({ timeout: 5000 });
      const s = await state(page);
      for (const c of s.deck.slice(0, 12 - s.hand.length))
        await send(page, {
          type: 'moveCard',
          seat: 0,
          uid: c.uid,
          to: { kind: 'pile', zone: 'hand', position: 'top' },
        });
      await expect(handCards(page)).toHaveCount(12);
      const handles = [
        (await page.getByTestId('page-bar-handle').boundingBox())!,
        (await page.getByTestId('log-tab').boundingBox())!,
        (await page.getByTestId('chat-handle').boundingBox())!,
      ];
      const areas = await tappableAreas(page);
      const unsuspend = await page.getByTestId('unsuspend-all').boundingBox();
      if (unsuspend) areas.push(['unsuspend-all', unsuspend]);
      for (const [name, area] of areas)
        for (const b of handles) expect(overlaps(area, b), name).toBe(false);
    });

    test('header tab: tap and swipe left reveal the bar, a swipe right hides it', async ({
      page,
    }) => {
      const tab = page.getByTestId('page-bar-handle');
      const nav = page.getByRole('navigation', { name: 'Page' });
      expect((await nav.boundingBox())!.x).toBeGreaterThanOrEqual(w);
      // the tab is a slice of the bar itself: same height and the same surface
      const surface = (testId: string | null) =>
        page.evaluate<string[]>(
          `(() => { const el = ${testId ? `document.querySelector('[data-testid="${testId}"]')` : `document.querySelector('nav[aria-label="Page"] > div:not([data-testid])')`}; const c = getComputedStyle(el); return [String(el.getBoundingClientRect().height), c.backgroundColor, c.backgroundImage, c.backdropFilter, c.borderBottomWidth, c.borderBottomColor, c.borderTopWidth, c.borderRadius, c.boxShadow]; })()`,
        );
      const barSurface = await surface(null);
      expect(await surface('page-bar-tab')).toEqual(barSurface);
      expect(Number(barSurface[0])).toBe(56);
      // a soft glass border on its left edge (the bar has none there)
      const leftEdge = await page.evaluate<string[]>(
        `(() => { const c = getComputedStyle(document.querySelector('[data-testid="page-bar-tab"]')); return [c.borderLeftWidth, c.borderLeftStyle]; })()`,
      );
      expect(leftEdge).toEqual(['1px', 'solid']);
      // chevron: left while collapsed, right while expanded
      const icon = page.getByTestId('page-bar-tab-icon');
      await expect(icon).toHaveAttribute('data-icon', 'chevron-left');
      await tab.tap();
      await expect(icon).toHaveAttribute('data-icon', 'chevron-right');
      await expect(tab).toHaveAttribute('aria-expanded', 'true');
      await expect.poll(async () => Math.round((await nav.boundingBox())!.x)).toBe(28);
      await expect(page.getByRole('button', { name: 'Rematch' })).toBeInViewport();
      // the log tab stays reachable below the shown bar
      const bar = (await nav.boundingBox())!;
      expect((await page.getByTestId('log-tab').boundingBox())!.y).toBeGreaterThanOrEqual(
        bar.y + bar.height,
      );
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-header-open.png` });
      await page.mouse.move(w / 2, 30);
      await page.mouse.down();
      await page.mouse.move(w / 2 + 60, 30, { steps: 4 });
      await page.mouse.up();
      await expect(tab).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(async () => (await nav.boundingBox())!.x).toBeGreaterThanOrEqual(w);
      const t = (await tab.boundingBox())!;
      await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
      await page.mouse.down();
      await page.mouse.move(t.x - 50, t.y + t.height / 2, { steps: 4 });
      await page.mouse.up();
      await expect(tab).toHaveAttribute('aria-expanded', 'true');
    });

    test('log tab opens the log bottom sheet; card references open the details on top', async ({
      page,
    }) => {
      await seedLog(page);
      await page.getByRole('button', { name: 'Log', exact: true }).tap();
      const sheet = page.getByTestId('log-sheet');
      await expect
        .poll(async () => {
          const b = (await sheet.boundingBox())!;
          return Math.round(b.y + b.height);
        })
        .toBe(h);
      expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(h * 0.7 + 1);
      await expect(sheet.getByRole('log', { name: 'Game log' })).toContainText(
        'Hand ➟ Battle Area',
      );
      await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-log-sheet.png` });
      await sheet.locator('[data-log-card]').first().tap();
      const dialogBox = page.getByTestId('dialog-details-box');
      await expect(dialogBox).toBeVisible();
      await page
        .locator('dialog')
        .filter({ has: dialogBox })
        .getByRole('button', { name: 'Close' })
        .tap();
      await expect(dialogBox).toBeHidden();
      await expect(sheet).toBeInViewport();
      await page.getByTestId('log-sheet-backdrop').tap({ position: { x: 20, y: 20 } });
      await expect.poll(async () => (await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(h);
    });

    test('chat drawer: a tap does not open it; a slow drag up follows the finger and opens it near full screen', async ({
      page,
    }) => {
      const handle = page.getByTestId('chat-handle');
      const drawer = page.getByTestId('chat-sheet');
      expect((await drawer.boundingBox())!.y).toBeGreaterThanOrEqual(h);
      // a tap (touch and mouse) does nothing
      await handle.tap();
      await handle.click();
      await page.waitForTimeout(350);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      expect((await drawer.boundingBox())!.y).toBeGreaterThanOrEqual(h);
      // slow drag up: the panel's top edge stays under the finger
      const b = (await handle.boundingBox())!;
      const x = b.x + b.width / 2;
      const y0 = b.y + b.height / 2;
      const target = y0 - 200;
      await dragSlowly(page, x, y0, target, false);
      const mid = (await drawer.boundingBox())!;
      expect(Math.abs(mid.y - target)).toBeLessThanOrEqual(2);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-chat-mid-drag.png` });
      await page.mouse.up();
      await expect(handle).toHaveAttribute('aria-expanded', 'true');
      const open = await settled(page, 'chat-sheet');
      // near full screen: small side / bottom margins, a board strip at the top (header tab free)
      // larger: 0.5 rem under the top, beside (not under) the page bar's side tab; flush bottom
      const tab = (await page.getByTestId('page-bar-tab').boundingBox())!;
      expect(open.x + open.width).toBeLessThanOrEqual(tab.x);
      expect(open.y).toBeLessThanOrEqual(10);
      expect(Math.round(open.y + open.height)).toBe(h);
      expect(await corners(page, 'chat-sheet')).toEqual(['0px', '0px']);
      expect(open.x).toBeLessThanOrEqual(8);
      expect(open.x + open.width).toBeGreaterThanOrEqual(w - 36);
      const input = drawer.getByRole('textbox', { name: 'Chat message' });
      await expect(input).toBeFocused();
      await input.fill('hi from the phone');
      await input.press('Enter');
      await expect(drawer.getByTestId('chat-message')).toContainText('hi from the phone');
      expect(
        await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth'),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-chat-open.png` });
    });

    test('chat drawer: a short slow drag springs back; a quick fling opens it', async ({
      page,
    }) => {
      const handle = page.getByTestId('chat-handle');
      const b = (await handle.boundingBox())!;
      const x = b.x + b.width / 2;
      const y0 = b.y + b.height / 2;
      await dragSlowly(page, x, y0, y0 - 60);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      expect((await settled(page, 'chat-sheet')).y).toBeGreaterThanOrEqual(h);
      // fling: 50 px in two quick moves
      await page.mouse.move(x, y0);
      await page.mouse.down();
      await page.mouse.move(x, y0 - 20);
      await page.mouse.move(x, y0 - 50);
      await page.mouse.up();
      await expect(handle).toHaveAttribute('aria-expanded', 'true');
      expect((await settled(page, 'chat-sheet')).y).toBeLessThan(12);
    });

    test('chat drawer: drag down on the grab bar closes (short drag springs back), backdrop and Escape close, Enter opens', async ({
      page,
    }) => {
      const handle = page.getByTestId('chat-handle');
      // keyboard fallback
      await handle.focus();
      await page.keyboard.press('Enter');
      await expect(handle).toHaveAttribute('aria-expanded', 'true');
      const open = await settled(page, 'chat-sheet');
      const grab = (await page.getByTestId('chat-sheet-grab').boundingBox())!;
      const gx = grab.x + grab.width / 2;
      const gy = grab.y + 4;
      // short slow drag down: follows, then springs back open
      await dragSlowly(page, gx, gy, gy + 60, false);
      expect(
        Math.abs((await page.getByTestId('chat-sheet').boundingBox())!.y - (open.y + 60)),
      ).toBeLessThanOrEqual(2);
      await page.mouse.up();
      await expect(handle).toHaveAttribute('aria-expanded', 'true');
      expect(Math.round((await settled(page, 'chat-sheet')).y)).toBe(Math.round(open.y));
      // a long drag down closes
      await dragSlowly(page, gx, gy, gy + 160);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      expect((await settled(page, 'chat-sheet')).y).toBeGreaterThanOrEqual(h);
      // backdrop (the board strip at the top)
      await page.keyboard.press('Escape');
      await handle.focus();
      await page.keyboard.press('Enter');
      await settled(page, 'chat-sheet');
      // the board strip right of the drawer
      await page.getByTestId('chat-sheet-backdrop').tap({ position: { x: w - 14, y: h / 2 } });
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      // Escape
      await handle.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('textbox', { name: 'Chat message' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      expect((await settled(page, 'chat-sheet')).y).toBeGreaterThanOrEqual(h);
    });

    test('chat drawer: an on-screen keyboard (visual viewport) keeps it fully above, input and newest message visible', async ({
      page,
    }) => {
      // Fake `visualViewport` (Playwright cannot open a keyboard): the drawer reads it on open.
      await page.evaluate(`(() => {
        const vv = new EventTarget();
        vv.height = innerHeight; vv.width = innerWidth; vv.offsetTop = 0; vv.offsetLeft = 0;
        Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
        window.__kb = (height, offsetTop) => {
          vv.height = height; vv.offsetTop = offsetTop;
          vv.dispatchEvent(new Event('resize')); vv.dispatchEvent(new Event('scroll'));
        };
      })()`);
      const handle = page.getByTestId('chat-handle');
      await handle.focus();
      await page.keyboard.press('Enter');
      const drawer = page.getByTestId('chat-sheet');
      await settled(page, 'chat-sheet');
      const input = drawer.getByRole('textbox', { name: 'Chat message' });
      await expect(input).toBeFocused();
      for (let i = 1; i <= 12; i++) {
        await input.fill(`message ${i}`);
        await input.press('Enter');
      }
      const last = drawer.getByTestId('chat-message').last();
      await expect(last).toContainText('message 12');
      const inside = async (top: number, bottom: number) => {
        const d = (await drawer.boundingBox())!;
        const i = (await input.boundingBox())!;
        const m = (await last.boundingBox())!;
        expect(d.y).toBeGreaterThanOrEqual(top - 1);
        expect(d.y + d.height).toBeLessThanOrEqual(bottom + 1);
        expect(Math.round(d.y + d.height)).toBe(Math.round(bottom));
        for (const b of [i, m]) {
          expect(b.y).toBeGreaterThanOrEqual(d.y);
          expect(b.y + b.height).toBeLessThanOrEqual(bottom + 1);
        }
      };
      await inside(0, h);
      // no focus zoom: ≥ 16 px text on a touch screen; the message list contains its overscroll
      const fieldStyle = await input.evaluate((el) => {
        const c = (
          globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
        ).getComputedStyle(el);
        return {
          size: parseFloat(c.fontSize!),
          coarse: (
            globalThis as unknown as { matchMedia: (q: string) => { matches: boolean } }
          ).matchMedia('(pointer: coarse)').matches,
        };
      });
      expect(fieldStyle.coarse).toBe(true);
      expect(fieldStyle.size).toBeGreaterThanOrEqual(16);
      await expect(drawer.getByRole('log', { name: 'Chat messages' })).toHaveCSS(
        'overscroll-behavior-y',
        'contain',
      );
      // the title, the messages and the input share one left edge
      const titleX = (await drawer.getByRole('heading', { name: 'Chat' }).boundingBox())!.x;
      expect(Math.abs((await input.boundingBox())!.x - titleX)).toBeLessThanOrEqual(1);
      // a scroll of the document (as a browser may do for a focused field) snaps back
      await page.evaluate('window.scrollTo(0, 120)');
      await page.waitForTimeout(50);
      expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
      // keyboard like Android Chrome (layout viewport unchanged): 55 % of the height
      const kb = Math.round(h * 0.55);
      await page.evaluate(`window.__kb(${h - kb}, 0)`);
      await page.waitForTimeout(100);
      await inside(0, h - kb);
      // the title row still shows above the shrunk list
      const title = (await drawer.getByRole('heading', { name: 'Chat' }).boundingBox())!;
      expect(title.y).toBeGreaterThanOrEqual((await drawer.boundingBox())!.y);
      await input.fill('typing with the keyboard open');
      expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
      await inside(0, h - kb);
      await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-chat-keyboard.png` });
      // iOS: the visual viewport is also panned down by 40 px
      await page.evaluate(`window.__kb(${h - kb}, 40)`);
      await page.waitForTimeout(100);
      await inside(40, 40 + h - kb);
      // no minimum: a tiny visible area still keeps the input visible (the title row gives way)
      await page.evaluate(`window.__kb(90, 0)`);
      await page.waitForTimeout(100);
      await expect(input).toBeInViewport();
      expect(
        (await input.boundingBox())!.y + (await input.boundingBox())!.height,
      ).toBeLessThanOrEqual(91);
      // keyboard closed again: flush on the screen bottom
      await page.evaluate(`window.__kb(${h}, 0)`);
      await page.waitForTimeout(100);
      await inside(0, h);
      expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
    });

    test('chat drawer: a shorter layout viewport (resizes-content keyboard) shrinks it, input visible', async ({
      page,
    }) => {
      const handle = page.getByTestId('chat-handle');
      await handle.focus();
      await page.keyboard.press('Enter');
      const input = page.getByTestId('chat-sheet').getByRole('textbox', { name: 'Chat message' });
      await expect(input).toBeFocused();
      await page.setViewportSize({ width: w, height: 180 });
      await page.waitForTimeout(400);
      const d = (await page.getByTestId('chat-sheet').boundingBox())!;
      expect(Math.round(d.y + d.height)).toBe(180);
      await expect(input).toBeInViewport();
      expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
    });
  });

/** Portrait phones show the rotate screen (no board): no compact tabs, the plain pinned bar. */
for (const [w, h] of [
  [390, 844],
  [375, 667],
] as const)
  test(`portrait ${w}×${h}: rotate screen, no compact tabs, no horizontal overflow`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await page.goto('/test');
    await expect(page.getByTestId('game-board')).toHaveCount(0);
    for (const id of ['page-bar-handle', 'log-tab', 'chat-handle'])
      await expect(page.getByTestId(id)).toHaveCount(0);
    expect((await page.getByRole('navigation', { name: 'Page' }).boundingBox())!.y).toBe(0);
    expect(
      await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth'),
    ).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/c-${w}x${h}-portrait.png` });
  });

test('perf: hovering log card references commits no GameCard', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page);
  const s = await state(page);
  for (const c of s.hand.slice(0, 4))
    await send(page, { type: 'moveCard', seat: 0, uid: c.uid, to: { kind: 'newStack' } });
  // the e2e tsconfig has no DOM lib: page-side code goes in as a string
  const renders = () =>
    page.evaluate<number>(
      `[...document.querySelectorAll('[data-render-count]')].reduce((n, el) => n + Number(el.dataset.renderCount), 0)`,
    );
  // the four battle-area moves plus the opponent's token spawn
  const refs = gameLog(page).locator('[data-log-card]');
  await expect(refs).toHaveCount(5);
  await refs.first().hover();
  await page.mouse.move(960, 30);
  await page.waitForTimeout(200);
  const before = await renders();
  expect(before).toBeGreaterThan(0);
  for (let i = 0; i < 5; i++) {
    const r = (await refs.nth(i).boundingBox())!;
    for (let x = r.x + 2; x < r.x + r.width; x += 6) await page.mouse.move(x, r.y + r.height / 2);
  }
  await refs.nth(1).click();
  await page.mouse.move(960, 30);
  await page.waitForTimeout(200);
  expect(await renders()).toBe(before);
});

test.describe('above Full HD: both columns pinned open, the board fills the gap up to 2560 px', () => {
  test.beforeEach(async ({ page }) => {
    // a remembered "closed" choice for both sides must be ignored above 1920 px
    await page.addInitScript(() => {
      localStorage.setItem('drasil.sidePanel.details', 'closed');
      localStorage.setItem('drasil.sidePanel.comms', 'closed');
    });
  });

  for (const [w, h] of [
    [2560, 1440],
    [3440, 1440],
  ] as const)
    test(`${w}×${h}: no tabs, details 3.75 × and log 2.5 × the card width, board between them`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page);
      await seedLog(page);
      await expect(tabOf(page, 'details')).toHaveCount(0);
      await expect(tabOf(page, 'comms')).toHaveCount(0);
      await expect(gameLog(page)).toBeVisible();
      await expect(page.getByRole('complementary', { name: 'Card details' })).toBeVisible();
      const details = await box(page, 'details-side');
      const comms = await box(page, 'comms-side');
      const board = await box(page, 'game-board');
      // 112 px cards (≥ 1200 px high): details 420 px, log / chat 280 px, + 12 px gap each
      expect(Math.round(details.width)).toBe(432);
      expect(Math.round(comms.width)).toBe(292);
      // the board takes everything between the columns; the page (columns included) caps at 2560 px
      expect(Math.abs(details.x + details.width - board.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(comms.x - (board.x + board.width))).toBeLessThanOrEqual(1);
      expect(board.width).toBeGreaterThanOrEqual(Math.min(w, 2560) - 432 - 292 - 32 - 1);
      expect(comms.x + comms.width - details.x).toBeLessThanOrEqual(2560);
      expect(await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth')).toBe(
        0,
      );
      await page.screenshot({ path: `${SHOTS}/g-${w}x${h}-pinned.png` });
    });

  test('back at 1920 px the remembered choice and the tabs apply again', async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1440 });
    await loggedIn(page);
    await startGame(page);
    await expect(tabOf(page, 'details')).toHaveCount(0);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expectOpen(page, 'details', false);
    await expectOpen(page, 'comms', false);
    // both collapsed: the (capped) board spans the whole 1920 px main minus its padding
    expect(Math.round((await box(page, 'game-board')).width)).toBe(1888);
  });
});
