import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS;
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };
/**
 * Logged-in session without a backend; Discord's widget.json is answered with an HTML page (the
 * bar falls back to "Discord"). The chat room join gets 401 (chat offline); see home-chat.spec.ts.
 */
async function loggedIn(page: Page) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tamer) }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  await page.route(/^https:\/\/([a-z0-9-]+\.)?discord\.com\//, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>x</title>',
    }),
  );
}

// Runs in the page (the test tsconfig has no DOM lib).
const computed = (el: unknown) =>
  (
    globalThis as unknown as {
      getComputedStyle: (e: unknown) => {
        transform: string;
        backgroundImage: string;
        boxShadow: string;
        borderTopLeftRadius: string;
      };
    }
  ).getComputedStyle(el);

const scrollWidth = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } }).document
        .documentElement.scrollWidth,
  );

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('menu, chat window, footer with the Discord bar and the Ko-fi tile', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const bar = page.getByTestId('discord-bar');
    await expect(nav.getByRole('link')).toHaveText(['Decks', 'Test', 'Game']);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(page.getByTestId('home-divider')).toHaveCount(0);
    const join = bar.getByRole('link', { name: 'Join' });
    await expect(join).toBeVisible();
    // the buttons carry no icon of their own (the tile already shows it; human 2026-11-12)
    await expect(join.locator('svg')).toHaveCount(0);

    const n = (await nav.boundingBox())!;
    const b = (await bar.boundingBox())!;
    const w = (await page.getByTestId('chat-window').boundingBox())!;
    expect(w.y).toBeGreaterThanOrEqual(n.y + n.height);
    // footer: below the chat window
    expect(b.y).toBeGreaterThanOrEqual(w.y + w.height);
    await expect(page.getByTestId('home-footer')).toHaveJSProperty('tagName', 'FOOTER');
    // the pink Ko-fi tile beside the Discord bar, same row and height
    const tile = page.getByTestId('donate-tile');
    const donate = tile.getByRole('link', { name: 'Donate' });
    await expect(donate).toHaveAttribute('href', 'https://ko-fi.com/wekaito');
    await expect(donate).toHaveAttribute('target', '_blank');
    await expect(donate.locator('svg')).toHaveCount(0);
    await expect(tile.locator('svg[data-icon="ko-fi"]')).toHaveCount(1);
    const t = (await tile.boundingBox())!;
    expect(t.x).toBeGreaterThanOrEqual(b.x + b.width);
    expect(Math.abs(t.y - b.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.height - b.height)).toBeLessThanOrEqual(1);
    expect(t.width).toBeLessThan(b.width);
    expect(Math.abs(t.x + t.width - (w.x + w.width))).toBeLessThanOrEqual(1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-donate-1440.png`, fullPage: true });
  });

  test('menu rows are thin, sharp and glow on hover without moving', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const link = page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Decks' });
    const pane = link.locator('> div');
    const before = (await pane.boundingBox())!;
    expect(before.height).toBeLessThanOrEqual(56);
    const rest = await pane.evaluate(computed);
    expect(parseFloat(rest.borderTopLeftRadius)).toBeLessThanOrEqual(8);
    await link.hover();
    await page.waitForTimeout(300);
    const hovered = await pane.evaluate(computed);
    const linkStyle = await link.evaluate(computed);
    expect(hovered.transform).toBe('none');
    expect(linkStyle.transform).toBe('none');
    expect(hovered.boxShadow).not.toBe(rest.boxShadow);
    expect(hovered.boxShadow).toContain('rgba(148, 224, 255');
    const after = (await pane.boundingBox())!;
    expect(after).toEqual(before);
  });

  test('keyboard focus shows the glow', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const link = page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Decks' });
    const rest = await link.locator('> div').evaluate(computed);
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await page.waitForTimeout(300);
    const focused = await link.locator('> div').evaluate(computed);
    expect(focused.boxShadow).not.toBe(rest.boxShadow);
  });
});

test.describe('mobile 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('stacked: menu, chat, footer (Discord bar + Ko-fi tile in one row); no horizontal overflow', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/');
    const n = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    const w = (await page.getByTestId('chat-window').boundingBox())!;
    const f = (await page.getByTestId('discord-bar').boundingBox())!;
    expect(n.y + n.height).toBeLessThanOrEqual(w.y);
    expect(w.y + w.height).toBeLessThanOrEqual(f.y);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
    const t = (await page.getByTestId('donate-tile').boundingBox())!;
    expect(Math.abs(t.y - f.y)).toBeLessThanOrEqual(1);
    expect(t.x + t.width).toBeLessThanOrEqual(390 - 16 + 0.5);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-donate-390.png`, fullPage: true });
  });
});

test.describe('mobile 375x667', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('no horizontal overflow at 375', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await expect(page.getByTestId('discord-bar')).toBeAttached();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
  });
});
