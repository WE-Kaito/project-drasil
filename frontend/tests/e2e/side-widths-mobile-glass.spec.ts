import { expect, test, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame } from './gameFixtures';

/*
 * Human 2026-11-05 (divergence #93): side column widths as multiples of the card width (card
 * details 3.75 ×, log / chat 2.5 ×) and the mobile glass rule (blur 0, translucent tint) on
 * every phone view, landscape included. Screenshots `widths-*.png`.
 */

// Runs in the page (the test tsconfig has no DOM lib).
type Css = { getPropertyValue: (n: string) => string; [k: string]: unknown };
const css = (page: Page, selector: string, prop: string) =>
  page.evaluate(
    ([sel, p]) => {
      const g = globalThis as unknown as {
        document: { querySelector: (s: string) => unknown };
        getComputedStyle: (e: unknown) => Css;
      };
      const s = g.getComputedStyle(g.document.querySelector(sel));
      return p.startsWith('--') ? s.getPropertyValue(p).trim() : String(s[p]);
    },
    [selector, prop] as const,
  );

/** Computed backdrop filter of an element (in the page). */
const backdrop = (el: unknown) =>
  (
    globalThis as unknown as { getComputedStyle: (e: unknown) => { backdropFilter: string } }
  ).getComputedStyle(el).backdropFilter;

const cardWidth = async (page: Page) =>
  parseFloat(await css(page, '[data-testid="game-board"]', '--card-w'));

/** Width of a side column's body (fixed, also while collapsed) and of its wrapper. */
const bodyWidth = (page: Page, side: 'details' | 'comms') =>
  page
    .locator(`[data-side-panel="${side}"] > div > div`)
    .first()
    .evaluate((el) => el.getBoundingClientRect().width);

const tabOf = (page: Page, side: 'details' | 'comms') => page.getByTestId(`${side}-side-tab`);

const TIERS = [
  // [width, height, expected card width, comms open by default]
  [1280, 720, 61, false],
  [1440, 900, 81, false],
  [1920, 1080, 90, true],
  [1921, 1080, 100, true],
  [1921, 1200, 112, true],
  [2560, 1440, 112, true],
] as const;

for (const [w, h, cw, commsOpen] of TIERS)
  test(`${w}×${h}: details 3.75 ×, log / chat 2.5 × the ${cw} px card; nothing overflows`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await startGame(page, 'own');
    expect(await cardWidth(page)).toBe(cw);
    expect(Math.abs((await bodyWidth(page, 'details')) - 3.75 * cw)).toBeLessThanOrEqual(1);
    expect(Math.abs((await bodyWidth(page, 'comms')) - 2.5 * cw)).toBeLessThanOrEqual(1);
    // the open details wrapper = body + 12 px gap (details open by default from 1280 px)
    await expect(page.getByTestId('details-side')).toHaveAttribute('data-open', 'true');
    await expect
      .poll(async () => (await page.getByTestId('details-side').boundingBox())!.width)
      .toBeCloseTo(3.75 * cw + 12, 0);
    if (commsOpen) {
      await expect(page.getByTestId('comms-side')).toHaveAttribute('data-open', 'true');
      await expect
        .poll(async () => (await page.getByTestId('comms-side').boundingBox())!.width)
        .toBeCloseTo(2.5 * cw + 12, 0);
    }
    expect(await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth')).toBe(
      0,
    );
    expect(await page.evaluate<number>('document.documentElement.scrollHeight - innerHeight')).toBe(
      0,
    );
    // the board sits between the columns, its hand cards inside the hand cell
    const board = (await page.getByTestId('game-board').boundingBox())!;
    const details = (await page.getByTestId('details-side').boundingBox())!;
    expect(details.x + details.width).toBeLessThanOrEqual(board.x + 1);
    if (commsOpen) {
      const comms = (await page.getByTestId('comms-side').boundingBox())!;
      expect(comms.x).toBeGreaterThanOrEqual(board.x + board.width - 1);
      // page cap 2560 px (ADR-046 revision 3), columns included
      expect(comms.x + comms.width - details.x).toBeLessThanOrEqual(2560);
    }
    const hand = (await page.getByTestId('hand').boundingBox())!;
    const cards = await page
      .getByTestId('hand')
      .locator(':scope > [data-uid] img')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (const c of cards) {
      expect(c.left).toBeGreaterThanOrEqual(hand.x - 0.5);
      expect(c.right).toBeLessThanOrEqual(hand.x + hand.width + 0.5);
    }
    if ([1440, 1920, 2560].includes(w) && h !== 1200)
      await page.screenshot({ path: `${SHOTS}/widths-${w}x${h}.png` });
  });

test('1440×900: log / chat opened by its tab is 2.5 × the card width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loggedIn(page);
  await startGame(page, 'own');
  await tabOf(page, 'comms').click();
  await expect
    .poll(async () => (await page.getByTestId('comms-side').boundingBox())!.width)
    .toBeCloseTo(2.5 * 81 + 12, 0);
  // 1440 ≥ 1180 + 202.5: the details stay open beside it
  await expect(page.getByTestId('details-side')).toHaveAttribute('data-open', 'true');
  expect(await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth')).toBe(0);
});

test.describe('mobile landscape 667×375 (touch): no blur', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('glass blur is 0 on the board', async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    expect(await css(page, ':root', '--glass-blur')).toBe('0px');
    expect(await css(page, '[data-testid="chat-tab"]', 'backdropFilter')).toMatch(
      /^(none|blur\(0px\))$/,
    );
    await page.screenshot({ path: `${SHOTS}/widths-667x375.png` });
  });

  test('home tiles have no effective backdrop blur', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const panes = page.getByRole('navigation', { name: 'Main' }).getByRole('link').locator('> div');
    // four tiles and the starter decks link (human 2027-01-01)
    await expect(panes).toHaveCount(5);
    for (const pane of await panes.all())
      expect(await pane.evaluate(backdrop)).toMatch(/^(none|blur\(0px\))$/);
  });
});

for (const [w, h] of [
  [390, 844],
  [844, 390],
  [932, 430],
] as const)
  test.describe(`mobile ${w}×${h} (touch)`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    test('glass blur is 0', async ({ page }) => {
      await loggedIn(page);
      await page.goto('/');
      expect(await css(page, ':root', '--glass-blur')).toBe('0px');
    });
  });

test('mouse: full glass at 1440×900, and in narrow (700×900, 360×740) and short (1280×560) windows', async ({
  page,
}) => {
  await loggedIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  expect(await css(page, ':root', '--glass-blur')).toBe('8px');
  const pane = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link')
    .locator('> div')
    .first();
  expect(await pane.evaluate(backdrop)).toMatch(/blur\([1-9]/);
  // the economic glass needs a touch device: desktop windows with a mouse never get it
  for (const [w, h] of [
    [700, 900],
    [360, 740],
    [1280, 560],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    expect(await css(page, ':root', '--glass-blur')).toBe('8px');
    expect(await css(page, ':root', '--glass-tint')).toBe('transparent');
    expect(await pane.evaluate(backdrop)).toMatch(/blur\([1-9]/);
  }
});
