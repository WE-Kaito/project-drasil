import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  EMPTY_STATISTICS,
  STARTER_DECKS,
  compareBrowseOrder,
  matchesBrowseFilter,
  parseBrowseQuery,
  type DeckDto,
  type PublicDeckDto,
} from '@drasil/shared';

// Public decks, Browse and votes (ADR-082, human 2026-11-11) over a stateful fake of the deck API.

const SHOTS = process.env.E2E_SHOTS ?? process.env.SHOTS_DIR;
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

const own = (id: string, name: string, isPublic: boolean): DeckDto => ({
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
  isPublic,
  createdAt: '2026-10-18T10:00:00.000Z',
  updatedAt: '2026-10-18T10:00:00.000Z',
});

/** Fake published decks: 25 by Bob (`b00`…`b24`, newer = higher number), plus my own `mine`. */
interface FakePublic extends PublicDeckDto {
  traits: string[];
}
function publicDecks(): FakePublic[] {
  const decks: FakePublic[] = Array.from({ length: 25 }, (_, i) => {
    const colour = i % 3 === 0 ? 'red' : i % 3 === 1 ? 'blue' : 'green';
    return {
      ...own(`b${String(i).padStart(2, '0')}`, `Bob deck ${i}`, true),
      ownerId: 'u2',
      ownerName: 'Bob',
      statistics: { ...EMPTY_STATISTICS, main: 50, egg: 1, digimon: 50, lv3: 50, [colour]: 51 },
      traits: i % 2 === 0 ? ['DRAGON'] : ['DATA'],
      allowedFormats: i % 5 === 0 ? ['unlimited', 'pauper'] : ['standard', 'unlimited'],
      createdAt: new Date(Date.UTC(2026, 9, 1 + i)).toISOString(),
      votes: 0,
      votedByMe: false,
    };
  });
  decks.push({
    ...own('mine', 'My public deck', true),
    ownerName: 'Tamer',
    traits: [],
    votes: 0,
    votedByMe: false,
    createdAt: '2026-09-01T00:00:00.000Z',
  });
  return decks;
}

async function setup(page: Page) {
  const server = {
    own: [own('da', 'Alpha', false), own('db', 'Bravo', true)],
    published: publicDecks(),
  };
  const browseCalls: URLSearchParams[] = [];
  const publishes: { id: string; body: unknown }[] = [];
  const votes: { id: string; body: unknown }[] = [];
  const orders: unknown[] = [];
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/cards', (route) => route.abort());
  await page.route('**/api/decks', (route) => route.fulfill(json(server.own)));
  await page.route('**/api/decks/quota', (route) => route.fulfill(json({ count: 2, max: 32 })));
  await page.route('**/api/decks/starters', (route) =>
    route.fulfill(
      json(STARTER_DECKS.slice(0, 2).map((d) => ({ ...own(d.id, d.name, false), ownerId: null }))),
    ),
  );
  await page.route('**/api/decks/traits', (route) =>
    route.fulfill(json(['Data', 'Dragon', 'Dark Animal'])),
  );
  await page.route('**/api/decks/order', (route) => {
    orders.push(route.request().postDataJSON());
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route(/\/api\/decks\/browse(\?.*)?$/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    browseCalls.push(params);
    const query = parseBrowseQuery(Object.fromEntries(params));
    const hits = server.published
      .filter((d) => matchesBrowseFilter(d, query.filter))
      .sort(compareBrowseOrder);
    const start = (query.page - 1) * query.pageSize;
    return route.fulfill(
      json({
        items: hits.slice(start, start + query.pageSize).map(({ traits: _t, ...d }) => d),
        total: hits.length,
      }),
    );
  });
  await page.route(/\/api\/decks\/[^/]+\/public$/, (route) => {
    const id = route.request().url().split('/').at(-2)!;
    const body = route.request().postDataJSON() as { public: boolean };
    publishes.push({ id, body });
    const deck = server.own.find((d) => d.id === id)!;
    deck.isPublic = body.public;
    return route.fulfill(json(deck));
  });
  await page.route(/\/api\/decks\/[^/]+\/vote$/, (route) => {
    const id = route.request().url().split('/').at(-2)!;
    const body = route.request().postDataJSON() as { up: boolean };
    votes.push({ id, body });
    const deck = server.published.find((d) => d.id === id)!;
    if (deck.votedByMe !== body.up) deck.votes += body.up ? 1 : -1;
    deck.votedByMe = body.up;
    return route.fulfill(json({ votes: deck.votes, votedByMe: deck.votedByMe }));
  });
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  return { server, browseCalls, publishes, votes, orders };
}

const colorOf = (loc: Locator) =>
  loc.evaluate((el) => (globalThis as any).getComputedStyle(el).color as string);
const cssOfEl = (loc: Locator, prop: string) =>
  loc.evaluate(
    (el, p) => (globalThis as any).getComputedStyle(el).getPropertyValue(p) as string,
    prop,
  );
const AQUAMARINE = 'rgb(127, 255, 212)';
const DODGER = 'rgb(30, 144, 255)';

const ownTile = (page: Page, name: string) =>
  page
    .getByTestId('sortable-deck')
    .filter({ has: page.getByRole('article', { name, exact: true }) });

test.describe('desktop 1440', () => {
  // 2× pixels: the small tile controls stay legible in the screenshots
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  test('My Decks first; the side handle slides to the starter decks and back', async ({ page }) => {
    await setup(page);
    await page.goto('/decks');
    const slider = page.getByTestId('own-decks-slider');
    await expect(slider).toHaveAttribute('data-pane', 'mine');
    await expect(page.getByRole('region', { name: 'My decks' }).getByRole('article')).toHaveCount(
      2,
    );
    // the hidden pane is inert: none of its tiles are exposed
    await expect(page.getByRole('region', { name: 'Starter decks' })).toHaveCount(0);
    await expect(page.getByRole('article')).toHaveCount(2);

    // the handle: right of the first row, outside the content width, as high as one panel
    const handle = page.getByRole('button', { name: 'Show starter decks' });
    await expect(handle).toHaveAttribute('data-side', 'right');
    await expect(handle).toHaveText('Starter');
    const hb = (await handle.boundingBox())!;
    const sb = (await slider.boundingBox())!;
    const first = (await page.getByRole('article').first().boundingBox())!;
    expect(Math.round(hb.height)).toBe(186);
    expect(Math.abs(hb.y - (first.y - 3))).toBeLessThanOrEqual(4);
    expect(hb.x + hb.width).toBeGreaterThan(sb.x + sb.width);
    expect(hb.x + hb.width).toBeLessThanOrEqual(1440 - 10);
    expect(hb.width).toBeLessThanOrEqual(30);
    // line, vertical word, chevron (right) in that order; the word is vertical
    const line = (await handle.getByTestId('slide-handle-line').boundingBox())!;
    const chevron = (await handle.getByTestId('slide-handle-chevron').boundingBox())!;
    expect(line.x).toBeLessThan(chevron.x);
    expect(Math.round(line.height)).toBe(186);
    await expect(handle.locator('svg[data-icon="chevron-right"]')).toHaveCount(1);
    const word = handle.getByText('Starter');
    expect(await word.evaluate((el) => (globalThis as any).getComputedStyle(el).writingMode)).toBe(
      'vertical-rl',
    );
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-slider-mine-1440.png` });
    if (SHOTS) await handle.screenshot({ path: `${SHOTS}/slide-handle-right.png` });

    await handle.click();
    await expect(slider).toHaveAttribute('data-pane', 'starter');
    const starters = page.getByRole('region', { name: 'Starter decks' });
    await expect(starters.getByRole('article')).toHaveCount(2);
    await expect(page.getByRole('region', { name: 'My decks' })).toHaveCount(0);
    // the mirrored handle at the left edge
    const back = page.getByRole('button', { name: 'Show my decks' });
    await expect(back).toHaveAttribute('data-side', 'left');
    await expect(back.locator('svg[data-icon="chevron-left"]')).toHaveCount(1);
    // the slide has ended: the starter tiles sit inside the content width
    await expect
      .poll(async () => (await starters.getByRole('article').first().boundingBox())!.x)
      .toBeGreaterThan(sb.x);
    const bb = (await back.boundingBox())!;
    expect(bb.x).toBeLessThan(sb.x);
    expect(bb.x).toBeGreaterThanOrEqual(10);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-slider-starter-1440.png` });
    if (SHOTS) await back.screenshot({ path: `${SHOTS}/slide-handle-left.png` });
    await back.click();
    await expect(slider).toHaveAttribute('data-pane', 'mine');
    await expect(page.getByRole('region', { name: 'My decks' }).getByRole('article')).toHaveCount(
      2,
    );

    // not persisted: a reload starts on My Decks
    await handle.click();
    await page.reload();
    await expect(page.getByTestId('own-decks-slider')).toHaveAttribute('data-pane', 'mine');
  });

  test('reduced motion: the slide has no transition', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setup(page);
    await page.goto('/decks');
    const track = page.getByTestId('own-decks-track');
    await expect(track).toBeVisible();
    expect(
      await track.evaluate((el) => (globalThis as any).getComputedStyle(el).transitionProperty),
    ).toBe('none');
  });

  test('1024 wide: the handle stays inside the viewport, no horizontal scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await setup(page);
    await page.goto('/decks');
    const hb = (await page.getByRole('button', { name: 'Show starter decks' }).boundingBox())!;
    expect(hb.x + hb.width).toBeLessThanOrEqual(1024);
    const overflow = await page.evaluate(() => {
      const d = (globalThis as any).document.documentElement;
      return d.scrollWidth - d.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('publish toggle: red struck globe / green globe, a tab in the frame top right corner', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/decks');
    const alpha = ownTile(page, 'Alpha');
    const publish = alpha.getByTestId('deck-publish');
    await expect(publish).toHaveAttribute('data-public', 'false');
    await expect(publish).toHaveAccessibleName('Publish Alpha (findable in Browse)');
    await expect(publish).toHaveAttribute('title', 'Publish deck (findable in Browse)');
    await expect(publish.getByTestId('deck-publish-slash')).toHaveCount(1);
    const red = 'rgb(255, 77, 77)';
    expect(await colorOf(publish.locator('svg[data-icon="globe"]'))).toBe(red);
    expect(await colorOf(publish.getByTestId('deck-publish-slash'))).toBe(red);
    const bravo = ownTile(page, 'Bravo').getByTestId('deck-publish');
    await expect(bravo).toHaveAttribute('data-public', 'true');
    await expect(bravo.getByTestId('deck-publish-slash')).toHaveCount(0);
    expect(await colorOf(bravo.locator('svg[data-icon="globe"]'))).toBe('rgb(61, 220, 132)');

    // geometry (human 2026-11-12): flush with the frame's top right corner (rounded like it), as
    // high as the glassy title band (down to the inner box), 48 px wide; no visible body
    const pb = (await publish.boundingBox())!;
    const tb = (await alpha.getByRole('article').boundingBox())!;
    const gb = (await alpha.getByTestId('deck-panel-grid').boundingBox())!;
    expect(Math.round(pb.width)).toBe(48);
    expect(Math.abs(pb.y - tb.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(pb.x + pb.width - (tb.x + tb.width))).toBeLessThanOrEqual(1);
    expect(Math.abs(pb.y + pb.height - gb.y)).toBeLessThanOrEqual(1);
    expect(await cssOfEl(publish, 'border-top-right-radius')).toBe('12px');
    expect(await cssOfEl(publish, 'background-image')).toBe('none');
    expect(await cssOfEl(publish, 'box-shadow')).toBe('none');
    // hover: cornflower blue gradient, 0 → 20 % opacity left to right
    await publish.hover();
    await expect
      .poll(() => cssOfEl(publish, 'background-image'))
      .toContain('rgba(100, 149, 237, 0.2)');
    if (SHOTS)
      await alpha.screenshot({ path: `${SHOTS}/deck-tile-publish-hover.png`, scale: 'device' });
    if (SHOTS) await alpha.screenshot({ path: `${SHOTS}/deck-tile-publish.png`, scale: 'device' });

    await publish.click();
    await expect(publish).toHaveAttribute('data-public', 'true');
    await expect(publish).toHaveAccessibleName('Unpublish Alpha');
    await expect(publish.getByTestId('deck-publish-slash')).toHaveCount(0);
    expect(api.publishes).toEqual([{ id: 'da', body: { public: true } }]);
    await publish.click();
    await expect(publish).toHaveAttribute('data-public', 'false');
    expect(api.publishes.at(-1)).toEqual({ id: 'da', body: { public: false } });
    // a drag started on the button never moves the tile
    await publish.hover();
    await page.mouse.down();
    await page.mouse.move(pb.x + 300, pb.y + 40, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByTestId('sortable-deck').first()).toHaveAttribute(
      'data-dragging',
      'false',
    );
    expect(api.orders).toEqual([]);
  });

  test('Browse: switch, the filter bar, filters reach the request, pagination of 20', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/decks');
    const toggle = page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('switch', { name: 'Browse' });
    await toggle.click();
    await expect(page).toHaveURL(/\/decks\?view=browse$/);
    const bar = page.getByRole('search', { name: 'Browse filters' });
    await expect(bar).toBeVisible();
    // below the page bar
    const nav = (await page.getByRole('navigation', { name: 'Page' }).boundingBox())!;
    const bb = (await bar.boundingBox())!;
    expect(bb.y).toBeGreaterThan(nav.y + nav.height - 1);
    const results = page.getByTestId('browse-results');
    await expect(results.getByRole('article')).toHaveCount(20);
    // 235 px narrower than the results grid (first tile's left edge to the row's last tile's
    // right edge), centred on it (human 2026-11-11)
    const tiles = results.getByRole('article');
    const t0 = (await tiles.nth(0).boundingBox())!;
    const t3 = (await tiles.nth(3).boundingBox())!;
    const gridWidth = t3.x + t3.width - t0.x;
    expect(Math.abs(bb.width - (gridWidth - 235))).toBeLessThanOrEqual(1);
    expect(Math.abs(bb.x - (t0.x + 117.5))).toBeLessThanOrEqual(1);
    // name input half its former width (≈172 px), trait narrower still
    const nameBox = (await bar.getByRole('searchbox', { name: 'Deck name' }).boundingBox())!;
    const traitBox = (await bar.getByRole('combobox', { name: 'Trait' }).boundingBox())!;
    expect(Math.round(nameBox.width)).toBe(172);
    expect(traitBox.width).toBeLessThan(nameBox.width);
    // no filters: just page and size
    expect(api.browseCalls[0]!.toString()).toBe('page=1&pageSize=20');
    // default colour mode: Excluding (switch checked), no colour checked
    await expect(bar.getByRole('switch', { name: 'Excluding' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    for (const c of ['Red', 'Blue', 'Yellow', 'Green', 'Black', 'Purple', 'White']) {
      await expect(bar.getByRole('checkbox', { name: c })).not.toBeChecked();
    }
    // newest first (no votes yet): Bob deck 24 leads; the owner's name is in the title band
    const first = results.getByRole('article').first();
    await expect(first).toHaveAccessibleName('Bob deck 24');
    await expect(first.getByTestId('deck-owner')).toHaveText('by Bob');
    await expect(page.getByRole('article', { name: 'My public deck' })).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-browse-1440.png` });

    // pagination: 26 results → 2 pages
    const pager = page.getByRole('navigation', { name: 'Browse pagination' });
    await expect(pager.getByRole('button', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await pager.getByRole('button', { name: 'Page 2' }).click();
    await expect(results.getByRole('article')).toHaveCount(6);
    await expect(page.getByRole('article', { name: 'My public deck' })).toBeVisible();
    expect(api.browseCalls.at(-1)!.get('page')).toBe('2');
    await expect(pager.getByRole('button', { name: 'Next page' })).toBeDisabled();

    // name (debounced, back to page 1)
    await bar.getByRole('searchbox', { name: 'Deck name' }).fill('deck 1');
    await expect(results.getByRole('article')).toHaveCount(11); // 1, 10–19
    expect(api.browseCalls.at(-1)!.get('name')).toBe('deck 1');
    expect(api.browseCalls.at(-1)!.get('page')).toBe('1');
    await bar.getByRole('searchbox', { name: 'Deck name' }).fill('');
    await expect(results.getByRole('article')).toHaveCount(20);

    // colours: excluding red hides the red decks (every third)
    await bar.getByRole('checkbox', { name: 'Red' }).check({ force: true });
    await expect.poll(() => api.browseCalls.at(-1)!.get('colors')).toBe('red');
    expect(api.browseCalls.at(-1)!.get('colorMode')).toBe('exclude');
    await expect(pager.getByRole('button', { name: 'Page 1' })).toBeVisible();
    // 26 − 10 red (b00, b03 … b24 and mine) = 16 → one page
    await expect(results.getByRole('article')).toHaveCount(16);
    // including red: only the red ones
    await bar.getByRole('switch', { name: 'Excluding' }).click();
    await expect.poll(() => api.browseCalls.at(-1)!.get('colorMode')).toBe('include');
    await expect(results.getByRole('article')).toHaveCount(10);
    await bar.getByRole('checkbox', { name: 'Red' }).uncheck({ force: true });
    await expect(results.getByRole('article')).toHaveCount(20);

    // trait: search and pick one
    const trait = bar.getByRole('combobox', { name: 'Trait' });
    await trait.fill('dra');
    await expect(page.getByRole('option')).toHaveText(['Dragon']);
    await page.getByRole('option', { name: 'Dragon' }).click();
    await expect.poll(() => api.browseCalls.at(-1)!.get('trait')).toBe('Dragon');
    await expect(results.getByRole('article')).toHaveCount(13);
    await bar.getByRole('button', { name: 'Clear Trait' }).click();
    await expect(results.getByRole('article')).toHaveCount(20);

    // format
    await bar.getByRole('combobox', { name: 'Format' }).click();
    await page.getByRole('option', { name: 'Pauper' }).click();
    await expect.poll(() => api.browseCalls.at(-1)!.get('format')).toBe('pauper');
    await expect(results.getByRole('article')).toHaveCount(5);
    if (SHOTS) await bar.screenshot({ path: `${SHOTS}/decks-browse-bar.png` });

    // nothing matches
    await bar.getByRole('searchbox', { name: 'Deck name' }).fill('zzz');
    await expect(page.getByRole('main').getByRole('status')).toHaveText(
      'No published decks match these filters.',
    );
  });

  test('Browse with no published deck at all says so, not that the filters do not match', async ({
    page,
  }) => {
    const { server } = await setup(page);
    server.published = [];
    await page.goto('/decks?view=browse');
    const status = page.getByRole('main').getByRole('status');
    await expect(status).toHaveText('No decks have been published yet.');
    // with a filter set, the filter text again
    await page
      .getByRole('search', { name: 'Browse filters' })
      .getByRole('searchbox', { name: 'Deck name' })
      .fill('zzz');
    await expect(status).toHaveText('No published decks match these filters.');
  });

  test('votes: aquamarine thumbs-up, glowing dodger blue once voted; own deck disabled; See opens', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/decks?view=browse');
    const tile = page.getByRole('article', { name: 'Bob deck 24' });
    const vote = tile.getByTestId('deck-vote-button');
    const count = tile.getByTestId('deck-vote-count');
    await expect(count).toHaveText('0');
    await expect(vote).toHaveAttribute('aria-pressed', 'false');
    expect(await colorOf(vote.locator('svg'))).toBe(AQUAMARINE);
    expect(await colorOf(count)).toBe(AQUAMARINE);
    // the frame's top right corner tab (like the publish toggle); See sits in the format column
    const vb = (await tile.getByTestId('deck-vote').boundingBox())!;
    const ab = (await tile.boundingBox())!;
    const gb = (await tile.getByTestId('deck-panel-grid').boundingBox())!;
    expect(Math.abs(vb.y - ab.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(vb.x + vb.width - (ab.x + ab.width))).toBeLessThanOrEqual(1);
    expect(vb.y + vb.height).toBeLessThanOrEqual(gb.y);
    const sb = (await tile.getByRole('button', { name: 'See Bob deck 24' }).boundingBox())!;
    const fb = (await tile.getByTestId('deck-formats').boundingBox())!;
    expect(sb.y).toBeGreaterThanOrEqual(gb.y);
    expect(sb.y + sb.height).toBeLessThanOrEqual(fb.y);
    if (SHOTS) await tile.screenshot({ path: `${SHOTS}/deck-tile-vote.png`, scale: 'device' });

    await vote.click();
    await expect(count).toHaveText('1');
    await expect(vote).toHaveAttribute('aria-pressed', 'true');
    await expect(tile.getByTestId('deck-vote')).toHaveAttribute('data-voted', 'true');
    expect(await colorOf(vote.locator('svg'))).toBe(DODGER);
    expect(await colorOf(count)).toBe(DODGER);
    expect(api.votes).toEqual([{ id: 'b24', body: { up: true } }]);
    if (SHOTS) await tile.screenshot({ path: `${SHOTS}/deck-tile-voted.png`, scale: 'device' });
    await vote.click();
    await expect(count).toHaveText('0');
    expect(api.votes.at(-1)).toEqual({ id: 'b24', body: { up: false } });

    // most votes first: a vote moves the deck to the top on the next fetch
    await page
      .getByRole('article', { name: 'Bob deck 10', exact: true })
      .getByTestId('deck-vote-button')
      .click();
    await page.reload();
    await expect(
      page.getByTestId('browse-results').getByRole('article').first(),
    ).toHaveAccessibleName('Bob deck 10');

    // own published deck (page 2): vote disabled
    await page
      .getByRole('navigation', { name: 'Browse pagination' })
      .getByRole('button', { name: 'Page 2' })
      .click();
    const mine = page.getByRole('article', { name: 'My public deck' });
    await expect(mine.getByTestId('deck-vote-button')).toBeDisabled();
    await expect(mine.getByTestId('deck-owner')).toHaveText('by Tamer');

    // See opens the read-only deck page
    await page.route('**/api/decks/b05', (route) =>
      route.fulfill(json(api.server.published.find((d) => d.id === 'b05'))),
    );
    await page
      .getByRole('navigation', { name: 'Browse pagination' })
      .getByRole('button', { name: 'Page 1' })
      .click();
    await page.getByRole('button', { name: 'See Bob deck 5', exact: true }).click();
    await expect(page).toHaveURL(/\/decks\/b05$/);
  });
});

test.describe('mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** A one-finger swipe on `target` from (x0, y0) to (x1, y1), as touch events. */
  async function swipe(target: Locator, x0: number, y0: number, x1: number, y1: number) {
    const at = (x: number, y: number) => [{ identifier: 1, clientX: x, clientY: y }];
    await target.dispatchEvent('touchstart', { touches: at(x0, y0), changedTouches: at(x0, y0) });
    await target.dispatchEvent('touchmove', { touches: at(x1, y1), changedTouches: at(x1, y1) });
    await target.dispatchEvent('touchend', { touches: [], changedTouches: at(x1, y1) });
  }

  test('swipe left slides to the starter decks, swipe right back; vertical swipes do nothing', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/decks');
    const slider = page.getByTestId('own-decks-slider');
    await expect(page.getByRole('region', { name: 'My decks' }).getByRole('article')).toHaveCount(
      2,
    );
    const tile = page.getByRole('article').first();
    // mostly vertical (a scroll): nothing
    await swipe(tile, 200, 300, 150, 500);
    await expect(slider).toHaveAttribute('data-pane', 'mine');
    // too short: nothing
    await swipe(tile, 200, 300, 170, 300);
    await expect(slider).toHaveAttribute('data-pane', 'mine');
    // the slim handle shows as a hint in the gutter, inside the viewport
    const hb = (await page.getByRole('button', { name: 'Show starter decks' }).boundingBox())!;
    expect(hb.x + hb.width).toBeLessThanOrEqual(390);
    const first = (await tile.boundingBox())!;
    expect(hb.x).toBeGreaterThanOrEqual(first.x + first.width - 1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-slider-mine-390.png` });

    await swipe(tile, 300, 300, 120, 320);
    await expect(slider).toHaveAttribute('data-pane', 'starter');
    const starters = page.getByRole('region', { name: 'Starter decks' });
    await expect(starters.getByRole('article')).toHaveCount(2);
    // another left swipe stays
    await swipe(starters.getByRole('article').first(), 300, 300, 100, 300);
    await expect(slider).toHaveAttribute('data-pane', 'starter');
    const overflow = await page.evaluate(() => {
      const d = (globalThis as any).document.documentElement;
      return d.scrollWidth - d.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-slider-starter-390.png` });
    await swipe(starters.getByRole('article').first(), 100, 300, 300, 290);
    await expect(slider).toHaveAttribute('data-pane', 'mine');
  });

  test('a swipe during a reorder drag does not slide', async ({ page }) => {
    await setup(page);
    await page.goto('/decks');
    const slider = page.getByTestId('own-decks-slider');
    await expect(page.getByRole('region', { name: 'My decks' }).getByRole('article')).toHaveCount(
      2,
    );
    // dnd-kit marks a running drag on the root (SortableDeckList); simulate one
    await page.evaluate(() => {
      (globalThis as any).document.documentElement.dataset.dragging = 'true';
    });
    await swipe(page.getByRole('article').first(), 300, 300, 100, 300);
    await expect(slider).toHaveAttribute('data-pane', 'mine');
    await page.evaluate(() => {
      delete (globalThis as any).document.documentElement.dataset.dragging;
    });
  });

  test('Browse pages hold 10 decks; no horizontal scroll', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/decks?view=browse');
    const results = page.getByTestId('browse-results');
    await expect(results.getByRole('article')).toHaveCount(10);
    expect(api.browseCalls[0]!.get('pageSize')).toBe('10');
    const pager = page.getByRole('navigation', { name: 'Browse pagination' });
    await expect(pager.getByRole('button', { name: 'Page 3' })).toBeVisible();
    await pager.getByRole('button', { name: 'Page 3' }).click();
    await expect(results.getByRole('article')).toHaveCount(6);
    const width = await page.evaluate(() => {
      const d = (globalThis as any).document.documentElement;
      return d.scrollWidth - d.clientWidth;
    });
    expect(width).toBeLessThanOrEqual(0);
    // the bar lines up with the single result column
    const bb = (await page.getByRole('search', { name: 'Browse filters' }).boundingBox())!;
    const t0 = (await results.getByRole('article').first().boundingBox())!;
    expect(Math.abs(bb.x - t0.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(bb.width - t0.width)).toBeLessThanOrEqual(1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/decks-browse-390.png`, fullPage: false });
  });
});
