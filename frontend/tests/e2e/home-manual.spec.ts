import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS;
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

/** Logged-in session without a backend (as in home-layout.spec.ts). */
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

const scrollWidth = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } }).document
        .documentElement.scrollWidth,
  );

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('Manual opens the dialog: tabs, carousel, Escape', async ({ page }) => {
      await loggedIn(page);
      await page.goto('/');
      const tile = page.getByTestId('manual-tile');
      // one visible bulb: beside the pill on desktop, inside it on phones
      await expect(tile.locator('svg[data-icon="lightbulb"]:visible')).toHaveCount(1);
      await tile.getByRole('button', { name: 'Manual' }).click();
      const dialog = page.getByRole('dialog', { name: 'Manual' });
      await expect(dialog).toBeVisible();

      const tabs = dialog.getByRole('tab');
      await expect(tabs).toHaveText(['Basics', 'Deckbuilding', 'Board']);
      await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
      const panel = dialog.getByRole('tabpanel');
      await expect(panel).toHaveAccessibleName('Basics');

      const active = dialog.locator('[data-testid="manual-slide"][data-active="true"]');
      const dots = dialog.getByRole('button', { name: /^Show screenshot/ });
      await expect(dots).toHaveCount(3);
      await expect(active).toContainText('Basics 1');
      await expect(dots.nth(0)).toHaveAttribute('aria-current', 'true');
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/manual-dialog-${width}.png` });

      await dialog.getByRole('button', { name: 'Next screenshot' }).click();
      await expect(active).toContainText('Basics 2');
      await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
      await dialog.getByRole('button', { name: 'Previous screenshot' }).click();
      await expect(active).toContainText('Basics 1');
      // wraps around backwards
      await dialog.getByRole('button', { name: 'Previous screenshot' }).click();
      await expect(active).toContainText('Basics 3');
      await dots.nth(1).click();
      await expect(active).toContainText('Basics 2');
      // keyboard arrows on the focused carousel
      await dialog.getByRole('region', { name: 'Basics screenshots' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(active).toContainText('Basics 3');
      await page.keyboard.press('ArrowLeft');
      await expect(active).toContainText('Basics 2');
      // the visible slide is the active one (the track slid)
      const box = (await dialog.boundingBox())!;
      await expect(async () => {
        const shown = (await active.boundingBox())!;
        expect(shown.x).toBeGreaterThanOrEqual(box.x);
        expect(shown.x + shown.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
      }).toPass();

      // tabs switch; a new tab starts at its first slide
      await tabs.nth(1).click();
      await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
      await expect(panel).toHaveAccessibleName('Deckbuilding');
      await expect(dots).toHaveCount(4);
      await expect(active).toContainText('Deckbuilding 1');
      await tabs.nth(1).press('ArrowRight');
      await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
      await expect(active).toContainText('Board 1');

      expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    });

    test('Contribute links to the GitHub repository in a new tab', async ({ page }) => {
      await loggedIn(page);
      await page.goto('/');
      const tile = page.getByTestId('contribute-tile');
      await expect(tile.locator('svg[data-icon="github"]:visible')).toHaveCount(1);
      const link = tile.getByRole('link', { name: 'Contribute' });
      await expect(link).toHaveAttribute('href', 'https://github.com/WE-Kaito/project-drasil');
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
      if (SHOTS)
        await page
          .getByTestId('home-footer')
          .screenshot({ path: `${SHOTS}/home-footer-only-${width}.png` });
    });
  });
}
