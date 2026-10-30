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
    // log / chat column: min(14.5rem, 16vw) = 232 px + 12 px gap
    expect(Math.round(comms.width)).toBe(244);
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
    expect(board.width).toBeGreaterThan(before + 600);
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

  test('log / chat open: the threshold moves up by its width (1180 / 0.84 ≈ 1404.8 px), closing it lifts the force', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1412, height: 900 });
    await tabOf(page, 'comms').click();
    await expectOpen(page, 'comms', true);
    // min(14.5rem, 16vw) = 16vw ≈ 225.9 px at 1412 px, + 12 px gap
    expect(Math.round((await box(page, 'comms-side')).width)).toBe(238);
    await expectOpen(page, 'details', true);
    await page.setViewportSize({ width: 1411, height: 900 });
    await expectOpen(page, 'details', true);
    // 1405 − 16vw (224.8) ≥ 1180: still open; 1404 − 224.6 < 1180: forced
    await page.setViewportSize({ width: 1405, height: 900 });
    await expectOpen(page, 'details', true);
    await page.setViewportSize({ width: 1404, height: 900 });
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

test.describe('compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('corner buttons beside the opponent avatar; log and chat bottom sheets', async ({
    page,
  }) => {
    await seedLog(page);
    await expect(page.getByTestId('comms-side')).toHaveCount(0);
    const logButton = page.getByRole('button', { name: 'Log', exact: true });
    const chatButton = page.getByRole('button', { name: 'Chat', exact: true });
    const lb = (await logButton.boundingBox())!;
    const cb = (await chatButton.boundingBox())!;
    const avatar = (await page.locator('[data-opp-cell="avatar"]').boundingBox())!;
    // top-right corner, right of the opponent avatar, inside the viewport
    expect(lb.y).toBeLessThan(10);
    expect(lb.x).toBeGreaterThanOrEqual(avatar.x + avatar.width);
    expect(cb.x + cb.width).toBeLessThanOrEqual(667);
    // above the phase button column
    const phase = (await page.getByTestId('phase').boundingBox())!;
    expect(cb.y + cb.height).toBeLessThan(phase.y);
    await page.screenshot({ path: `${SHOTS}/c-667x375-buttons.png` });

    await logButton.tap();
    const sheet = page.getByTestId('log-sheet');
    await expect
      .poll(async () => {
        const b = (await sheet.boundingBox())!;
        return Math.round(b.y + b.height);
      })
      .toBe(375);
    expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(375 * 0.7 + 1);
    await expect(sheet.getByRole('log', { name: 'Game log' })).toContainText('Hand ➟ Battle Area');
    await page.screenshot({ path: `${SHOTS}/c-667x375-log-sheet.png` });
    // a card reference opens the details on top of the sheet; closing returns to the log
    await sheet.locator('[data-log-card]').first().tap();
    const dialogBox = page.getByTestId('dialog-details-box');
    await expect(dialogBox).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/c-667x375-log-details.png` });
    await page
      .locator('dialog')
      .filter({ has: dialogBox })
      .getByRole('button', { name: 'Close' })
      .tap();
    await expect(dialogBox).toBeHidden();
    await expect(sheet).toBeInViewport();
    // the backdrop closes the sheet
    await page.getByTestId('log-sheet-backdrop').tap({ position: { x: 20, y: 20 } });
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(375);

    await chatButton.tap();
    const chat = page.getByTestId('chat-sheet');
    await expect.poll(async () => (await chat.boundingBox())!.y).toBeLessThan(375);
    const input = chat.getByRole('textbox', { name: 'Chat message' });
    await expect(input).toBeFocused();
    await input.fill('hi from the phone');
    await input.press('Enter');
    await expect(chat.getByTestId('chat-message')).toContainText('hi from the phone');
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${SHOTS}/c-667x375-chat-sheet.png` });
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await chat.boundingBox())!.y).toBeGreaterThanOrEqual(375);
  });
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

test.describe('compact 844×390', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('corner buttons clear of the opponent avatar, the piles and the phase button', async ({
    page,
  }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    const buttons = (await page.getByTestId('compact-comms').boundingBox())!;
    const overlaps = (b: { x: number; y: number; width: number; height: number }) =>
      b.x < buttons.x + buttons.width &&
      buttons.x < b.x + b.width &&
      b.y < buttons.y + buttons.height &&
      buttons.y < b.y + b.height;
    for (const sel of [
      '[data-opp-cell="avatar"]',
      '[data-opp-cell="deck"]',
      '[data-opp-cell="trash"]',
      '[data-testid="phase"]',
    ])
      expect(overlaps((await page.locator(sel).boundingBox())!), sel).toBe(false);
    expect(buttons.x + buttons.width).toBeLessThanOrEqual(844);
    await page.screenshot({ path: `${SHOTS}/c-844x390-buttons.png` });
  });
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
    test(`${w}×${h}: no tabs, log as wide as details, board between them`, async ({ page }) => {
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
      expect(Math.abs(comms.width - details.width)).toBeLessThanOrEqual(1);
      // min(22rem, 24vw) = 352 px + 12 px gap
      expect(Math.round(details.width)).toBe(364);
      // the board takes everything between the columns; the page (columns included) caps at 2560 px
      expect(Math.abs(details.x + details.width - board.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(comms.x - (board.x + board.width))).toBeLessThanOrEqual(1);
      expect(board.width).toBeGreaterThanOrEqual(Math.min(w, 2560) - 2 * 364 - 32 - 1);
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
