import { expect, test } from '@playwright/test';
import { SHOTS, loggedIn } from './gameFixtures';

test('ascii wave canvas is a fixed, click-through layer and Digicode loads', async ({ page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: '{"error":"unauthenticated"}',
    }),
  );
  await page.goto('/login');
  const canvas = page.getByTestId('ascii-wave');
  await expect(canvas).toHaveCSS('position', 'fixed');
  await expect(canvas).toHaveCSS('pointer-events', 'none');
  await expect(canvas).toHaveAttribute('aria-hidden', 'true');
  // the login button stays clickable above the canvas
  await expect(page.getByRole('button', { name: 'Login with Discord' })).toBeVisible();

  // test tsconfig has no DOM lib: reach `document` through globalThis
  const fontLoaded = await page.evaluate(async () => {
    const doc = (
      globalThis as unknown as {
        document: { fonts: { ready: Promise<unknown>; check: (font: string) => boolean } };
      }
    ).document;
    await doc.fonts.ready;
    return doc.fonts.check('16px Digicode');
  });
  expect(fontLoaded).toBe(true);

  // the canvas is drawn at no more than 0.5x the CSS size (≤ 0.5× DPR)
  const ratio = await canvas.evaluate((el) => {
    const c = el as unknown as { width: number; clientWidth: number };
    return c.width / c.clientWidth;
  });
  expect(ratio).toBeLessThanOrEqual(0.51);
});

test('ascii wave blends into the background (own layer, non-normal blend mode)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await page.goto('/');
  const canvas = page.getByTestId('ascii-wave');
  await expect(canvas).toHaveAttribute('data-paused', 'false');
  await page.waitForTimeout(1500); // a few frames of the wave
  await page.screenshot({ path: `${SHOTS}/wave-home-1920.png` });
  await expect(canvas).not.toHaveCSS('mix-blend-mode', 'normal');
  await expect(canvas).toHaveCSS('mix-blend-mode', 'screen');
  await expect(canvas).toHaveCSS('will-change', 'transform');
});
