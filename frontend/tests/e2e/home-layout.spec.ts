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

/** Below md the home page fits the viewport (human 2026-11-15): footer bottom within it, no scroll. */
async function expectFooterInViewport(page: Page, height: number) {
  const footer = page.getByTestId('home-footer');
  await expect(footer).toBeVisible();
  const box = (await footer.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(height + 0.5);
  const scrollHeight = await page.evaluate(
    () =>
      (globalThis as unknown as { document: { documentElement: { scrollHeight: number } } })
        .document.documentElement.scrollHeight,
  );
  expect(scrollHeight).toBeLessThanOrEqual(height);
}

/**
 * Phones (below sm, human 2026-11-15): one row of four equal icon tiles, each tile is itself the
 * link / button (accessible name kept), shows only its icon (no label, no second icon) and is at
 * least 44 px tall; Discord's name and online count are hidden.
 */
async function expectIconTiles(page: Page, viewport: number) {
  const tiles = [
    // Manual always first (human 2026-11-15)
    ['manual-tile', 'button', 'Manual', 'lightbulb', 'Manual'],
    ['discord-bar', 'link', 'Join Discord', 'discord', 'Join'],
    ['contribute-tile', 'link', 'Contribute', 'github', 'Contribute'],
    ['donate-tile', 'link', 'Donate', 'ko-fi', 'Donate'],
  ] as const;
  const boxes = [];
  for (const [id, role, name, icon, label] of tiles) {
    const tile = page.getByTestId(id);
    const control = tile.getByRole(role, { name, exact: true });
    await expect(control.locator(`svg[data-icon="${icon}"]`)).toBeVisible();
    await expect(control.getByText(label, { exact: true })).toBeHidden();
    await expect(tile.locator(`svg[data-icon="${icon}"]:visible`)).toHaveCount(1);
    const t = (await tile.boundingBox())!;
    const c = (await control.boundingBox())!;
    // the control covers the whole tile (the panel's 1 px border aside)
    expect(c.width).toBeGreaterThanOrEqual(t.width - 3);
    expect(c.height).toBeGreaterThanOrEqual(t.height - 3);
    expect(c.height).toBeGreaterThanOrEqual(44);
    boxes.push(t);
  }
  await expect(page.getByTestId('discord-name')).toBeHidden();
  for (const [i, t] of boxes.entries()) {
    expect(Math.abs(t.y - boxes[0]!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.width - boxes[0]!.width)).toBeLessThanOrEqual(1);
    if (i > 0) expect(t.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width);
  }
  expect(boxes[0]!.x).toBeGreaterThanOrEqual(16 - 0.5);
  expect(boxes[3]!.x + boxes[3]!.width).toBeLessThanOrEqual(viewport - 16 + 0.5);
}

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('menu, chat window, footer with the Discord bar and the Ko-fi tile', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const bar = page.getByTestId('discord-bar');
    // the empty one: the icon-only starter decks link beside Decks (human 2027-01-01)
    await expect(nav.getByRole('link')).toHaveText([
      'Game',
      'Decks',
      '',
      'Playground',
      'Custom Cards',
    ]);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(page.getByTestId('home-divider')).toHaveCount(0);
    const join = bar.getByRole('link', { name: 'Join Discord' });
    await expect(join).toBeVisible();
    await expect(join.getByText('Join', { exact: true })).toBeVisible();
    // desktop: the pills show no icon (the tile already shows it beside them; human 2026-11-12)
    await expect(join.locator('svg')).toBeHidden();
    await expect(page.getByTestId('discord-name')).toBeVisible();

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
    // desktop: the pill shows its label, the Ko-fi cup sits beside it (the pill's phone icon hidden)
    await expect(donate.getByText('Donate')).toBeVisible();
    await expect(donate.locator('svg')).toBeHidden();
    await expect(tile.locator('svg[data-icon="ko-fi"]:visible')).toHaveCount(1);
    const t = (await tile.boundingBox())!;
    expect(t.x).toBeGreaterThanOrEqual(b.x + b.width);
    expect(Math.abs(t.y - b.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.height - b.height)).toBeLessThanOrEqual(1);
    expect(t.width).toBeLessThan(b.width);
    expect(Math.abs(t.x + t.width - (w.x + w.width))).toBeLessThanOrEqual(1);
    // Manual first (human 2026-11-15), then the Discord bar, Contribute, Ko-fi; same row and height
    const m = (await page.getByTestId('manual-tile').boundingBox())!;
    const c = (await page.getByTestId('contribute-tile').boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(m.x + m.width);
    expect(c.x).toBeGreaterThanOrEqual(b.x + b.width);
    expect(t.x).toBeGreaterThanOrEqual(c.x + c.width);
    for (const x of [m, c]) {
      expect(Math.abs(x.y - b.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(x.height - b.height)).toBeLessThanOrEqual(1);
    }
    expect(await scrollWidth(page)).toBeLessThanOrEqual(1440);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-donate-1440.png`, fullPage: true });
  });

  test('menu rows are thin, sharp and glow on hover without moving', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    const link = page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Decks', exact: true });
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
      .getByRole('link', { name: 'Decks', exact: true });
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

  test('stacked: menu, news, chat, footer (four icon tiles) within the viewport; no horizontal overflow', async ({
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
    // phones: one row of four icon tiles (human 2026-11-15)
    await expectIconTiles(page, 390);
    // the footer is visible without scrolling: the chat takes the rest of the viewport
    await expectFooterInViewport(page, 844);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-footer-390.png` });
  });
});

test.describe('mobile 375x667', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('no horizontal overflow at 375', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await expect(page.getByTestId('discord-bar')).toBeAttached();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
    await expectFooterInViewport(page, 667);
    await expectIconTiles(page, 375);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-footer-375.png` });
  });
});

test.describe('landscape phone 844x390', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('md and up: the desktop layout (chat 32rem), the page scrolls; no horizontal overflow', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/');
    await expect(page.getByTestId('home-footer')).toBeVisible();
    const chat = (await page.getByTestId('chat-window').boundingBox())!;
    expect(chat.height).toBeGreaterThanOrEqual(176 - 1);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(844);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-844x390.png`, fullPage: true });
  });
});
