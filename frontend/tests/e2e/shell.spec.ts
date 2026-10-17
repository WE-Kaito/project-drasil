import { expect, test, type Page } from '@playwright/test';

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatar: null };

/** Logged-in session without a backend: /api/me mocked, presence goes offline quietly. */
async function loggedIn(page: Page, me: object = tamer) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

test('header shows display name, initials fallback, bell and logout', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header.getByText('Tamer')).toBeVisible();
  await expect(header.getByRole('img', { name: 'Tamer' })).toHaveText('T');
  await expect(header.getByRole('button', { name: 'Notifications' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Logout' })).toBeVisible();
});

test('header shows the Discord avatar image when there is one', async ({ page }) => {
  const avatar = 'https://cdn.discordapp.com/avatars/1/abc.png';
  await page.route(avatar, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      // 1x1 transparent PNG
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );
  await loggedIn(page, { ...tamer, avatar });
  await page.goto('/');
  await expect(page.getByRole('banner').locator('img')).toHaveAttribute('src', avatar);
});

for (const [label, path] of [
  ['Decks', '/decks'],
  ['Training', '/training'],
  ['Lobby', '/lobby'],
] as const) {
  test(`home tile ${label} navigates to ${path}`, async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: label })
      .click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
}

test('/decks and /training are placeholders', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await expect(page.getByText('Coming soon.')).toBeVisible();
  await page.goto('/training');
  await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible();
});

test('/lobby renders icon, count and status without a backend', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/lobby');
  await expect(page.getByRole('img', { name: 'Online users' })).toBeVisible();
  await expect(page.getByTestId('online-count')).toHaveText('0');
  await expect(page.getByRole('status')).toHaveText('Offline');
});

test('desktop: the header is the only blurred layer, content is tint-only', async ({ page }) => {
  await loggedIn(page);
  // getComputedStyle is reached through globalThis: the test tsconfig has no DOM lib.
  // Runs in the page; the pseudo-element comes in as the evaluate argument.
  const backdrop = (el: unknown, pseudo: string | null) =>
    (
      globalThis as unknown as {
        getComputedStyle: (e: unknown, p: string | null) => { backdropFilter: string };
      }
    ).getComputedStyle(el, pseudo).backdropFilter;

  await page.goto('/');
  const headerPane = page
    .getByRole('banner')
    .locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
  expect(await headerPane.evaluate(backdrop, null)).toContain('blur');
  for (const tile of await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button')
    .all()) {
    expect(await tile.evaluate(backdrop, null)).toBe('none');
    // the forked GlassButton keeps its glass on the surface span
    const surface = tile.locator('[data-glass-surface]');
    expect(await surface.evaluate(backdrop, null)).toBe('none');
  }

  await page.goto('/lobby');
  const lobbyPane = page
    .getByRole('list', { name: 'Online users list' })
    .locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]');
  expect(await lobbyPane.evaluate(backdrop, null)).toBe('none');
});

test.describe('mobile 360x740', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('home and lobby have no horizontal scroll', async ({ page }) => {
    await loggedIn(page);
    for (const path of ['/', '/lobby']) {
      await page.goto(path);
      await expect(page.getByRole('banner')).toBeVisible();
      const scrollWidth = await page.evaluate(
        () =>
          (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
            .document.documentElement.scrollWidth,
      );
      expect(scrollWidth).toBeLessThanOrEqual(360);
    }
  });
});
