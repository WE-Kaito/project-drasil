import { expect, test } from '@playwright/test';

const CURSORS = [
  'Arrow_Down.cur',
  'neon-select.cur',
  'blueglass-text.cur',
  'sticker-grab.cur',
  'sticker-grabbing.cur',
];

test('legacy custom cursors: body arrow, neon select on buttons', async ({ page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"x"}' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  await page.goto('/login');
  const button = page.getByRole('button', { name: 'Login with Discord' });
  await expect(button).toBeVisible();
  // String expression: the e2e tsconfig has no DOM lib.
  expect(await page.evaluate<string>('getComputedStyle(document.body).cursor')).toContain(
    '/cursors/Arrow_Down.cur',
  );
  await expect(button).toHaveCSS('cursor', /\/cursors\/neon-select\.cur/);
});

test('the five cursor files are served', async ({ request }) => {
  for (const name of CURSORS) {
    const response = await request.get(`/cursors/${name}`);
    expect(response.status(), name).toBe(200);
    // ICO/CUR header (reserved 0, type 2 = cursor), not the SPA's index.html fallback.
    expect([...(await response.body()).subarray(0, 4)], name).toEqual([0, 0, 2, 0]);
  }
});
