import { expect, test, type Page } from '@playwright/test';
import { STARTER_DECKS, deckStatistics, expandDeck, indexCards } from '@drasil/shared';

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };
const SHOTS = process.env.E2E_SHOTS ?? 'test-results/shots';

/** Own deck as `GET /api/decks` serves it; statistics from an empty index (fallback cards). */
const ownDeck = (id: string, name: string, main: string[]) => {
  const egg = ['ST7-01', 'ST7-01', 'ST7-01', 'ST7-01'];
  return {
    id,
    ownerId: 'u1',
    name,
    main,
    egg,
    coverCardNumber: main[0] ?? 'ST7-09',
    mainSleeveId: 'default',
    eggSleeveId: 'default',
    statistics: deckStatistics(main, egg, indexCards([])),
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };
};

const READY = ownDeck('d-ready', 'Ready Deck', Array<string>(50).fill('ST7-02'));
// BT5-109 is banned: complete, but not ban-list legal.
const RESTRICTED = ownDeck('d-restricted', 'Restricted Deck', [
  ...Array<string>(49).fill('ST7-02'),
  'BT5-109',
]);
const INCOMPLETE = ownDeck('d-incomplete', 'Incomplete Deck', Array<string>(12).fill('ST7-02'));

const STARTERS = STARTER_DECKS.map((deck) => {
  const main = expandDeck(deck.main);
  const egg = expandDeck(deck.egg);
  return {
    id: deck.id,
    ownerId: null,
    name: deck.name,
    main,
    egg,
    coverCardNumber: deck.coverCardNumber,
    mainSleeveId: deck.mainSleeveId,
    eggSleeveId: deck.eggSleeveId,
    statistics: deckStatistics(main, egg, indexCards([])),
  };
});
const STARTER_NAME = STARTERS[0]!.name;

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function loggedIn(page: Page, decks: unknown[] = [READY, RESTRICTED, INCOMPLETE]) {
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/decks', (route) => route.fulfill(json(decks)));
  await page.route('**/api/decks/starters', (route) => route.fulfill(json(STARTERS)));
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

const deckSelect = (page: Page) => page.getByRole('combobox', { name: 'Deck' });
const playButton = (page: Page) => page.getByRole('button', { name: 'Start search' });
const stopButton = (page: Page) => page.getByRole('button', { name: 'Cancel search' });
const format = (page: Page, name: 'Standard' | 'Starter Deck only') =>
  page.getByRole('radio', { name });

async function pickDeck(page: Page, name: string) {
  await deckSelect(page).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('page bar: Game title, Play | Watch tabs in the URL', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    const bar = page.getByRole('navigation', { name: 'Page' });
    await expect(bar.getByRole('heading', { level: 1, name: 'Game' })).toBeVisible();
    const tabs = bar.getByRole('tablist', { name: 'Game view' });
    await expect(tabs.getByRole('tab', { name: 'Play' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: 'Play' })).toBeVisible();

    await tabs.getByRole('tab', { name: 'Watch' }).click();
    await expect(page).toHaveURL(/\/game\?view=watch$/);
    await expect(page.getByRole('tabpanel', { name: 'Watch' })).toContainText('Coming soon');

    // keyboard: arrows move and select
    await tabs.getByRole('tab', { name: 'Watch' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/\/game$/);
    await expect(tabs.getByRole('tab', { name: 'Play' })).toBeFocused();
    await expect(playButton(page)).toBeVisible();
  });

  test('two columns: deck (select + read-only panel) left, Quick Play right', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    const deckCol = (await page.getByTestId('deck-column').boundingBox())!;
    const playCol = (await page.getByTestId('quick-play-column').boundingBox())!;
    expect(Math.abs(deckCol.y - playCol.y)).toBeLessThanOrEqual(1);
    expect(playCol.x).toBeGreaterThan(deckCol.x + deckCol.width - 1);

    await expect(deckSelect(page)).toHaveText('Ready Deck');
    const panel = page.getByRole('article', { name: 'Ready Deck' });
    await expect(panel).toBeVisible();
    // read-only: no open / use action on the tile
    await expect(panel.getByRole('button')).toHaveCount(0);
    await expect(format(page, 'Standard')).toBeChecked();
    await expect(playButton(page)).toBeEnabled();
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-idle.png` });
  });

  test('Standard: restricted deck blocked, incomplete deck not selectable', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await deckSelect(page).click();
    await expect(
      page.getByRole('option', { name: 'Incomplete Deck (incomplete)' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await page.getByRole('option', { name: 'Restricted Deck', exact: true }).click();
    await expect(page.getByRole('article', { name: 'Restricted Deck' })).toBeVisible();
    await expect(playButton(page)).toBeDisabled();
    await expect(page.getByText('Pick a complete, ban-list-legal deck')).toBeVisible();

    // a starter deck is complete and legal: Standard may use it
    await pickDeck(page, STARTER_NAME);
    await expect(playButton(page)).toBeEnabled();
  });

  test('Standard: only an incomplete own deck and no starters → no search', async ({ page }) => {
    await loggedIn(page, [INCOMPLETE]);
    await page.route('**/api/decks/starters', (route) => route.fulfill(json([])));
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Pick a deck');
    await expect(playButton(page)).toBeDisabled();
    await expect(page.getByText('Pick a complete, ban-list-legal deck')).toBeVisible();
  });

  test('Starter Deck only: own decks blocked, a starter deck may search', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    // the native radio is visually hidden: click its label like a user
    await page.getByText('Starter Deck only', { exact: true }).click();
    await expect(playButton(page)).toBeDisabled();
    await expect(page.getByText('Pick a starter deck')).toBeVisible();
    await pickDeck(page, STARTER_NAME);
    await expect(playButton(page)).toBeEnabled();
    await expect(page.getByText('Pick a starter deck')).toHaveCount(0);
  });

  test('search: stop icon, spinner, status text, locked inputs; cancel returns to idle', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await playButton(page).click();
    await expect(stopButton(page)).toBeVisible();
    await expect(stopButton(page).locator('svg[data-icon="circle-stop"]')).toHaveCount(1);
    await expect(page.getByTestId('search-spinner')).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Searching for players…' }),
    ).toBeVisible();
    await expect(deckSelect(page)).toBeDisabled();
    await expect(format(page, 'Standard')).toBeDisabled();
    await expect(format(page, 'Starter Deck only')).toBeDisabled();
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-searching.png` });

    await stopButton(page).click();
    await expect(playButton(page)).toBeVisible();
    await expect(playButton(page).locator('svg[data-icon="circle-play"]')).toHaveCount(1);
    await expect(page.getByTestId('search-spinner')).toHaveCount(0);
    await expect(page.getByText('Searching for players…')).toHaveCount(0);
    await expect(deckSelect(page)).toBeEnabled();
    await expect(format(page, 'Starter Deck only')).toBeEnabled();
  });

  test('last format and deck are remembered', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    // the native radio is visually hidden: click its label like a user
    await page.getByText('Starter Deck only', { exact: true }).click();
    await pickDeck(page, STARTER_NAME);
    await page.reload();
    await expect(format(page, 'Starter Deck only')).toBeChecked();
    await expect(deckSelect(page)).toHaveText(STARTER_NAME);
  });

  test('leaving the page cancels the search', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await playButton(page).click();
    await expect(stopButton(page)).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('button', { name: 'Back' })
      .click();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Game' })
      .click();
    await expect(playButton(page)).toBeVisible();
  });
});

test.describe('mobile 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('columns stack, no horizontal scroll; status dot without visible label', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    const deckCol = (await page.getByTestId('deck-column').boundingBox())!;
    const playCol = (await page.getByTestId('quick-play-column').boundingBox())!;
    expect(playCol.y).toBeGreaterThanOrEqual(deckCol.y + deckCol.height - 1);
    expect(Math.abs(playCol.x - deckCol.x)).toBeLessThanOrEqual(1);
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(390);
    const status = page.getByRole('banner').getByRole('status');
    await expect(status).toHaveText('Offline');
    await expect(status.getByText('Offline')).toHaveClass(/max-sm:sr-only/);
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-idle.png`, fullPage: true });

    await playButton(page).click();
    await expect(page.getByText('Searching for players…')).toBeVisible();
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-searching.png`, fullPage: true });
  });
});
