import { expect, test, type Page } from '@playwright/test';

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

  test('menu left, divider, Discord bar right, chat window below', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const bar = page.getByTestId('discord-bar');
    const divider = page.getByTestId('home-divider');
    await expect(nav.getByRole('link')).toHaveText(['Decks', 'Test', 'Game']);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(bar.getByRole('link', { name: 'Join' })).toBeVisible();

    const n = (await nav.boundingBox())!;
    const d = (await divider.boundingBox())!;
    const b = (await bar.boundingBox())!;
    const w = (await page.getByTestId('chat-window').boundingBox())!;
    expect(n.x + n.width).toBeLessThanOrEqual(d.x);
    expect(d.x + d.width).toBeLessThanOrEqual(b.x);
    expect(d.width).toBe(1);
    expect(d.height).toBeGreaterThanOrEqual(n.height - 1);
    expect(w.y).toBeGreaterThanOrEqual(n.y + n.height);
    const image = (await divider.evaluate(computed)).backgroundImage;
    expect(image).toMatch(/linear-gradient\(rgba\(0, 0, 0, 0\), (rgb\(255, 255, 255\)|white)/);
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

  test('stacked: menu, horizontal divider, Discord bar; no horizontal overflow', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/');
    const n = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    const d = (await page.getByTestId('home-divider').boundingBox())!;
    const f = (await page.getByTestId('discord-bar').boundingBox())!;
    const dTop = d.y;
    expect(n.y + n.height).toBeLessThanOrEqual(dTop);
    expect(d.height).toBe(1);
    expect(dTop + d.height).toBeLessThanOrEqual(f.y + 1);
    expect(f.width).toBeLessThanOrEqual(390 - 32);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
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
