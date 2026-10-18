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

test('back button: absent on home, present on /lobby, goes to /', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('button', { name: 'Notifications' })).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await page.goto('/lobby');
  await banner.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(banner.getByRole('button', { name: 'Back' })).toHaveCount(0);
});

for (const [label, path] of [
  ['Decks', '/decks'],
  ['Training', '/training'],
  ['Lobby', '/lobby'],
] as const) {
  test(`home tile ${label} navigates to ${path}`, async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: label }).click();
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

// Runs in the page (the test tsconfig has no DOM lib, so getComputedStyle is reached via globalThis).
const style = (el: unknown) =>
  (
    globalThis as unknown as {
      getComputedStyle: (e: unknown) => {
        backdropFilter: string;
        position: string;
        backgroundColor: string;
        backgroundImage: string;
        borderTopLeftRadius: string;
      };
    }
  ).getComputedStyle(el);

const tilePanes = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link').locator('> div');

test('desktop: header is static, tiles and lobby panel are blurred glass', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  expect((await page.getByRole('banner').evaluate(style)).position).not.toBe('sticky');
  for (const pane of await tilePanes(page).all()) {
    expect((await pane.evaluate(style)).backdropFilter).toMatch(/blur\([1-9]/);
  }
  await page.goto('/lobby');
  const lobbyPane = page
    .getByRole('list', { name: 'Online users list' })
    .locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]');
  expect((await lobbyPane.evaluate(style)).backdropFilter).toMatch(/blur\([1-9]/);
});

/** Header spans the viewport edge to edge, without rounded corners. */
async function expectFullBleedHeader(page: Page, viewportWidth: number) {
  await loggedIn(page);
  await page.goto('/lobby');
  const header = page.getByRole('banner');
  const box = await header.boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBe(viewportWidth);
  expect((await header.evaluate(style)).borderTopLeftRadius).toBe('0px');
}

test('desktop: header is full-bleed and square', async ({ page }) => {
  await expectFullBleedHeader(page, page.viewportSize()!.width);
});

test('glass atoms use the token gradient, not the Lightswind white gradient', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const tile = tilePanes(page).first();
  await expect(tile).toBeVisible();
  const image = (await tile.evaluate(style)).backgroundImage;
  expect(image).toContain('135deg');
  expect(image).not.toContain('to bottom');
  const bell = page.getByRole('banner').getByRole('button', { name: 'Notifications' });
  expect((await bell.evaluate(style)).backgroundImage).toContain('135deg');
});

test.describe('mobile 360: no backdrop blur', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('header is full-bleed and square at 360', async ({ page }) => {
    await expectFullBleedHeader(page, 360);
  });

  test('tiles have no effective backdrop blur', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await expect(tilePanes(page)).toHaveCount(3);
    for (const pane of await tilePanes(page).all()) {
      const computed = await pane.evaluate(style);
      expect(computed.backdropFilter).toMatch(/^(none|blur\(0px\))$/);
      // translucent teal tint instead of grey: a real, non-transparent background colour
      expect(computed.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(computed.backgroundColor).not.toBe('transparent');
    }
  });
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
