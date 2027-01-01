import { expect, test, type Page } from '@playwright/test';
import {
  EMPTY_STATISTICS,
  FALLBACK_CARD,
  STARTER_DECKS,
  expandDeck,
  starterDeckSlug,
  type DeckDto,
} from '@drasil/shared';

const SHOTS = process.env.E2E_SHOTS;
/** A normal user, no admin. */
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };
const YUKINAMON = STARTER_DECKS.find((d) => d.id === 'starter-yukinamon')!;

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** The card list: Yukinamon's cards, minimal. */
const CARDS = [...YUKINAMON.main, ...YUKINAMON.egg].map(({ card }) => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: card,
  cardNumber: card,
  name: card,
  imgUrl: `https://web-garage.takaotaku.de/${card}.webp`,
  cardType: YUKINAMON.egg.some((e) => e.card === card) ? 'Digi-Egg' : 'Digimon',
}));

const STARTERS = STARTER_DECKS.map((deck) => ({
  ...deck,
  ownerId: null,
  main: expandDeck(deck.main),
  egg: expandDeck(deck.egg),
  statistics: EMPTY_STATISTICS,
  allowedFormats: ['standard', 'unlimited'],
}));

const OWN: DeckDto = {
  id: 'd1',
  ownerId: 'u1',
  name: 'Own Deck',
  main: [],
  egg: [],
  coverCardNumber: 'ST7-09',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: EMPTY_STATISTICS,
  allowedFormats: [],
  isPublic: false,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
};

async function loggedIn(page: Page) {
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/cards', (route) => route.fulfill(json(CARDS)));
  await page.route('**/api/decks', (route) => route.fulfill(json([OWN])));
  await page.route('**/api/decks/*', (route) => {
    const url = route.request().url();
    if (url.endsWith('/starters')) return route.fulfill(json(STARTERS));
    if (url.endsWith('/quota')) return route.fulfill(json({ count: 1, max: 32 }));
    return route.fulfill(json({ error: 'not_found' }, 404));
  });
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route(/^https:\/\/([a-z0-9-]+\.)?discord\.com\//, (route) => route.abort());
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

const overflow = (page: Page) =>
  page.evaluate(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  ) as Promise<number>;
const bar = (page: Page) => page.getByRole('navigation', { name: 'Page' });

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height } });

    test('/starter-decks: every starter deck as a tile, back to home', async ({ page }) => {
      await loggedIn(page);
      await page.goto('/starter-decks');
      await expect(page.getByRole('heading', { level: 1, name: 'Starter Decks' })).toBeVisible();
      await expect(page.getByRole('article')).toHaveCount(STARTER_DECKS.length);
      for (const { name } of STARTER_DECKS)
        await expect(page.getByRole('article', { name, exact: true })).toBeVisible();
      await expect(page.getByTestId('deck-inner-action')).toHaveCount(STARTER_DECKS.length);
      // its own page: no My Decks / Browse switch
      await expect(bar(page).getByRole('switch')).toHaveCount(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      if (SHOTS) {
        await page.waitForTimeout(1200); // the title's decode
        await page.screenshot({ path: `${SHOTS}/starter-decks-${width}.png` });
      }
      await bar(page).getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/:\d+\/$/);
    });

    test('home: the seedling link at the right end of the Decks slot', async ({ page }) => {
      await loggedIn(page);
      await page.goto('/');
      const nav = page.getByRole('navigation', { name: 'Main' });
      const tile = nav.getByRole('link', { name: 'Decks', exact: true });
      const link = nav.getByRole('link', { name: 'Starter decks', exact: true });
      await expect(link).toHaveAttribute('title', 'Starter decks');
      await expect(link).toHaveText('');
      const t = (await tile.boundingBox())!;
      const l = (await link.boundingBox())!;
      const slot = (await page.getByTestId('decks-slot').boundingBox())!;
      const other = (await nav.getByRole('link', { name: 'Playground' }).boundingBox())!;
      // the slot is as large as a plain tile; tile and link fill it side by side
      expect(Math.abs(slot.width - other.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(slot.height - other.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(t.x - slot.x)).toBeLessThanOrEqual(0.5);
      expect(l.x).toBeGreaterThan(t.x + t.width);
      expect(Math.abs(l.x + l.width - (slot.x + slot.width))).toBeLessThanOrEqual(0.5);
      expect(Math.abs(l.height - t.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(l.width - l.height)).toBeLessThanOrEqual(0.5);
      // the label is not cut off
      const cut = await tile.locator('span').evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(cut).toBeLessThanOrEqual(0);
      // no colour of its own: the icon looks like the tile's
      const color = (el: unknown) =>
        (
          globalThis as unknown as { getComputedStyle: (e: unknown) => { color: string } }
        ).getComputedStyle(el).color;
      const icon = await link.locator('svg[data-icon="seedling"]').evaluate(color);
      expect(icon).toBe(await tile.locator('svg').evaluate(color));
      expect(icon).not.toBe('rgb(218, 165, 32)');
      await expect(page.locator('a a, a button')).toHaveCount(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-${width}.png` });

      await expect(tile).toHaveAttribute('href', '/decks');
      await link.click();
      await expect(page).toHaveURL(/\/starter-decks$/);
    });
  });
}

test('SEE opens the deck read-only; Back returns to the list', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/starter-decks');
  await page.getByRole('button', { name: `See ${YUKINAMON.name}` }).click();
  await expect(page).toHaveURL(/\/starter-decks\/yukinamon$/);
  await expect(page.getByRole('heading', { level: 1, name: YUKINAMON.name })).toBeVisible();
  await expect(page.getByTestId('deck-stack').first()).toBeVisible();
  // view-only: no editor controls, but the export / add dialog
  await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete deck' })).toHaveCount(0);
  await expect(bar(page).getByRole('button', { name: /^save/i })).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Import / Export' }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Add to my collection' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/starter-decks$/);
});

test('an unknown slug: "Deck not found" with a link back to the list', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/starter-decks/nope');
  await expect(page.getByRole('alert')).toHaveText('Deck not found');
  await page.getByRole('link', { name: 'Back to starter decks' }).click();
  await expect(page).toHaveURL(/\/starter-decks$/);
});

test('old links /decks/starter-… lead to the new page, replacing the entry', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  await expect(page.getByRole('article', { name: 'Own Deck' })).toBeVisible();
  for (const deck of STARTER_DECKS.slice(0, 2)) {
    await page.goto(`/decks/${deck.id}`);
    await expect(page).toHaveURL(new RegExp(`/starter-decks/${starterDeckSlug(deck.id)}$`));
    await expect(page.getByRole('heading', { level: 1, name: deck.name })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/decks$/);
  }
  await page.goto('/decks/starter-nope');
  await expect(page).toHaveURL(/\/starter-decks\/nope$/);
  await expect(page.getByRole('alert')).toHaveText('Deck not found');
});

test('/decks holds only the own decks: no starter handle, no starter tiles', async ({ page }) => {
  await loggedIn(page);
  const calls: string[] = [];
  page.on('request', (request) => calls.push(request.url()));
  for (const path of ['/decks', '/decks?view=starter']) {
    await page.goto(path);
    await expect(page.getByRole('region', { name: 'My decks' }).getByRole('article')).toHaveCount(
      1,
    );
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /starter/i })).toHaveCount(0);
  }
  expect(calls.filter((url) => url.endsWith('/api/decks/starters'))).toEqual([]);
});
