import { expect, test, type Locator, type Page } from '@playwright/test';
import { EMPTY_STATISTICS, STARTER_DECKS, type DeckDto } from '@drasil/shared';

const SHOTS = process.env.SHOTS_DIR;
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

const deck = (id: string, name: string): DeckDto => ({
  id,
  ownerId: 'u1',
  name,
  main: Array(50).fill('BT1-009'),
  egg: ['ST7-01'],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: { ...EMPTY_STATISTICS, main: 50, egg: 1, digimon: 50, lv3: 50, red: 51 },
  createdAt: '2026-10-18T10:00:00.000Z',
  updatedAt: '2026-10-18T10:00:00.000Z',
});
const DECKS = [
  deck('da', 'Alpha'),
  deck('db', 'Bravo'),
  deck('dc', 'Charlie'),
  deck('dd', 'Delta'),
];
const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/**
 * Logged-in session over a stateful fake of the deck API: `GET /api/decks` serves `server`, and
 * `PUT /api/decks/order` reorders it (or answers `orderStatus` without changing it). Every order
 * request body is recorded.
 */
async function setup(page: Page, { orderStatus = 204 }: { orderStatus?: number } = {}) {
  const server = { decks: [...DECKS] };
  const orders: string[][] = [];
  let listCalls = 0;
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/cards', (route) => route.abort());
  await page.route('**/api/decks', (route) => {
    listCalls++;
    return route.fulfill(json(server.decks));
  });
  await page.route('**/api/decks/starters', (route) => route.fulfill(json([])));
  await page.route('**/api/decks/quota', (route) =>
    route.fulfill(json({ count: server.decks.length, max: 32 })),
  );
  await page.route('**/api/decks/order', async (route) => {
    const { deckIds } = route.request().postDataJSON() as { deckIds: string[] };
    orders.push(deckIds);
    if (orderStatus !== 204) return route.fulfill(json({ error: 'invalid_order' }, orderStatus));
    server.decks = deckIds.map((id) => server.decks.find((d) => d.id === id)!);
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  return { server, orders, listCalls: () => listCalls };
}

const names = (page: Page) =>
  page
    .getByRole('region', { name: 'My decks' })
    .getByRole('article')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
const handle = (page: Page, name: string) => page.getByRole('button', { name: `Reorder ${name}` });

async function center(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Pointer drag from a deck's handle to the centre of another deck's panel. */
async function drag(page: Page, from: string, to: string, { drop = true } = {}) {
  const start = await center(handle(page, from));
  const end = await center(page.getByRole('article', { name: to, exact: true }));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 10, start.y + 10, { steps: 3 });
  await page.mouse.move(end.x, end.y, { steps: 12 });
  if (drop) await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a handle on every own deck, none on starter decks; tile action unchanged', async ({
  page,
}) => {
  const api = await setup(page);
  await page.route('**/api/decks/starters', (route) =>
    route.fulfill(
      json(STARTER_DECKS.slice(0, 2).map((d) => ({ ...deck(d.id, d.name), ownerId: null }))),
    ),
  );
  await page.goto('/decks');
  await expect(page.getByRole('button', { name: /^Reorder / })).toHaveCount(DECKS.length);
  const h = handle(page, 'Alpha');
  await expect(h).toHaveText(':::');
  await expect(h).toHaveAttribute('aria-roledescription', 'sortable');
  // top-right corner of the panel: 2px from the top, 5px from the right of the 286×186 tile
  const tile = (await page.getByTestId('sortable-deck').first().boundingBox())!;
  const hb = (await h.boundingBox())!;
  expect(Math.round(hb.y - tile.y)).toBe(2);
  expect(Math.round(tile.x + tile.width - (hb.x + hb.width))).toBe(5);
  expect([Math.round(hb.width), Math.round(hb.height)]).toEqual([34, 20]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-handles.png` });

  // a click on the handle (no movement) sends nothing
  await h.click();
  await page.waitForTimeout(200);
  expect(api.orders).toEqual([]);

  await page.goto('/decks?view=starter');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Reorder / })).toHaveCount(0);

  await page.goto('/decks');
  await page.getByRole('button', { name: 'Open Bravo' }).click();
  await expect(page).toHaveURL(/\/decks\/db$/);
});

test('pointer drag by the handle reorders and sends exactly one request', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/decks');
  await expect.poll(() => names(page)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
  const listCallsBefore = api.listCalls();

  await drag(page, 'Alpha', 'Charlie', { drop: false });
  const dragged = page.getByTestId('sortable-deck').first();
  await expect(dragged).toHaveAttribute('data-dragging', 'true');
  await expect(handle(page, 'Alpha')).toHaveAttribute('data-dragging', 'true');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-mid-drag.png` });
  await page.mouse.up();

  await expect.poll(() => names(page)).toEqual(['Bravo', 'Charlie', 'Alpha', 'Delta']);
  await page.waitForTimeout(300);
  expect(api.orders).toEqual([['db', 'dc', 'da', 'dd']]);
  // no refetch after a successful reorder
  expect(api.listCalls()).toBe(listCallsBefore);
});

test('dragging the panel body does not start a drag', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/decks');
  const from = await center(page.getByRole('article', { name: 'Alpha', exact: true }));
  const to = await center(page.getByRole('article', { name: 'Charlie', exact: true }));
  await page.mouse.move(from.x, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect(api.orders).toEqual([]);
  expect(await names(page)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
});

test('a drag dropped back on its own place sends nothing', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/decks');
  await drag(page, 'Bravo', 'Bravo');
  await page.waitForTimeout(300);
  expect(api.orders).toEqual([]);
  expect(await names(page)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
});

test('keyboard: Space picks up, arrows move, Space drops', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/decks');
  await handle(page, 'Alpha').focus();
  await page.keyboard.press('Space');
  await expect(handle(page, 'Alpha')).toHaveAttribute('data-dragging', 'true');
  // dnd-kit measures the droppables in the frames after pick-up
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
  await page.keyboard.press('Space');
  await expect.poll(() => names(page)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
  expect(api.orders).toEqual([['db', 'da', 'dc', 'dd']]);

  // Escape cancels without a request
  await handle(page, 'Delta').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  expect(api.orders).toHaveLength(1);
  expect(await names(page)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
});

test('a failed request rolls the order back', async ({ page }) => {
  const api = await setup(page, { orderStatus: 500 });
  await page.goto('/decks');
  await drag(page, 'Alpha', 'Charlie');
  await expect.poll(() => api.orders).toEqual([['db', 'dc', 'da', 'dd']]);
  await expect.poll(() => names(page)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
});

test('the new order survives a reload', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/decks');
  await drag(page, 'Delta', 'Alpha');
  await expect.poll(() => api.orders).toEqual([['dd', 'da', 'db', 'dc']]);
  await page.reload();
  await expect.poll(() => names(page)).toEqual(['Delta', 'Alpha', 'Bravo', 'Charlie']);
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('touch drag on the handle reorders', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/decks');
    const start = await center(handle(page, 'Alpha'));
    const end = await center(page.getByRole('article', { name: 'Bravo', exact: true }));
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    await touch('touchStart', start.x, start.y);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', start.x, start.y + ((end.y + 20 - start.y) * i) / 12);
    }
    await expect(handle(page, 'Alpha')).toHaveAttribute('data-dragging', 'true');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-mobile-drag.png` });
    await touch('touchEnd', end.x, end.y);
    await expect.poll(() => api.orders).toEqual([['db', 'da', 'dc', 'dd']]);
    await expect.poll(() => names(page)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-mobile.png` });
  });
});
