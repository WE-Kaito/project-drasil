import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS;

async function mockLoggedOut(page: Page) {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'unauthenticated' }),
    }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

test('/login shows the headline and the particle egg instead of the ASCII wave', async ({
  page,
}) => {
  await mockLoggedOut(page);
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Project Drasil' })).toBeVisible();
  const egg = page.getByTestId('particle-egg');
  await expect(egg).toBeAttached();
  await expect(egg).toHaveAttribute('data-paused', 'false');
  await expect(page.getByTestId('ascii-wave')).toHaveCount(0);
  // the egg is drawn: some canvas pixels are painted
  // runs in the page (the test tsconfig has no DOM lib)
  type Canvas2d = {
    width: number;
    height: number;
    getContext: (k: '2d') => {
      getImageData: (x: number, y: number, w: number, h: number) => { data: ArrayLike<number> };
    } | null;
  };
  const painted = await egg.evaluate((el) => {
    const canvas = el as unknown as Canvas2d;
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) n++;
    return n;
  });
  expect(painted).toBeGreaterThan(500);
});

test('/login has no horizontal scroll at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockLoggedOut(page);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Login with Discord' })).toBeVisible();
  const overflow = await page.evaluate(() => {
    const root = (
      globalThis as unknown as {
        document: { documentElement: { scrollWidth: number; clientWidth: number } };
      }
    ).document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow).toBe(0);
});

test('leaving /login brings the ASCII wave back', async ({ page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'u1',
        discordId: '1',
        displayName: 'Tamer',
        avatarId: 'pteromon',
      }),
    }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('ascii-wave')).toBeAttached();
  await expect(page.getByTestId('particle-egg')).toHaveCount(0);
});

test('screenshots of /login (E2E_SHOTS)', async ({ page }) => {
  test.skip(!SHOTS, 'E2E_SHOTS not set');
  await mockLoggedOut(page);
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Login with Discord' })).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/login-${w}x${h}-a.png` });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${SHOTS}/login-${w}x${h}-b.png` });
  }
  // hover grab near the egg
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.mouse.move(470, 450);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/login-1440x900-grab.png` });
});
