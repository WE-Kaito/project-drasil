import { expect, test, type Page } from '@playwright/test';

async function mockMe(page: Page, status: number, body: unknown) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
  // No backend in e2e: the presence adapter gets 401 and stays offline; matchmaking is blocked.
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

test('unauthenticated visit to / ends on /login with the login button', async ({ page }) => {
  await mockMe(page, 401, { error: 'unauthenticated' });
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Login with Discord' })).toBeVisible();
});

test('/login renders the panel and the button', async ({ page }) => {
  await mockMe(page, 401, { error: 'unauthenticated' });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Project Drasil' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Login with Discord' })).toBeVisible();
});

test('authenticated visit to /login redirects to / and shows the display name', async ({
  page,
}) => {
  await mockMe(page, 200, { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' });
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('banner').getByText('Tamer')).toBeVisible();
  // Icon only (human 2026-11-11): the accessible name stays, no visible label.
  const logout = page.getByRole('button', { name: 'Logout' });
  await expect(logout).toBeVisible();
  await expect(logout).toHaveText('');
  await expect(logout.locator('svg')).toBeVisible();
});

test('banned user sees the ban reason instead of the login button', async ({ page }) => {
  await mockMe(page, 403, { error: 'banned', reason: 'cheating' });
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert')).toHaveText('This account is banned: cheating');
  await expect(page.getByRole('button', { name: 'Login with Discord' })).toHaveCount(0);
});

test('/login?error=oauth shows the failure line above the login button', async ({ page }) => {
  await mockMe(page, 401, { error: 'unauthenticated' });
  await page.goto('/login?error=oauth');
  await expect(page.getByRole('alert')).toHaveText('Login failed, try again.');
  await expect(page.getByRole('button', { name: 'Login with Discord' })).toBeVisible();
});
