import { expect, test, type Page, type Request } from '@playwright/test';

// Length of shared `AVATARS` (the old app's list); shared is not imported into the e2e tsconfig.
const AVATAR_COUNT = 131;
const target = { id: 'guilmon', artist: 'Tortoiseshel' };

const DISCORD_URL = 'https://cdn.discordapp.com/avatars/1/abc.png?size=128';

const tamer = {
  id: 'u1',
  discordId: '1',
  displayName: 'Tamer',
  avatarId: 'pteromon',
  winsStandard: 12,
  winsStarter: 3,
  winsTotal: 15,
  gamesPlayed: 20,
  useDiscordAvatar: false,
  discordAvatarUnlocked: false,
  discordAvatarUrl: DISCORD_URL,
};

/**
 * Logged-in session without a backend. GET /api/me returns the current user; PATCH merges the body
 * into it and records each request body. The Discord CDN answers with a local sprite.
 */
async function loggedIn(page: Page, overrides: Record<string, unknown> = {}) {
  let me: Record<string, unknown> = { ...tamer, ...overrides };
  await page.route('https://cdn.discordapp.com/**', (route) =>
    route.fulfill({ path: 'public/avatars/airdramon.png' }),
  );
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
});

test('hovering the header profile link makes the name glow, no pen overlay', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/');
  await expect(page.getByTestId('avatar-edit-overlay')).toHaveCount(0);
  const name = page.getByTestId('header-name');
  await expect(name).toHaveCSS('text-shadow', 'none');
  await page.getByRole('banner').getByRole('img', { name: 'Tamer' }).hover();
  await expect(name).not.toHaveCSS('text-shadow', 'none');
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
    // `none`: the light mode's shade layer (`--glass-shade`), empty in dark mode
    'none, linear-gradient(135deg, rgba(18, 20, 24, 0.28) 0%, rgba(14, 16, 20, 0.28) 70%, rgba(20, 22, 26, 0.24) 100%)',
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

test('a taken name (409 name_taken) marks the input and says so; editing clears it (ADR-075)', async ({
  page,
}) => {
  await loggedIn(page);
  await page.route('**/api/me', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'name_taken' }),
    });
  });
  await page.goto('/profile');
  const input = page.getByRole('textbox', { name: 'Display name' });
  await input.fill('kaito');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('This name is already taken.');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveAccessibleDescription('This name is already taken.');
  const pill = page.locator('div:has(> div > input#display-name)');
  // red-400 at 80 % (Chromium reports Tailwind v4 colours in oklab).
  await expect(pill).toHaveCSS(
    'border-top-color',
    /oklab\(0\.704 .*\/ 0\.8\)|rgba\(248, 113, 113, 0\.8\)/,
  );
  await page.screenshot({
    path: `${process.env.E2E_SHOTS ?? 'test-results/shots'}/profile-name-taken.png`,
  });
  await input.fill('Kaito7');
  await expect(input).not.toHaveAttribute('aria-invalid');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test.describe('mobile 360x740', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('the single wins line stays inside the card', async ({ page }) => {
    await loggedIn(page, { winsStandard: 12345, winsStarter: 6789, winsTotal: 19134 });
    await page.goto('/profile');
    const wins = page.getByTestId('profile-wins');
    await expect(wins).toHaveText('Wins: 19134');
    const card = (await page.getByRole('main').locator('div.p-5').first().boundingBox())!;
    const line = (await wins.boundingBox())!;
    expect(line.x).toBeGreaterThanOrEqual(card.x);
    expect(line.x + line.width).toBeLessThanOrEqual(card.x + card.width);
    await page.screenshot({
      path: `${process.env.E2E_SHOTS ?? 'test-results/shots'}/profile-360.png`,
    });
  });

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

// ------------------------------------------------- profile card and Discord avatar (#103, ADR-065)

const DISPLAY_NAME_SHOT = `${process.env.E2E_SHOTS ?? 'test-results/shots'}`;

test('profile card: no visible "Display name" label, input top = avatar top, total wins line at the avatar bottom', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/profile');
  const card = page.getByRole('main').locator('div.p-5').first();
  await expect(card.getByText('Display name', { exact: true })).toHaveCount(0);
  await expect(page.locator('label[for="display-name"]')).toHaveCount(0);
  const input = page.getByRole('textbox', { name: 'Display name' });
  await expect(input).toHaveValue('Tamer');
  const avatar = (await page.getByRole('main').getByRole('img', { name: 'Tamer' }).boundingBox())!;
  // the visible field is the glass pill around the native input
  const field = (await input
    .locator('xpath=ancestor::*[contains(@class,"h-11")][1]')
    .boundingBox())!;
  expect(Math.abs(field.y - avatar.y)).toBeLessThanOrEqual(1);
  const wins = page.getByTestId('profile-wins');
  // one total line (human 2026-11-08), no per-format parts
  await expect(wins).toHaveText('Wins: 15');
  await expect(wins.locator('span')).toHaveCount(0);
  const line = (await wins.boundingBox())!;
  expect(Math.abs(line.y + line.height - (avatar.y + avatar.height))).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${DISPLAY_NAME_SHOT}/profile-card.png` });
});

test('Discord avatar option locked: disabled with the unlock hint, the accordion still works', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/profile');
  const option = page.getByRole('checkbox', { name: 'Use Discord avatar' });
  await expect(option).toBeDisabled();
  await expect(option).not.toBeChecked();
  await expect(page.getByText('Unlocks at 25 wins')).toBeVisible();
  await expect(option).toHaveAccessibleDescription('Unlocks at 25 wins');
  // above the avatar selection
  const optionBox = (await page.getByText('Use Discord avatar').boundingBox())!;
  const accordion = page.getByRole('button', { name: 'Avatar selection' });
  expect(optionBox.y).toBeLessThan((await accordion.boundingBox())!.y);
  await expect(accordion).toBeEnabled();
  await openPicker(page);
});

test('Discord avatar option unlocked: checking saves it, disables the accordion and shows the round Discord avatar', async ({
  page,
}) => {
  const patches = await loggedIn(page, { discordAvatarUnlocked: true, winsStandard: 100 });
  await page.goto('/profile');
  const option = page.getByRole('checkbox', { name: 'Use Discord avatar' });
  await expect(option).toBeEnabled();
  await expect(page.getByText('Unlocks at 25 wins')).toHaveCount(0);
  const accordion = page.getByRole('button', { name: 'Avatar selection' });
  await accordion.click();
  await expect(page.getByRole('group', { name: 'Avatar selection' })).toBeVisible();

  const request = page.waitForRequest(isPatch);
  await page.getByText('Use Discord avatar').click();
  expect((await request).postDataJSON()).toEqual({ useDiscordAvatar: true });
  await expect(option).toBeChecked();
  await expect(accordion).toBeDisabled();
  await expect(accordion).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('group', { name: 'Avatar selection' })).toBeHidden();

  const preview = page.getByTestId('profile-discord-avatar');
  await expect(preview).toHaveAttribute('src', DISCORD_URL);
  await expect(preview).toHaveAttribute('alt', 'Tamer');
  await expect(preview).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(preview).not.toHaveCSS('border-top-left-radius', '0px');
  // the board's 5 px glass ring (human 2026-11-07, #103 (f) revised)
  await expect(preview).toHaveCSS('border-top-width', '5px');
  await expect(preview).toHaveCSS('border-top-style', 'solid');
  // the header shows it too: round, no ring, the sprite's 36 px
  const header = page.getByRole('banner').getByRole('img', { name: 'Tamer' });
  await expect(header).toHaveAttribute('src', DISCORD_URL);
  await expect(header).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(header).toHaveCSS('border-top-width', '0px');
  await expect(header).toHaveCSS('box-shadow', 'none');
  await expect(header).not.toHaveCSS('border-top-left-radius', '0px');
  const headerBox = (await header.boundingBox())!;
  expect(headerBox.width).toBe(36);
  expect(headerBox.height).toBe(36);
  await page
    .getByRole('banner')
    .screenshot({ path: `${DISPLAY_NAME_SHOT}/header-discord-avatar.png` });
  await page.screenshot({ path: `${DISPLAY_NAME_SHOT}/profile-discord-avatar.png` });

  const off = page.waitForRequest(isPatch);
  await page.getByText('Use Discord avatar').click();
  expect((await off).postDataJSON()).toEqual({ useDiscordAvatar: false });
  await expect(accordion).toBeEnabled();
  await expect(header).toHaveAttribute('src', '/avatars/pteromon.png');
  expect(patches).toHaveLength(2);
});
