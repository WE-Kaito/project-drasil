import { expect, test, type Locator, type Page } from '@playwright/test';
import { EMPTY_STATISTICS, STARTER_DECKS, type DeckDto } from '@drasil/shared';

const SHOTS = process.env.E2E_SHOTS ?? process.env.SHOTS_DIR;
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

const deck = (
  id: string,
  name: string,
  over: Partial<Pick<DeckDto, 'main' | 'allowedFormats'>> = {},
): DeckDto => ({
  id,
  ownerId: 'u1',
  name,
  main: Array(50).fill('BT1-009'),
  egg: ['ST7-01'],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: { ...EMPTY_STATISTICS, main: 50, egg: 1, digimon: 50, lv3: 50, red: 51 },
  allowedFormats: ['standard', 'unlimited'],
  isPublic: false,
  createdAt: '2026-10-18T10:00:00.000Z',
  updatedAt: '2026-10-18T10:00:00.000Z',
  ...over,
});
// Alpha: 50 copies of one card (no Highlander, no Pauper: the fixture's server said so);
// Bravo: every format; Charlie: 12 cards; Delta: a banned card (Unlimited only).
const DECKS = [
  deck('da', 'Alpha'),
  deck('db', 'Bravo', { allowedFormats: ['standard', 'unlimited', 'highlander', 'pauper'] }),
  deck('dc', 'Charlie', { main: Array(12).fill('BT1-009'), allowedFormats: [] }),
  deck('dd', 'Delta', {
    main: [...Array(49).fill('BT1-009'), 'BT5-109'],
    allowedFormats: ['unlimited'],
  }),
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
/** The whole tile is the drag source (human 2026-11-09). */
const tile = (page: Page, name: string) =>
  page
    .getByTestId('sortable-deck')
    .filter({ has: page.getByRole('article', { name, exact: true }) });

async function center(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Computed style property of a locator's element (the spec tsconfig has no DOM lib). */
const cssOf = (loc: Locator, prop: string) =>
  loc.evaluate(
    (el, p) => (globalThis as any).getComputedStyle(el).getPropertyValue(p) as string,
    prop,
  );

/** Pointer drag from the middle of a deck's tile (its cover) to the centre of another tile. */
async function drag(page: Page, from: string, to: string, { drop = true } = {}) {
  const start = await center(tile(page, from));
  const end = await center(tile(page, to));
  await page.mouse.move(start.x - 60, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 50, start.y + 10, { steps: 3 });
  await page.mouse.move(end.x, end.y, { steps: 12 });
  if (drop) await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.describe('desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('tiles: no handle, format icons, the edit button on the top edge, grab cursors', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/decks');
    await expect(page.getByTestId('sortable-deck')).toHaveCount(DECKS.length);
    await expect(page.getByText(':::')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Reorder / })).toHaveCount(0);
    // the old ready chip is gone
    await expect(page.locator('[data-readiness]')).toHaveCount(0);

    // Format icons, a 2×2 grid (human 2026-11-11): Standard | Unlimited over Highlander | Pauper;
    // aquamarine / coral.
    const icons = (name: string) => tile(page, name).getByTestId('deck-formats').getByRole('img');
    await expect(icons('Alpha')).toHaveCount(4);
    expect(
      await icons('Alpha').evaluateAll((els) => els.map((el) => el.getAttribute('data-format'))),
    ).toEqual(['standard', 'unlimited', 'highlander', 'pauper']);
    const label = (name: string) =>
      icons(name).evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    expect(await label('Alpha')).toEqual([
      'Standard: allowed',
      'Unlimited: allowed',
      'Highlander: not allowed (duplicate cards)',
      'Pauper: not allowed (rare cards)',
    ]);
    expect(await label('Bravo')).toEqual([
      'Standard: allowed',
      'Unlimited: allowed',
      'Highlander: allowed',
      'Pauper: allowed',
    ]);
    expect((await label('Charlie')).every((l) => l?.endsWith('(main deck not 50 cards)'))).toBe(
      true,
    );
    expect(await label('Delta')).toEqual([
      'Standard: not allowed (banned / restricted cards)',
      'Unlimited: allowed',
      'Highlander: not allowed (banned / restricted cards)',
      'Pauper: not allowed (banned / restricted cards)',
    ]);
    const colours = await icons('Alpha').evaluateAll((els) =>
      els.map((el) => (globalThis as any).getComputedStyle(el).color as string),
    );
    // aquamarine rgb(127, 255, 212), coral rgb(255, 127, 80)
    expect(colours).toEqual([
      'rgb(127, 255, 212)',
      'rgb(127, 255, 212)',
      'rgb(255, 127, 80)',
      'rgb(255, 127, 80)',
    ]);
    // 2×2: same row tops, same column lefts, right column right of the left, bottom row below,
    // a small gap, all 12 px
    const boxes = await Promise.all(
      [0, 1, 2, 3].map(async (i) => (await icons('Alpha').nth(i).boundingBox())!),
    );
    const [std, unl, hl, pau] = boxes as [
      (typeof boxes)[0],
      (typeof boxes)[0],
      (typeof boxes)[0],
      (typeof boxes)[0],
    ];
    expect(Math.abs(std!.y - unl!.y)).toBeLessThan(0.5);
    expect(Math.abs(hl!.y - pau!.y)).toBeLessThan(0.5);
    expect(Math.abs(std!.x - hl!.x)).toBeLessThan(0.5);
    expect(Math.abs(unl!.x - pau!.x)).toBeLessThan(0.5);
    expect(unl!.x - (std!.x + std!.width)).toBeGreaterThan(0);
    expect(unl!.x - (std!.x + std!.width)).toBeLessThanOrEqual(3);
    expect(hl!.y - (std!.y + std!.height)).toBeGreaterThan(0);
    expect(hl!.y - (std!.y + std!.height)).toBeLessThanOrEqual(3);
    expect(new Set(boxes.map((b) => Math.round(b!.width)))).toEqual(new Set([12]));
    // the tooltip is the label
    await expect(icons('Alpha').nth(3)).toHaveAttribute(
      'title',
      'Pauper: not allowed (rare cards)',
    );

    // The edit button (icon only) sits where the game lobby tile has its scroll button (human
    // 2026-11-12): inside the inner box, filling the format column above the format icons.
    const alpha = tile(page, 'Alpha');
    const edit = alpha.getByRole('button', { name: 'Open Alpha' });
    await expect(edit).toHaveText('');
    await expect(edit).toHaveAttribute('data-testid', 'deck-inner-action');
    const eb = (await edit.boundingBox())!;
    const gb = (await alpha.getByTestId('deck-panel-grid').boundingBox())!;
    expect(eb.y).toBeGreaterThanOrEqual(gb.y);
    expect(eb.x + eb.width).toBeLessThanOrEqual(gb.x + gb.width);
    expect(Math.round(eb.width)).toBe(30);
    expect(eb.height).toBeGreaterThanOrEqual(30);
    const fb = (await alpha.getByTestId('deck-formats').boundingBox())!;
    expect(fb.y).toBeGreaterThanOrEqual(eb.y + eb.height);
    // cornflower blue tint like the list button; the pen glows thin toxic green (human 2026-11-12)
    expect(
      await edit.evaluate((el) => (globalThis as any).getComputedStyle(el).backgroundImage),
    ).toContain('rgba(100, 149, 237, 0.2)');
    const pen = edit.getByTestId('neon-outline-icon');
    await expect(pen.locator('path[stroke="#39ff14"][clip-path]')).toHaveCount(1);
    expect(Math.round((await pen.boundingBox())!.height)).toBe(12);
    if (SHOTS) await alpha.screenshot({ path: `${SHOTS}/deck-tile-edit.png`, scale: 'device' });
    // no hover effect on cover and sleeves
    await expect(alpha.getByRole('img', { name: 'Main deck sleeve' })).not.toHaveClass(/hover:/);
    await expect(alpha.getByRole('img', { name: 'Alpha cover' })).not.toHaveClass(/hover:/);

    // Cursors: the board's grab cursor on the tile, the normal button cursor on the edit button.
    expect(await cssOf(alpha, 'cursor')).toContain('/cursors/grab.cur');
    expect(await cssOf(edit, 'cursor')).toContain('/cursors/neon-select.cur');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-tiles-1440.png` });

    // a click on the tile (no movement) does nothing: no request, no navigation
    await alpha.click({ position: { x: 60, y: 100 } });
    await page.waitForTimeout(200);
    expect(api.orders).toEqual([]);
    await expect(page).toHaveURL(/\/decks$/);

    // the edit button opens the deck
    await tile(page, 'Bravo').getByRole('button', { name: 'Open Bravo' }).click();
    await expect(page).toHaveURL(/\/decks\/db$/);
  });

  test('starter decks: no reorder, the scroll edge button (same size as edit) opens the deck', async ({
    page,
  }) => {
    await setup(page);
    await page.route('**/api/decks/starters', (route) =>
      route.fulfill(
        json(STARTER_DECKS.slice(0, 2).map((d) => ({ ...deck(d.id, d.name), ownerId: null }))),
      ),
    );
    // no own decks here: only the starter tiles
    await page.route('**/api/decks', (route) => route.fulfill(json([])));
    await page.goto('/decks');
    // the starter decks sit one slide right of My Decks (human 2026-11-11)
    await page.getByRole('button', { name: 'Show starter decks' }).click();
    await expect(
      page.getByRole('region', { name: 'Starter decks' }).getByRole('article'),
    ).toHaveCount(2);
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(page.getByTestId('sortable-deck')).toHaveCount(0);
    const see = page.getByTestId('deck-inner-action');
    await expect(see).toHaveCount(2);
    await expect(see.first()).toHaveText('');
    await expect(see.first().locator('svg[data-icon="scroll"]')).toHaveCount(1);
    // inside the inner box, above the format icons (the game lobby tile's place)
    const gb = (await page.getByTestId('deck-panel-grid').first().boundingBox())!;
    const sb = (await see.first().boundingBox())!;
    const fb = (await page.getByTestId('deck-formats').first().boundingBox())!;
    expect(sb.y).toBeGreaterThanOrEqual(gb.y);
    expect(sb.y + sb.height).toBeLessThanOrEqual(fb.y);
    // slight cornflower blue tint on the list button (human 2026-11-12)
    expect(
      await see.first().evaluate((el) => (globalThis as any).getComputedStyle(el).backgroundImage),
    ).toContain('rgba(100, 149, 237, 0.2)');
    await expect(page.getByTestId('deck-formats')).toHaveCount(2);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-starter-see.png` });
  });

  test('pointer drag on the whole tile reorders and sends exactly one request', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/decks');
    await expect.poll(() => names(page)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
    const listCallsBefore = api.listCalls();

    await drag(page, 'Alpha', 'Charlie', { drop: false });
    const dragged = page.getByTestId('sortable-deck').first();
    await expect(dragged).toHaveAttribute('data-dragging', 'true');
    // grabbing everywhere while dragged (the board's rule on <html>)
    await expect(page.locator('html')).toHaveAttribute('data-dragging', 'true');
    expect(await cssOf(dragged, 'cursor')).toContain('/cursors/grabbing.cur');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-mid-drag.png` });
    await page.mouse.up();

    await expect.poll(() => names(page)).toEqual(['Bravo', 'Charlie', 'Alpha', 'Delta']);
    await expect(page.locator('html')).not.toHaveAttribute('data-dragging', 'true');
    await page.waitForTimeout(300);
    expect(api.orders).toEqual([['db', 'dc', 'da', 'dd']]);
    // no refetch after a successful reorder
    expect(api.listCalls()).toBe(listCallsBefore);
  });

  test('a drag started on the edit button does not move the tile', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/decks');
    const from = await center(tile(page, 'Alpha').getByRole('button', { name: 'Open Alpha' }));
    const to = await center(tile(page, 'Charlie'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await expect(page.getByTestId('sortable-deck').first()).toHaveAttribute(
      'data-dragging',
      'false',
    );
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

  test('keyboard: focus the tile, Space picks up, arrows move, Space drops', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/decks');
    await tile(page, 'Alpha').focus();
    await page.keyboard.press('Space');
    await expect(tile(page, 'Alpha')).toHaveAttribute('data-dragging', 'true');
    // dnd-kit measures the droppables in the frames after pick-up
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    await page.keyboard.press('Space');
    await expect.poll(() => names(page)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
    expect(api.orders).toEqual([['db', 'da', 'dc', 'dd']]);

    // Escape cancels without a request
    await tile(page, 'Delta').focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    expect(api.orders).toHaveLength(1);
    expect(await names(page)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);

    // Space / Enter on the focused edit button opens the deck, never a drag
    await tile(page, 'Charlie').getByRole('button', { name: 'Open Charlie' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/decks\/dc$/);
    expect(api.orders).toHaveLength(1);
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
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  async function touchOf(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    return (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
  }

  test('a press, then a touch drag on the tile reorders', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/decks');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-tiles-390.png` });
    const start = await center(tile(page, 'Alpha'));
    const end = await center(tile(page, 'Bravo'));
    const touch = await touchOf(page);
    await touch('touchStart', start.x - 60, start.y);
    // the activation delay (250 ms) without moving
    await page.waitForTimeout(400);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', start.x - 60, start.y + ((end.y + 20 - start.y) * i) / 12);
    }
    await expect(tile(page, 'Alpha')).toHaveAttribute('data-dragging', 'true');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-mobile-drag.png` });
    await touch('touchEnd', end.x, end.y);
    await expect.poll(() => api.orders).toEqual([['db', 'da', 'dc', 'dd']]);
    await expect.poll(() => names(page)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
  });

  test('a quick swipe over a tile is no drag (scrolling stays possible)', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/decks');
    const start = await center(tile(page, 'Alpha'));
    const touch = await touchOf(page);
    await touch('touchStart', start.x, start.y);
    for (let i = 1; i <= 8; i++) await touch('touchMove', start.x, start.y - i * 25);
    await expect(tile(page, 'Alpha')).toHaveAttribute('data-dragging', 'false');
    await touch('touchEnd', start.x, start.y - 200);
    await page.waitForTimeout(300);
    expect(api.orders).toEqual([]);
    expect(await cssOf(tile(page, 'Alpha'), 'touch-action')).toBe('manipulation');
  });
});
