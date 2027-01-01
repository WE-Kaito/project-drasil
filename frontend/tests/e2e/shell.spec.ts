import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS ?? 'test-results/shots';

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

/** Logged-in session without a backend: /api/me mocked, presence goes offline quietly. */
async function loggedIn(page: Page, me: object = tamer) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

test('header shows display name, default avatar, friends and logout', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header.getByText('Tamer')).toBeVisible();
  await expect(header.getByRole('img', { name: 'Tamer' })).toHaveAttribute(
    'src',
    '/avatars/pteromon.png',
  );
  await expect(header.getByRole('button', { name: 'Friends', exact: true })).toBeVisible();
  const logout = header.getByRole('button', { name: 'Logout' });
  await expect(logout).toBeVisible();
  // the dialogs' red filled button (human 2026-11-12)
  expect(
    await logout.evaluate((el) => (globalThis as any).getComputedStyle(el).backgroundImage),
  ).toContain('rgba(239, 68, 68, 0.55)');
});

test('header shows the selected avatar sprite', async ({ page }) => {
  await loggedIn(page, { ...tamer, avatarId: 'guilmon' });
  await page.goto('/');
  await expect(page.getByRole('banner').getByRole('img', { name: 'Tamer' })).toHaveAttribute(
    'src',
    '/avatars/guilmon.png',
  );
});

test('back button: absent on home, in the page bar on /game, goes to /', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('button', { name: 'Friends', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Page' })).toHaveCount(0);
  await page.goto('/game');
  await expect(banner.getByRole('button', { name: 'Back' })).toHaveCount(0);
  const bar = page.getByRole('navigation', { name: 'Page' });
  await expect(bar.getByRole('heading', { level: 1, name: 'Game' })).toBeVisible();
  await bar.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
});

for (const [label, path] of [
  ['Game', '/game'],
  ['Decks', '/decks'],
  ['Playground', '/playground'],
  ['Custom Cards', '/custom-card'],
] as const) {
  test(`home tile ${label} navigates to ${path}`, async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: label, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
}

test('home tile Playground shows the vial icon', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const tile = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Playground' });
  await expect(tile.locator('svg[data-icon="vial"]')).toHaveCount(1);
});

// /decks is covered by decks.spec.ts.
test('/training redirects to the playground', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/training');
  await expect(page).toHaveURL(/\/playground$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Playground' })).toBeVisible();
});

test('/test (the former name) redirects to /playground', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/test');
  await expect(page).toHaveURL(/\/playground$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Playground' })).toBeVisible();
});

test('/lobby redirects to /game', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/lobby');
  await expect(page).toHaveURL(/\/game$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Game' })).toBeVisible();
});

test('header shows the own presence status (offline without a backend), no players list', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/game');
  const status = page.getByRole('banner').getByRole('status');
  await expect(status).toHaveText('Offline');
  await expect(status).toHaveAttribute('data-status', 'offline');
  // The online players list and count are gone from the UI (human 2026-11-04).
  await expect(page.getByRole('list', { name: 'Online users list' })).toHaveCount(0);
  await expect(page.getByTestId('online-count')).toHaveCount(0);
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

test('desktop: header is static, tiles are blurred glass; the Quick Play card is a tint-only tile', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/');
  expect((await page.getByRole('banner').evaluate(style)).position).not.toBe('sticky');
  for (const pane of await tilePanes(page).all()) {
    expect((await pane.evaluate(style)).backdropFilter).toMatch(/blur\([1-9]/);
  }
  await page.goto('/game');
  // the board fields' underlay (GlassTile, human 2026-11-08): token gradient, no backdrop blur
  const lobbyPane = page.getByTestId('quick-play-column');
  const lobby = await lobbyPane.evaluate(style);
  expect(lobby.backdropFilter === 'none' || lobby.backdropFilter === '').toBe(true);
  expect(lobby.backgroundImage).toContain('135deg');
});

/** Header spans the viewport edge to edge, without rounded corners. */
async function expectFullBleedHeader(page: Page, viewportWidth: number) {
  await loggedIn(page);
  await page.goto('/game');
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
  const bell = page.getByRole('banner').getByRole('button', { name: 'Friends', exact: true });
  expect((await bell.evaluate(style)).backgroundImage).toContain('135deg');
});

test('glass buttons take the page-bar toggle look: no glare, token shadows (ADR-073)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loggedIn(page);
  await page.goto('/game');
  const header = page.getByRole('banner');
  const bar = page.getByRole('navigation', { name: 'Page' });
  const buttons = [
    header.getByRole('button', { name: 'Friends', exact: true }),
    header.getByRole('button', { name: 'Logout' }),
    bar.getByRole('button', { name: 'Back' }),
  ];
  const shadowOf = (name: string) =>
    page.evaluate<string, string>((n) => {
      const g = globalThis as unknown as {
        document: { createElement(t: string): { style: { boxShadow: string } }; body: unknown };
        getComputedStyle(e: unknown): { boxShadow: string };
      };
      const probe = g.document.createElement('div');
      probe.style.boxShadow = `var(${n})`;
      (g.document.body as { appendChild(e: unknown): void }).appendChild(probe);
      return g.getComputedStyle(probe).boxShadow;
    }, name);
  const boxShadow = (el: unknown) =>
    (
      globalThis as unknown as { getComputedStyle(e: unknown): { boxShadow: string } }
    ).getComputedStyle(el).boxShadow;
  const rest = await shadowOf('--glass-button-shadow');
  const hover = await shadowOf('--glass-button-shadow-hover');
  expect(rest).not.toBe('none');
  for (const button of buttons) {
    // the two Lightswind glare spans are hidden, the content span stays
    const spans = await button.evaluate((el) =>
      Array.from((el as unknown as { children: ArrayLike<unknown> }).children).map(
        (c) =>
          (
            globalThis as unknown as { getComputedStyle(e: unknown): { display: string } }
          ).getComputedStyle(c).display,
      ),
    );
    expect(spans.slice(0, 2)).toEqual(['none', 'none']);
    expect(spans[2]).not.toBe('none');
    // Tailwind prefixes its (empty) ring / inset-ring layers
    await expect.poll(() => button.evaluate(boxShadow)).toContain(rest);
    await expect(button).toHaveCSS('background-image', /135deg|linear-gradient/);
  }
  await buttons[1]!.hover();
  await expect.poll(() => buttons[1]!.evaluate(boxShadow)).toContain(hover);
  await page.mouse.move(0, 400);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: `${SHOTS}/glass-buttons-1440-header-page-bar.png`,
    clip: { x: 0, y: 0, width: 1440, height: 130 },
  });
});

// The economic glass needs a touch device (human 2026-11-05): a phone, not a narrow mouse window.
test.describe('mobile 360 (touch): no backdrop blur', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('header is full-bleed and square at 360', async ({ page }) => {
    await expectFullBleedHeader(page, 360);
  });

  test('tiles have no effective backdrop blur', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    // four tiles and the starter decks link (human 2027-01-01)
    await expect(tilePanes(page)).toHaveCount(5);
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

  test('home and game lobby have no horizontal scroll', async ({ page }) => {
    await loggedIn(page);
    for (const path of ['/', '/game', '/game?view=watch']) {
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

test('League Spartan is the default font and loads', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  await expect(page.getByRole('banner')).toBeVisible();
  const font = await page.evaluate(async () => {
    const { document, getComputedStyle } = globalThis as unknown as {
      document: {
        body: unknown;
        fonts: { load: (f: string) => Promise<unknown>; check: (f: string) => boolean };
      };
      getComputedStyle: (e: unknown) => { fontFamily: string };
    };
    await document.fonts.load('16px "League Spartan"');
    return {
      family: getComputedStyle(document.body).fontFamily,
      loaded: document.fonts.check('16px "League Spartan"'),
    };
  });
  expect(font.family.startsWith('"League Spartan"')).toBe(true);
  expect(font.loaded).toBe(true);
});
