import { expect, test, type Page } from '@playwright/test';

function mockMe(page: Page, status: number, body: unknown) {
  return page.route('**/api/me', (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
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
  await mockMe(page, 200, { id: 'u1', discordId: '1', displayName: 'Tamer', avatar: null });
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Logged in as Tamer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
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
