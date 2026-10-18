import { expect, test, type Page, type Request } from '@playwright/test';

// Length of shared `AVATARS` (the old app's list); shared is not imported into the e2e tsconfig.
const AVATAR_COUNT = 131;
const target = { id: 'guilmon', artist: 'Tortoiseshel' };

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

/**
 * Logged-in session without a backend. GET /api/me returns the current user; PATCH merges the body
 * into it and records each request body.
 */
async function loggedIn(page: Page) {
  let me: Record<string, unknown> = { ...tamer };
  const patches: unknown[] = [];
  await page.route('**/api/me', async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON() as Record<string, unknown>;
      patches.push(body);
      me = { ...me, ...body };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) });
  });
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  return patches;
}

/** Expands the "Avatar selection" accordion and returns the avatar grid. */
async function openPicker(page: Page) {
  await page.getByRole('button', { name: 'Avatar selection' }).click();
  const picker = page.getByRole('group', { name: 'Avatar selection' });
  await expect(picker).toBeVisible();
  return picker;
}

const isPatch = (request: Request) =>
  request.url().endsWith('/api/me') && request.method() === 'PATCH';

test('header avatar + name link to /profile', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Edit profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  const bar = page.getByRole('navigation', { name: 'Page' });
  await expect(bar.getByRole('button', { name: 'Back' })).toBeVisible();
  await expect(bar.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
});

test('avatars render uncropped: no rounding, ring or background', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/profile');
  for (const img of [
    page.getByRole('banner').getByRole('img', { name: 'Tamer' }),
    page.getByRole('main').getByRole('img', { name: 'Tamer' }),
  ]) {
    await expect(img).toHaveAttribute('src', '/avatars/pteromon.png');
    await expect(img).toHaveCSS('border-top-left-radius', '0px');
    await expect(img).toHaveCSS('box-shadow', 'none');
    await expect(img).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(img).toHaveCSS('object-fit', 'contain');
  }
  await expect(page.getByTestId('avatar-edit-overlay')).toHaveCSS('border-top-left-radius', '0px');
});

test('hovering the header avatar reveals the pen overlay', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  const overlay = page.getByTestId('avatar-edit-overlay');
  await expect(overlay).toHaveCSS('opacity', '0');
  await page.getByRole('banner').getByRole('img', { name: 'Tamer' }).hover();
  await expect(overlay).toHaveCSS('opacity', '1');
});

test('avatar accordion: collapsed on load, header toggles it, no sprite loaded while closed', async ({
  page,
}) => {
  await loggedIn(page);
  const sprites: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/avatars/') && !request.url().endsWith('/pteromon.png')) {
      sprites.push(request.url());
    }
  });
  await page.goto('/profile');
  const header = page.getByRole('button', { name: 'Avatar selection' });
  const picker = page.getByRole('group', { name: 'Avatar selection' });
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toBeHidden();
  await page.waitForLoadState('networkidle');
  expect(sprites).toEqual([]);

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('button')).toHaveCount(AVATAR_COUNT);
  await expect(picker.getByRole('button').first()).toBeVisible();

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toBeHidden();
});

test('picker lists every avatar; a click saves it immediately', async ({ page }) => {
  const patches = await loggedIn(page);
  await page.goto('/profile');
  const picker = await openPicker(page);
  await expect(picker.getByRole('button')).toHaveCount(AVATAR_COUNT);
  const button = picker.getByRole('button', { name: target.id, exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  // divergence #1: unselected sprites at full opacity
  await expect(button).toHaveCSS('opacity', '1');
  await expect(button).toHaveAttribute('title', `✒️ ${target.artist}`);
  const request = page.waitForRequest(isPatch);
  await button.click();
  expect((await request).postDataJSON()).toEqual({ avatarId: target.id });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveCSS('opacity', '1');
  await expect(page.getByRole('banner').getByRole('img', { name: 'Tamer' })).toHaveAttribute(
    'src',
    `/avatars/${target.id}.png`,
  );
  expect(patches).toHaveLength(1);
});

test('the avatar grid sits on the neutral (anthracite) glass pane', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/profile');
  const pane = (await openPicker(page)).locator(
    'xpath=ancestor::div[contains(@class,"rounded-3xl")][1]',
  );
  const neutral = await page.evaluate(() =>
    (
      globalThis as unknown as {
        getComputedStyle: (e: unknown) => { getPropertyValue: (n: string) => string };
        document: { documentElement: unknown };
      }
    )
      .getComputedStyle(
        (globalThis as unknown as { document: { documentElement: unknown } }).document
          .documentElement,
      )
      .getPropertyValue('--glass-gradient-neutral')
      .trim(),
  );
  expect(neutral).toContain('rgba(18, 20, 24, 0.28)');
  const image = await pane.evaluate(
    (el) =>
      (
        globalThis as unknown as {
          getComputedStyle: (e: unknown) => { backgroundImage: string };
        }
      ).getComputedStyle(el).backgroundImage,
  );
  // both glare spans dimmed, content untouched
  const opacities = await pane.evaluate((el) =>
    Array.from((el as unknown as { children: ArrayLike<{ tagName: string }> }).children).map(
      (child) => [
        child.tagName,
        (
          globalThis as unknown as { getComputedStyle: (e: unknown) => { opacity: string } }
        ).getComputedStyle(child).opacity,
      ],
    ),
  );
  expect(opacities).toEqual([
    ['SPAN', '0.3'],
    ['SPAN', '0.3'],
    ['DIV', '1'],
  ]);
  expect(image).toBe(
    'linear-gradient(135deg, rgba(18, 20, 24, 0.28) 0%, rgba(14, 16, 20, 0.28) 70%, rgba(20, 22, 26, 0.24) 100%)',
  );
});

test('display name: Save sends the normalized name, Enter submits too', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/profile');
  const input = page.getByLabel('Display name');
  const save = page.getByRole('button', { name: 'Save' });
  await expect(input).toHaveValue('Tamer');
  await expect(save).toBeDisabled();

  await input.fill('  Neo   Tamer ');
  const first = page.waitForRequest(isPatch);
  await save.click();
  expect((await first).postDataJSON()).toEqual({ displayName: 'Neo Tamer' });
  await expect(page.getByRole('banner').getByText('Neo Tamer')).toBeVisible();
  await expect(input).toHaveValue('Neo Tamer');

  await input.fill('Agumon');
  const second = page.waitForRequest(isPatch);
  await input.press('Enter');
  expect((await second).postDataJSON()).toEqual({ displayName: 'Agumon' });
});

test('a too-short name keeps Save disabled', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/profile');
  await page.getByLabel('Display name').fill(' x ');
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('a 400 from the server shows an inline error', async ({ page }) => {
  await loggedIn(page);
  await page.route('**/api/me', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'invalid_display_name' }),
    });
  });
  await page.goto('/profile');
  await page.getByLabel('Display name').fill('Valid Name');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Name must be 2 to 24 characters.');
});

test.describe('mobile 360x740', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('/profile has no horizontal scroll', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/profile');
    await openPicker(page);
    const scrollWidth = await page.evaluate(
      () =>
        (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
          .document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(360);
  });
});
