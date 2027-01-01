import { expect, test, type Page } from '@playwright/test';
import { expectPlaygroundRunning, loggedIn, startGame } from './gameFixtures';

/**
 * A new game starts without a selected card (human 2026-12-31): the card details show nothing
 * after a restart and after entering the playground again.
 */
const details = (page: Page) => page.getByRole('complementary', { name: 'Card details' });
const handCard = (page: Page) => page.locator('[data-testid="hand"] > [data-uid]').first();
const selection = (page: Page) =>
  page.evaluate<string | null>(
    `(async () => (await import('/src/state/cardSelectionStore.ts')).cardSelectionStore.getSnapshot().selectedId)()`,
  );

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loggedIn(page);
  await startGame(page, 'own');
});

/** Selects the first hand card: its image stays in the details after the pointer left. */
async function select(page: Page) {
  await handCard(page).click();
  await page.mouse.move(5, 5);
  await expect(details(page).getByRole('img').first()).toBeVisible();
  expect(await selection(page)).not.toBeNull();
}

test('a restart clears the selected card', async ({ page }) => {
  await select(page);
  await page.getByRole('button', { name: 'Restart' }).click();
  await expectPlaygroundRunning(page);
  await expect(details(page).getByRole('img')).toHaveCount(0);
  expect(await selection(page)).toBeNull();
});

test('entering the playground again clears the selected card', async ({ page }) => {
  await select(page);
  // leave to the home page and come back without a reload: the selection store lives on
  await page
    .getByRole('navigation', { name: 'Page' })
    .getByRole('button', { name: 'Back' })
    .click();
  await expect(page).toHaveURL(/\/$/);
  expect(await selection(page)).not.toBeNull();
  await page.getByRole('link', { name: 'Playground' }).click();
  await expectPlaygroundRunning(page);
  await expect(details(page).getByRole('img')).toHaveCount(0);
  expect(await selection(page)).toBeNull();
});
