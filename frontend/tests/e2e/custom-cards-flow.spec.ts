import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import {
  FALLBACK_CARD,
  type AdminCustomCardDto,
  type Card,
  type CustomCardDto,
} from '@drasil/shared';
import { installFriendsApi, installPresenceMock, type PresenceEntry } from './friendsMock';
import { FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';
import { installLobbyMock, lobbyParticipant, lobbySent, lobbyStatus, pushLobby } from './lobbyMock';

/*
 * Saved custom cards (ADR-091) end to end without a backend: the /custom-card save flow and the
 * own list, the admins' review page, the deckbuilder's Alt. Art / Custom switches, the wrench on deck
 * tiles and in the deck window, the room format "Unlimited + Custom Cards" and the blocked custom
 * deck in other rooms / Quick Play (ADR-096). `/api/custom-cards/*` and `/api/admin/*` are stateful `page.route` fakes.
 */

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

const TOKEN_JPG = readFileSync('public/cards/token.jpg');
const ART_DATA_URL = `data:image/jpeg;base64,${TOKEN_JPG.toString('base64')}`;
const ART_URL = 'https://images.example.com/art.png';

const customCard = (number: string, over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: number,
  cardNumber: number,
  name: 'Mega Custom',
  imgUrl: `/api/custom-cards/image/${number}?v=1`,
  cardType: 'Digimon',
  color: ['Red'],
  level: 5,
  dp: 7000,
  playCost: 7,
  mainEffect: 'A custom effect.',
  restrictions: null,
  illustrator: 'Artist',
  rarity: 'R',
  ...over,
});

const dto = (number: string, approved: boolean, over: Partial<CustomCardDto> = {}) => ({
  number,
  card: customCard(number),
  art: { x: 0, y: 0, scale: 100 },
  artUrl: ART_URL,
  approved,
  createdAt: '2026-11-16T10:00:00.000Z',
  updatedAt: '2026-11-16T10:00:00.000Z',
  ...over,
});

/** The custom card REST fake; returns its state and the requests it saw. */
async function installCustomCardApi(
  page: Page,
  options: { mine?: ReturnType<typeof dto>[]; approved?: Card[] } = {},
) {
  const state = { mine: [...(options.mine ?? [])], approved: options.approved ?? [] };
  const seen: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
  let serial = state.mine.length;
  await page.route(/\/api\/custom-cards(\/.*)?(\?.*)?$/, async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/custom-cards/, '');
    const method = request.method();
    const body =
      method === 'POST' || method === 'PUT'
        ? (request.postDataJSON() as Record<string, unknown>)
        : null;
    seen.push({ method, path, body });
    if (path.startsWith('/image/')) return route.fulfill({ path: 'public/cards/token.jpg' });
    if (path === '/approved') return route.fulfill(json(state.approved));
    if (path === '/mine') {
      return route.fulfill(json({ cards: state.mine, count: state.mine.length, max: 10 }));
    }
    if (path === '/verify-image') {
      return route.fulfill(
        json({
          accepted: true,
          predictions: [{ className: 'Drawing', probability: 0.9 }],
          artDataUrl: ART_DATA_URL,
        }),
      );
    }
    if (method === 'POST' && path === '') {
      serial++;
      const number = `CUSTOM-${String(serial).padStart(3, '0')}`;
      const created = dto(number, false, {
        art: body!.art as CustomCardDto['art'],
        card: {
          ...(body!.card as Card),
          uniqueCardNumber: number,
          cardNumber: number,
          imgUrl: `/api/custom-cards/image/${number}?v=1`,
        },
      });
      state.mine.unshift(created);
      return route.fulfill(json(created, 201));
    }
    const number = path.slice(1);
    const own = state.mine.find((c) => c.number === number);
    if (!own) return route.fulfill(json({ error: 'not_found' }, 404));
    if (method === 'PUT') {
      Object.assign(own, {
        approved: false,
        art: body!.art,
        card: { ...(body!.card as Card), imgUrl: `/api/custom-cards/image/${number}?v=2` },
      });
      return route.fulfill(json(own));
    }
    if (method === 'DELETE') {
      state.mine = state.mine.filter((c) => c !== own);
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill(json({ error: 'not_found' }, 404));
  });
  return { state, seen };
}

test.describe('/custom-card: save and my cards', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Save checks the art, renders the card and creates CUSTOM-001; list, edit, delete', async ({
    page,
  }) => {
    await loggedIn(page);
    const api = await installCustomCardApi(page, {
      mine: [dto('CUSTOM-007', true, { card: customCard('CUSTOM-007', { name: 'Old Approved' }) })],
    });
    await page.goto('/custom-card');
    const mine = page.getByTestId('my-custom-cards');
    await expect(mine.getByTestId('new-tile-quota')).toHaveText('1 / 10');
    await expect(mine.getByTestId('my-custom-card')).toHaveCount(1);
    await expect(mine.getByTestId('my-custom-card-status')).toHaveText('Approved');

    await mine.getByRole('button', { name: 'New custom card' }).click();
    await page.getByLabel('Art image URL').fill(ART_URL);
    await page.getByRole('button', { name: 'Save' }).click();
    const notice = page.getByTestId('custom-card-save-notice');
    await expect(notice).toContainText('Saved as CUSTOM-002', { timeout: 15_000 });
    // the NSFW readout stays (tuning, human 2026-11-16)
    await expect(notice.getByTestId('custom-card-nsfw-scores')).toContainText('Drawing 90%');

    const writes = api.seen.filter((r) => r.method === 'POST' || r.method === 'PUT');
    expect(writes.map((r) => `${r.method} ${r.path}`)).toEqual([
      'POST /verify-image',
      'POST ',
      'PUT /CUSTOM-002',
    ]);
    const [, create, update] = writes;
    expect(create!.body!.artUrl).toBe(ART_URL);
    expect(create!.body!.art).toEqual({ x: 0, y: 0, scale: 100 });
    // the rendered card: a WebP data URL (Chromium encodes WebP), a sane size
    const image = create!.body!.image as string;
    expect(image.startsWith('data:image/webp;base64,')).toBe(true);
    const bytes = Buffer.from(image.split(',')[1]!, 'base64');
    expect(bytes.length).toBeGreaterThan(5_000);
    expect(bytes.length).toBeLessThan(400_000);
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(`${SHOTS}/custom-card-rendered.webp`, bytes);
    // the second save renders the real number
    expect((update!.body!.card as Card).uniqueCardNumber).toBe('CUSTOM-002');
    writeFileSync(
      `${SHOTS}/custom-card-rendered-numbered.webp`,
      Buffer.from((update!.body!.image as string).split(',')[1]!, 'base64'),
    );
    await expect(page.getByTestId('custom-card-number')).toHaveText('CUSTOM-002');
    await expect(page.getByTestId('custom-card-editing')).toContainText('CUSTOM-002');

    // back in the list: the new card first, nothing left unsaved
    const back = page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('button', { name: 'Back' });
    await back.click();
    await expect(page.getByTestId('custom-card-draft')).toHaveCount(0);
    await expect(mine.getByTestId('new-tile-quota')).toHaveText('2 / 10');
    const rows = mine.getByTestId('my-custom-card');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAttribute('data-number', 'CUSTOM-002');
    await expect(rows.first().getByTestId('my-custom-card-status')).toHaveText('Pending');
    await mine.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        rows
          .first()
          .locator('img')
          .evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
      )
      .toBeGreaterThan(0);
    await mine.screenshot({ path: `${SHOTS}/custom-card-my-list-panel.png` });
    await page.screenshot({ path: `${SHOTS}/custom-card-my-list-1440.png`, fullPage: true });

    // open the old one: it loads into the editor
    await rows.nth(1).getByRole('button', { name: 'Edit CUSTOM-007' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Old Approved');
    await expect(page.getByTestId('custom-card-number')).toHaveText('CUSTOM-007');
    await expect(page.getByLabel('Art image URL')).toHaveValue(ART_URL);

    // delete asks first; an edited draft of the deleted card goes with it
    await page.getByLabel('Name', { exact: true }).fill('Changed');
    await back.click();
    await expect(page.getByTestId('custom-card-draft')).toContainText('CUSTOM-007');
    await rows.nth(1).getByRole('button', { name: 'Delete CUSTOM-007' }).click();
    await rows.nth(1).getByTestId('my-custom-card-delete-confirm').click();
    await expect(rows).toHaveCount(1);
    expect(api.seen.some((r) => r.method === 'DELETE' && r.path === '/CUSTOM-007')).toBe(true);
    await expect(page.getByTestId('custom-card-draft')).toHaveCount(0);
  });

  test('the tenth card reaches the limit: no new card from the list', async ({ page }) => {
    await loggedIn(page);
    const mine = Array.from({ length: 9 }, (_, i) =>
      dto(`CUSTOM-${String(i + 1).padStart(3, '0')}`, false),
    );
    const api = await installCustomCardApi(page, { mine });
    await page.goto('/custom-card');
    const create = page.getByRole('button', { name: 'New custom card' });
    await create.click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save-notice')).toContainText('Saved as CUSTOM-010');
    await page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('button', { name: 'Back' })
      .click();
    await expect(page.getByTestId('new-tile-quota')).toHaveText('10 / 10');
    await expect(create).toBeDisabled();
    expect(api.seen.filter((r) => r.method === 'POST')).toHaveLength(1);
  });

  test('the turned art is in the saved image and comes back on Edit', async ({ page }) => {
    await loggedIn(page);
    const api = await installCustomCardApi(page);
    // the art must load: the rotate slider is off without an image (human 2026-12-31)
    await page.route('https://images.example.com/**', (route) =>
      route.fulfill({ contentType: 'image/jpeg', body: TOKEN_JPG }),
    );
    await page.goto('/custom-card');
    await page.getByRole('button', { name: 'New custom card' }).click();
    await page.getByLabel('Art image URL').fill(ART_URL);
    const images: string[] = [];
    for (const turned of [false, true]) {
      if (turned) {
        const track = page.getByTestId('custom-card-art-rotate');
        const box = (await track.boundingBox())!;
        // 90° is three quarters along -180 … 180; a pointer catches at it
        await track.click({ position: { x: box.width * 0.75, y: box.height / 2 } });
      }
      const before = api.seen.filter((r) => r.method === 'PUT').length;
      await page.getByRole('button', { name: 'Save' }).click();
      await expect
        .poll(() => api.seen.filter((r) => r.method === 'PUT').length, { timeout: 15_000 })
        .toBe(before + 1);
      await expect(page.getByTestId('custom-card-save')).toHaveText('Save');
      images.push(api.seen.filter((r) => r.method === 'PUT').at(-1)!.body!.image as string);
    }
    mkdirSync(SHOTS, { recursive: true });
    images.forEach((image, i) =>
      writeFileSync(
        `${SHOTS}/custom-card-rendered-turn-${i * 90}.webp`,
        Buffer.from(image.split(',')[1]!, 'base64'),
      ),
    );
    expect(images[1]).not.toBe(images[0]);
    // unturned art is sent as before, a turn as one more field
    const arts = api.seen.filter((r) => r.method === 'PUT').map((r) => r.body!.art);
    expect(arts[0]).toEqual({ x: 0, y: 0, scale: 100 });
    expect(arts[1]).toEqual({ x: 0, y: 0, scale: 100, rotation: 90 });

    // a fresh page (no draft in memory): Edit brings the turn back from the saved card
    await page.reload();
    await page.getByRole('button', { name: 'Edit CUSTOM-001' }).click();
    await expect(page.getByTestId('custom-card-art-rotation')).toHaveText('90°');
    await expect(page.getByTestId('custom-card-art').locator('img')).toHaveCSS(
      'transform',
      /^matrix\(0, 1\.39/,
    );
    // saved again untouched: the turn stays
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save-notice')).toContainText('Saved as CUSTOM-001', {
      timeout: 15_000,
    });
    expect(api.seen.filter((r) => r.method === 'PUT').at(-1)!.body!.art).toEqual(arts[1]);
  });

  test('a draft continued at the limit is not saved (quota message)', async ({ page }) => {
    await loggedIn(page);
    const cards = Array.from({ length: 11 }, (_, i) =>
      dto(`CUSTOM-${String(i + 1).padStart(3, '0')}`, false),
    );
    const api = await installCustomCardApi(page, { mine: cards.slice(0, 9) });
    await page.goto('/custom-card');
    await page.getByRole('button', { name: 'New custom card' }).click();
    await page.getByLabel('Name', { exact: true }).fill('One too many');
    await page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('button', { name: 'Back' })
      .click();
    // two more cards were saved elsewhere; a delete reloads the list: 10 / 10
    api.state.mine.push(...cards.slice(9));
    await page.getByRole('button', { name: 'Delete CUSTOM-001' }).click();
    await page.getByTestId('my-custom-card-delete-confirm').click();
    await expect(page.getByTestId('new-tile-quota')).toHaveText('10 / 10');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save-notice')).toContainText('already have 10');
    expect(api.seen.filter((r) => r.method === 'POST')).toEqual([]);
  });
});

type AdminCard = AdminCustomCardDto;

const adminCard = (
  number: string,
  approved: boolean,
  owner: string,
  over: Partial<AdminCard> = {},
): AdminCard => ({
  ...dto(number, approved),
  owner: { id: `u-${owner}`, displayName: owner, discordId: '1001' },
  approvedAt: approved ? '2026-11-16T12:00:00.000Z' : null,
  approvedBy: approved ? 'Root' : null,
  ...over,
});

const REVIEW_CARDS = () => [
  adminCard('CUSTOM-003', false, 'Amy', {
    card: customCard('CUSTOM-003', {
      name: 'Pending Dragon',
      mainEffect: '[On Play] Draw 1 card.',
      inheritedEffect: '[Your Turn] This Digimon gets +1000 DP.',
      digiType: ['Dragon'],
      attribute: 'Virus',
    }),
  }),
  adminCard('CUSTOM-004', false, 'Cid', { artUrl: null }),
  adminCard('CUSTOM-001', true, 'Bob', { updatedAt: '2026-11-16T11:00:00.000Z' }),
];

/**
 * The admin custom card REST fake (pending first, like the server); `fail` holds the methods that
 * are answered with 500. Returns the cards, the switch and the writes it saw.
 */
async function installAdminCardApi(page: Page, cards: AdminCard[], pageSize = 15) {
  const state = { cards: [...cards], fail: new Set<string>(), writes: [] as string[] };
  await page.route(/\/api\/admin\/.*/, async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/admin/, '');
    if (!path.startsWith('/custom-cards')) {
      return route.fulfill(json({ users: [], nextCursor: null }));
    }
    if (method !== 'GET') {
      state.writes.push(`${method} ${path} ${request.postData() ?? ''}`.trim());
    }
    if (state.fail.has(method)) return route.fulfill(json({ error: 'internal' }, 500));
    if (method === 'GET') {
      const status = url.searchParams.get('status');
      const list = state.cards
        .filter((c) => status === 'all' || c.approved === (status === 'approved'))
        .sort((a, b) => Number(a.approved) - Number(b.approved));
      const from = Number(url.searchParams.get('cursor') ?? 0);
      const to = from + pageSize;
      return route.fulfill(
        json({ cards: list.slice(from, to), nextCursor: to < list.length ? String(to) : null }),
      );
    }
    const number = path.split('/')[2]!;
    const card = state.cards.find((c) => c.number === number)!;
    if (method === 'DELETE') {
      state.cards = state.cards.filter((c) => c !== card);
      return route.fulfill({ status: 204, body: '' });
    }
    card.approved = (request.postDataJSON() as { approved: boolean }).approved;
    card.approvedAt = card.approved ? '2026-12-31T12:00:00.000Z' : null;
    card.approvedBy = card.approved ? 'Tamer' : null;
    return route.fulfill(json({ number, approved: card.approved, approvedAt: card.approvedAt }));
  });
  return state;
}

const ADMIN_ME = { isAdmin: true, discordId: '9001' };

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    ),
  ).toBeLessThanOrEqual(0);

const imageLoaded = (img: Locator) =>
  expect
    .poll(() => img.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
    .toBeGreaterThan(0);

test.describe('home: the gear beside Custom Cards (admins)', () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [375, 667],
  ] as const) {
    test(`square, goldenrod, at the slot's right end, a link of its own (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      // the slot without the gear: the menu of a non-admin
      await loggedIn(page);
      await page.goto('/');
      const nav = page.getByRole('navigation', { name: 'Main' });
      const tile = nav.getByRole('link', { name: 'Custom Cards', exact: true });
      const gear = nav.getByRole('link', { name: 'Review custom card uploads' });
      await expect(tile).toBeVisible();
      await expect(gear).toHaveCount(0);
      // four tiles and the starter decks link (human 2027-01-01)
      await expect(nav.getByRole('link')).toHaveCount(5);
      const slot = (await tile.boundingBox())!;
      const menu = (await nav.boundingBox())!;

      await page.unroute('**/api/me');
      await loggedIn(page, ADMIN_ME);
      await installAdminCardApi(page, REVIEW_CARDS());
      await page.reload();
      await expect(gear).toBeVisible();
      await expect(nav.getByRole('link')).toHaveCount(6);
      const t = (await tile.boundingBox())!;
      const g = (await gear.boundingBox())!;
      expect(Math.abs(g.width - g.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g.height - slot.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(t.height - slot.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g.y - t.y)).toBeLessThanOrEqual(0.5);
      // tile and gear fill exactly the former tile, side by side; the menu keeps its size
      expect(Math.abs(t.x - slot.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g.x + g.width - (slot.x + slot.width))).toBeLessThanOrEqual(0.5);
      expect(g.x).toBeGreaterThan(t.x + t.width);
      expect((await nav.boundingBox())!).toEqual(menu);
      // the label is not cut off
      const cut = await tile.locator('span').evaluate((el) => {
        const e = el as unknown as { scrollWidth: number; clientWidth: number };
        return e.scrollWidth - e.clientWidth;
      });
      expect(cut).toBeLessThanOrEqual(0);

      const icon = gear.locator('svg[data-icon="gear"]');
      await expect(icon).toHaveCSS('color', 'rgb(218, 165, 32)');
      await expect(page.getByTestId('admin-button').locator('svg')).toHaveCSS(
        'color',
        'rgb(218, 165, 32)',
      );
      // (two of the fake's cards are pending)
      await expect(gear).toHaveAttribute(
        'title',
        'Review custom card uploads (cards are waiting for approval)',
      );
      await expect(page.locator('a a, a button')).toHaveCount(0);
      await noOverflow(page);
      await page.screenshot({ path: `${SHOTS}/home-admin-${width}.png` });

      await expect(tile).toHaveAttribute('href', '/custom-card');
      await gear.click();
      await expect(page).toHaveURL(/\/custom-card\/review$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Card Review' })).toBeVisible();
    });
  }

  test("the gear's frame blinks yellow while cards wait for approval", async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    const api = await installAdminCardApi(page, REVIEW_CARDS());
    await page.goto('/');
    const gear = page.getByRole('link', { name: 'Review custom card uploads' });
    const frame = page.getByTestId('review-uploads-pending');
    await expect(gear).toHaveAttribute('data-pending', 'true');
    await expect(frame).toHaveCSS('border-top-color', 'rgb(218, 165, 32)');
    await expect(frame).toHaveCSS('animation-name', 'chat-unread');
    await expect(frame).toHaveCSS('animation-iteration-count', 'infinite');
    // the frame lies exactly on the gear's own
    const [f, g] = [(await frame.boundingBox())!, (await gear.boundingBox())!];
    for (const key of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(f[key] - g[key]), key).toBeLessThan(1);
    await page.screenshot({ path: `${SHOTS}/home-admin-pending-1440.png` });
    // reduced motion: a steady yellow frame
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(frame).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // approving the last pending cards on the review page ends it
    await gear.click();
    const pane = page.getByRole('region', { name: 'Card under review' });
    for (const number of ['CUSTOM-003', 'CUSTOM-004']) {
      await page
        .locator(`[data-testid="admin-upload-row"][data-number="${number}"]`)
        .getByRole('button')
        .click();
      await expect(page.getByTestId('admin-upload-review')).toHaveAttribute('data-number', number);
      await pane.getByTestId('admin-upload-approve').click();
      await expect.poll(() => api.cards.find((c) => c.number === number)!.approved).toBe(true);
    }
    await page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('button', { name: 'Back' })
      .click();
    await expect(page).toHaveURL(/\/$/);
    await expect(gear).toHaveAttribute('data-pending', 'false');
    await expect(frame).toHaveCount(0);
  });

  test('no pending cards: the gear has no yellow frame', async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    await installAdminCardApi(page, [adminCard('CUSTOM-001', true, 'Bob')]);
    await page.goto('/');
    const gear = page.getByRole('link', { name: 'Review custom card uploads' });
    await expect(gear).toHaveAttribute('data-pending', 'false');
    await expect(page.getByTestId('review-uploads-pending')).toHaveCount(0);
  });

  test('the admin popover has no Uploads tab any more', async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    await installAdminCardApi(page, REVIEW_CARDS());
    await page.goto('/');
    await page.getByTestId('admin-button').first().click();
    await expect(page.getByTestId('admin-panel').getByRole('tab')).toHaveText(['Bans', 'Reports']);
  });
});

test.describe('/custom-card/review', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('non-admins land on /custom-card, no admin request is sent', async ({ page }) => {
    await loggedIn(page);
    await installCustomCardApi(page);
    const requests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/admin/')) requests.push(r.url());
    });
    await page.goto('/custom-card/review');
    await expect(page).toHaveURL(/\/custom-card$/);
    await expect(page.getByTestId('my-custom-cards')).toBeVisible();
    expect(requests).toEqual([]);
  });

  test('list, filter and the review of one card with its details', async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    await installCustomCardApi(page);
    await installAdminCardApi(page, REVIEW_CARDS());
    await page.goto('/custom-card/review');
    const rows = page.getByTestId('admin-upload-row');
    await expect(rows).toHaveCount(3);
    await expect(page.getByTestId('admin-uploads-count')).toHaveText('3 cards');
    await expect(rows.getByTestId('admin-upload-status')).toHaveText([
      'Pending',
      'Pending',
      'Approved',
    ]);
    await expect(rows.first()).toContainText('Amy');

    // the first card is under review: our rendered image large, never the remote art
    const review = page.getByTestId('admin-upload-review');
    await expect(review).toHaveAttribute('data-number', 'CUSTOM-003');
    const image = review.getByRole('img', { name: 'CUSTOM-003 Pending Dragon' });
    await expect(image).toHaveAttribute('src', /\/api\/custom-cards\/image\/CUSTOM-003\?v=1$/);
    await imageLoaded(image);
    expect((await image.boundingBox())!.width).toBeGreaterThanOrEqual(300);
    const details = review.getByTestId('admin-upload-details');
    await expect(details.getByRole('heading', { name: 'Pending Dragon' })).toBeVisible();
    await expect(details).toContainText('Draw 1 card.');
    await expect(details).toContainText('INHERITED EFFECT');
    await expect(review).toContainText('Amy (1001)');
    await expect(review.getByTestId('admin-upload-art-url')).toHaveAttribute('href', ART_URL);
    await imageLoaded(rows.first().locator('img'));
    await noOverflow(page);
    await page.waitForTimeout(700); // the title's decode animation
    await page.screenshot({ path: `${SHOTS}/review-1440.png` });

    // an approved card: approver and dates; no art
    await rows.nth(2).getByRole('button').click();
    await expect(review).toHaveAttribute('data-number', 'CUSTOM-001');
    await expect(review).toContainText('by Root');
    await expect(review).toContainText('Updated');
    await expect(page.getByTestId('admin-upload-revoke')).toBeVisible();
    await expect(page.getByTestId('admin-upload-approve')).toHaveCount(0);
    await rows.nth(1).getByRole('button').click();
    await expect(review).toHaveAttribute('data-number', 'CUSTOM-004');
    await expect(review.getByTestId('admin-upload-art-url')).toHaveCount(0);

    const filter = page.getByRole('tablist', { name: 'Status' });
    await filter.getByRole('tab', { name: 'Approved' }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-number', 'CUSTOM-001');
    await expect(review).toHaveAttribute('data-number', 'CUSTOM-001');
    await filter.getByRole('tab', { name: 'Pending' }).click();
    await expect(rows).toHaveCount(2);
  });

  test('approve, revoke, delete with a confirmation', async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    await installCustomCardApi(page);
    const api = await installAdminCardApi(page, REVIEW_CARDS());
    await page.goto('/custom-card/review');
    const rows = page.getByTestId('admin-upload-row');
    const review = page.getByTestId('admin-upload-review');
    const pane = page.getByRole('region', { name: 'Card under review' });
    const status = pane.getByTestId('admin-upload-status');
    await page.getByRole('tab', { name: 'Pending' }).click();
    await expect(rows).toHaveCount(2);

    // approved under "Pending": it leaves the list, the review stays on it and shows the result
    await expect(review).toHaveAttribute('data-number', 'CUSTOM-003');
    await pane.getByTestId('admin-upload-approve').click();
    await expect(rows).toHaveCount(1);
    await expect(review).toHaveAttribute('data-number', 'CUSTOM-003');
    await expect(status).toHaveText('Approved');
    // ... and it can be taken back right there
    await pane.getByTestId('admin-upload-revoke').click();
    await expect(rows).toHaveCount(2);
    await expect(status).toHaveText('Pending');

    await pane.getByTestId('admin-upload-delete').click();
    await expect(pane).toContainText('Delete CUSTOM-003?');
    await pane.getByRole('button', { name: 'Cancel' }).click();
    expect(api.writes.filter((w) => w.startsWith('DELETE'))).toEqual([]);
    await pane.getByTestId('admin-upload-delete').click();
    await pane.getByTestId('admin-upload-delete-confirm').click();
    await expect(rows).toHaveCount(1);
    await expect(review).toHaveCount(0);
    await expect(pane).toContainText('Choose a card to review it.');
    expect(api.writes).toEqual([
      'PUT /custom-cards/CUSTOM-003/approval {"approved":true}',
      'PUT /custom-cards/CUSTOM-003/approval {"approved":false}',
      'DELETE /custom-cards/CUSTOM-003',
    ]);
  });

  test('failed actions say so and change nothing; the text does not follow to another card', async ({
    page,
  }) => {
    await loggedIn(page, ADMIN_ME);
    await installCustomCardApi(page);
    const api = await installAdminCardApi(page, REVIEW_CARDS());
    api.fail.add('PUT').add('DELETE');
    await page.goto('/custom-card/review');
    const pane = page.getByRole('region', { name: 'Card under review' });
    const failure = pane.getByTestId('admin-upload-failure');
    await pane.getByTestId('admin-upload-approve').click();
    await expect(failure).toHaveText('CUSTOM-003 could not be approved.');
    await expect(pane.getByTestId('admin-upload-status')).toHaveText('Pending');
    await pane.getByTestId('admin-upload-delete').click();
    await pane.getByTestId('admin-upload-delete-confirm').click();
    await expect(failure).toHaveText('CUSTOM-003 could not be deleted.');
    const rows = page.getByTestId('admin-upload-row');
    await expect(rows).toHaveCount(3);
    await rows.nth(2).getByRole('button').click();
    await expect(failure).toBeEmpty();
    await pane.getByTestId('admin-upload-revoke').click();
    await expect(failure).toHaveText('CUSTOM-001 could not be revoked.');
  });

  test('empty states, a failed list with Retry', async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    await installCustomCardApi(page);
    const api = await installAdminCardApi(page, []);
    await page.goto('/custom-card/review');
    const empty = page.getByTestId('admin-uploads-empty');
    await expect(empty).toHaveText('No custom cards.');
    await expect(page.getByTestId('admin-uploads-count')).toHaveText('0 cards');
    await page.getByRole('tab', { name: 'Pending' }).click();
    await expect(empty).toHaveText('No cards are waiting for review.');

    api.fail.add('GET');
    await page.reload();
    const alert = page.getByRole('alert').filter({ hasText: 'The list could not be loaded.' });
    await expect(alert).toBeVisible();
    await expect(empty).toHaveCount(0);
    api.fail.clear();
    api.cards = REVIEW_CARDS();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByTestId('admin-upload-row')).toHaveCount(3);
    await expect(alert).toHaveCount(0);
  });

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`more cards load at the end of the list (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await loggedIn(page, ADMIN_ME);
      await installCustomCardApi(page);
      const many = Array.from({ length: 20 }, (_, i) =>
        adminCard(`CUSTOM-${String(i + 1).padStart(3, '0')}`, i >= 10, 'Amy'),
      );
      const api = await installAdminCardApi(page, many);
      await page.goto('/custom-card/review');
      const rows = page.getByTestId('admin-upload-row');
      const count = page.getByTestId('admin-uploads-count');
      await expect(rows).toHaveCount(15);
      await expect(count).toHaveText('15+ cards');
      // a failed next page keeps the loaded cards and waits for Retry
      api.fail.add('GET');
      await rows.last().scrollIntoViewIfNeeded();
      const retry = page.getByRole('button', { name: 'Retry' });
      await expect(retry).toBeVisible();
      await expect(rows).toHaveCount(15);
      api.fail.clear();
      await retry.click();
      await expect(rows).toHaveCount(20);
      await expect(count).toHaveText('20 cards');
      await noOverflow(page);
    });
  }

  for (const [width, height] of [
    [1024, 768],
    [844, 390],
  ] as const) {
    test(`tablet / landscape phone: image beside details, actions in reach (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await loggedIn(page, ADMIN_ME);
      await installCustomCardApi(page);
      await installAdminCardApi(page, REVIEW_CARDS());
      await page.goto('/custom-card/review');
      await page.getByTestId('admin-upload-row').first().getByRole('button').click();
      const review = page.getByTestId('admin-upload-review');
      const image = (await review.getByRole('img').first().boundingBox())!;
      const details = (await review.getByTestId('admin-upload-details').boundingBox())!;
      expect(details.x).toBeGreaterThanOrEqual(image.x + image.width);
      expect(details.width).toBeGreaterThanOrEqual(300);
      // a custom card has no Rulings link (human 2027-01-01)
      await expect(review.getByTestId('admin-upload-details')).toContainText(/CUSTOM-\d{3}/);
      await expect(review.getByRole('link', { name: /Rulings/ })).toHaveCount(0);
      // the details' footer line (number, illustrator) is not cut off
      const cut = await review.getByTestId('admin-upload-details').evaluate((el) => {
        const e = el as unknown as { scrollWidth: number; clientWidth: number };
        return e.scrollWidth - e.clientWidth;
      });
      expect(cut).toBeLessThanOrEqual(0);
      await expect(page.getByTestId('admin-upload-approve')).toBeInViewport({ ratio: 1 });
      await noOverflow(page);
      await page.waitForTimeout(700); // the title's decode animation
      await page.screenshot({ path: `${SHOTS}/review-${width}.png` });
    });
  }

  test('phone: the list, the review as a dialog with its actions in reach', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loggedIn(page, ADMIN_ME);
    await installCustomCardApi(page);
    const api = await installAdminCardApi(page, REVIEW_CARDS());
    await page.goto('/custom-card/review');
    const rows = page.getByTestId('admin-upload-row');
    await expect(rows).toHaveCount(3);
    const dialog = page.getByRole('dialog', { name: 'Pending Dragon' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await imageLoaded(rows.first().locator('img'));
    await noOverflow(page);
    await page.waitForTimeout(700); // the title's decode animation
    await page.screenshot({ path: `${SHOTS}/review-list-390.png` });

    await rows.first().getByRole('button').click();
    await expect(dialog).toBeVisible();
    const image = dialog.getByRole('img', { name: 'CUSTOM-003 Pending Dragon' });
    await imageLoaded(image);
    expect((await image.boundingBox())!.width).toBeGreaterThanOrEqual(300);
    await expect(dialog.getByTestId('admin-upload-approve')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `${SHOTS}/review-dialog-390.png` });
    await dialog.getByTestId('admin-upload-details').scrollIntoViewIfNeeded();
    await expect(dialog.getByTestId('admin-upload-details')).toBeInViewport();
    await page.screenshot({ path: `${SHOTS}/review-dialog-details-390.png` });
    await dialog.getByTestId('admin-upload-approve').click();
    await expect(dialog.getByTestId('admin-upload-status')).toHaveText('Approved');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-number="CUSTOM-003"]').getByRole('button')).toBeFocused();

    // delete closes the dialog
    await page.locator('[data-number="CUSTOM-004"]').getByRole('button').click();
    // the next card opens at its image, not at the scroll position of the one before
    await expect(page.getByRole('dialog').getByRole('img').first()).toBeInViewport({ ratio: 0.95 });
    await page.getByTestId('admin-upload-delete').click();
    await page.screenshot({ path: `${SHOTS}/review-dialog-delete-390.png` });
    await page.getByTestId('admin-upload-delete-confirm').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    expect(api.writes).toEqual([
      'PUT /custom-cards/CUSTOM-003/approval {"approved":true}',
      'DELETE /custom-cards/CUSTOM-004',
    ]);
  });
});

test.describe('deckbuilder: Alt. Art and Custom switches', () => {
  for (const width of [1440, 390]) {
    test(`custom cards hidden by default, shown with the Custom switch (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
      await loggedIn(page);
      await installCustomCardApi(page, {
        approved: [customCard('CUSTOM-001', { name: 'Guilmon Custom' })],
      });
      await page.goto('/decks/new');
      const form = page.getByRole('search', { name: 'Search cards' });
      const alt = form.getByRole('switch', { name: 'Alt. Art' });
      const custom = form.getByRole('switch', { name: 'Custom' });
      await expect(alt).toHaveAttribute('aria-checked', 'true');
      await expect(custom).toHaveAttribute('aria-checked', 'false');
      // ACE stays a checkbox
      await expect(form.getByRole('checkbox', { name: 'ACE' })).toHaveCount(1);
      await form.getByRole('textbox', { name: 'Name', exact: true }).fill('guilmon');
      const results = page.getByTestId('search-results');
      await expect(results.getByAltText('Guilmon BT1-009')).toBeVisible();
      await expect(results.getByAltText('Guilmon Custom CUSTOM-001')).toHaveCount(0);
      await custom.click();
      await expect(custom).toHaveAttribute('aria-checked', 'true');
      await expect(results.getByAltText('Guilmon Custom CUSTOM-001')).toBeVisible();
      // the icon follows the state: eye on, eye-slash off
      await expect(custom.locator('svg')).toHaveAttribute('data-icon', 'eye');
      await alt.click();
      await expect(alt.locator('svg')).toHaveAttribute('data-icon', 'eye-slash');
      // no horizontal overflow
      const overflow = await page.evaluate<number>(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await page.waitForTimeout(300); // the knob's transition
      await form.screenshot({ path: `${SHOTS}/deckbuilder-filters-${width}.png` });
    });
  }
});

const CUSTOM_DECK = {
  ...FIXTURE_DECK,
  id: 'd-custom',
  name: 'Custom Deck',
  main: [...FIXTURE_DECK.main.slice(0, 49), 'CUSTOM-001'],
};

const SHORT_CUSTOM_DECK = {
  ...CUSTOM_DECK,
  id: 'd-custom-short',
  name: 'Short Custom',
  main: CUSTOM_DECK.main.slice(20),
};
const YELLOW = 'rgb(255, 216, 61)';
const CORAL = 'rgb(255, 127, 80)';
const WRENCH_LABEL = 'Contains custom cards: only playable in "Unlimited + Custom Cards" rooms';

for (const width of [1440, 390])
  for (const theme of ['digital', 'nature'] as const)
    test(`deck tile ${width} ${theme}: one wrench instead of the format icons`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        `globalThis.localStorage.setItem('drasil.theme', ${JSON.stringify(theme)})`,
      );
      await loggedIn(page);
      await page.route('**/api/decks', (route) =>
        route.fulfill(json([FIXTURE_DECK, CUSTOM_DECK, SHORT_CUSTOM_DECK])),
      );
      await page.goto('/decks');
      const plain = page.getByRole('article', { name: 'Fixture Deck' });
      const custom = page.getByRole('article', { name: 'Custom Deck' });
      const short = page.getByRole('article', { name: 'Short Custom' });
      const wrench = custom.getByTestId('custom-deck-icon');
      await expect(wrench).toBeVisible();
      await expect(wrench).toHaveAttribute('data-icon', 'screwdriver-wrench');
      await expect(wrench).toHaveAccessibleName(WRENCH_LABEL);
      await expect(custom.getByTestId('deck-formats')).toHaveAttribute('title', WRENCH_LABEL);
      await expect(wrench).toHaveCSS('color', YELLOW);
      // the only mark of the tile, no format icon left
      await expect(custom.locator('[data-format]')).toHaveCount(0);
      await expect(custom.getByTestId('custom-card-mark')).toHaveCount(0);
      // an incomplete one: coral, the label says why
      await expect(short.getByTestId('custom-deck-icon')).toHaveCSS('color', CORAL);
      await expect(short.getByTestId('custom-deck-icon')).toHaveAccessibleName(
        `${WRENCH_LABEL} (main deck not 50 cards)`,
      );
      // a deck without custom cards: the 2×2 grid as before
      await expect(plain.locator('[data-format]')).toHaveCount(4);
      await expect(plain.getByTestId('custom-deck-icon')).toHaveCount(0);
      // 20 px high, centred in a box of the grid's size at the grid's place
      const icon = (await wrench.boundingBox())!;
      const box = (await custom.getByTestId('deck-formats').boundingBox())!;
      const grid = (await plain.getByTestId('deck-formats').boundingBox())!;
      const tile = (await custom.boundingBox())!;
      const plainTile = (await plain.boundingBox())!;
      expect(icon.height).toBeCloseTo(20, 0);
      expect([box.width, box.height]).toEqual([grid.width, grid.height]);
      expect(box.x - tile.x).toBeCloseTo(grid.x - plainTile.x, 0);
      expect(box.y - tile.y).toBeCloseTo(grid.y - plainTile.y, 0);
      expect(icon.x + icon.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
      expect(icon.y + icon.height / 2).toBeCloseTo(box.y + box.height / 2, 0);
      await custom.screenshot({ path: `${SHOTS}/tile-custom-${theme}-${width}.png` });
      await page.screenshot({ path: `${SHOTS}/decks-custom-${theme}-${width}.png` });
    });

for (const width of [1440, 390])
  for (const theme of ['digital', 'nature'] as const)
    test(`deck editor ${width} ${theme}: the title bar's wrench follows the lists live`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
      await page.addInitScript(
        `globalThis.localStorage.setItem('drasil.theme', ${JSON.stringify(theme)})`,
      );
      await loggedIn(page);
      await installCustomCardApi(page, {
        approved: [customCard('CUSTOM-001', { name: 'Guilmon Custom' })],
      });
      // 49 cards: the custom card completes the deck
      const edited = { ...FIXTURE_DECK, id: 'd-edit', main: FIXTURE_DECK.main.slice(0, 49) };
      await page.route('**/api/decks/d-edit', (route) => route.fulfill(json(edited)));
      await page.goto('/decks/d-edit');
      const deckWindow = page.getByTestId('deck-window');
      const formats = deckWindow.getByTestId('deck-formats');
      const wrench = deckWindow.getByTestId('custom-deck-icon');
      await expect(formats.locator('[data-format]')).toHaveCount(4);
      await expect(wrench).toHaveCount(0);

      const form = page.getByRole('search', { name: 'Search cards' });
      await form.getByRole('switch', { name: 'Custom' }).click();
      await form.getByRole('textbox', { name: 'Name', exact: true }).fill('guilmon custom');
      await page.getByTestId('search-results').getByAltText('Guilmon Custom CUSTOM-001').click();
      await expect(deckWindow.getByTestId('stat-main')).toHaveText('50 / 50');
      await expect(formats.locator('[data-format]')).toHaveCount(0);
      await expect(wrench).toHaveAttribute('data-icon', 'screwdriver-wrench');
      await expect(wrench).toHaveAccessibleName(WRENCH_LABEL);
      await expect(wrench).toHaveCSS('color', YELLOW);
      expect((await wrench.boundingBox())!.height).toBeCloseTo(16, 0);
      await deckWindow.scrollIntoViewIfNeeded();
      await page.waitForTimeout(700); // the title's decode animation
      await page.screenshot({ path: `${SHOTS}/editor-custom-${theme}-${width}.png` });
      if (width > 500)
        await deckWindow.screenshot({
          path: `${SHOTS}/editor-header-${theme}-${width}.png`,
        });

      // without it: the four format icons again
      const stack = deckWindow.locator('[data-testid="deck-stack"][data-card="CUSTOM-001"]');
      await stack.getByRole('button', { name: 'Remove Guilmon Custom' }).click();
      await expect(wrench).toHaveCount(0);
      await expect(formats.locator('[data-format]')).toHaveCount(4);
    });

const ME: PresenceEntry = { id: 'u1', displayName: 'Tamer', inGame: false };

async function lobbySetup(page: Page, options: Parameters<typeof installLobbyMock>[1] = {}) {
  await loggedIn(page);
  await installPresenceMock(page, [ME]);
  await installFriendsApi(page, { friends: [] });
  const lobby = await installLobbyMock(page, options);
  await page.route('**/api/decks', (route) => route.fulfill(json([CUSTOM_DECK, FIXTURE_DECK])));
  return lobby;
}

test.describe('rooms', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('create: "Unlimited + Custom Cards" is a format, no switch for custom cards', async ({
    page,
  }) => {
    const lobby = await lobbySetup(page, {
      createdId: 'g-new',
      rooms: [
        {
          gameId: 'g-open',
          title: 'Custom night',
          leaderName: 'Amy',
          format: 'custom',
          players: 1,
          spectators: 0,
          hasPassword: false,
          spectatorsAllowed: true,
        },
      ],
      lobbies: [lobbyStatus('g-new', { format: 'custom' })],
    });
    await page.goto('/game');
    const section = page.getByRole('region', { name: 'Create room' });
    await expect(page.getByTestId('room-row')).toContainText('Amy · Unlimited + Custom Cards');
    await expect(section.getByRole('switch')).toHaveCount(2); // spectators, private
    await section.getByRole('combobox', { name: 'Room format' }).click();
    await page
      .getByRole('listbox')
      .getByRole('option', { name: /^Unlimited \+ Custom Cards/ })
      .click();
    await expect(page.getByTestId('create-room-format-help')).toHaveText(
      'No ban list, custom cards allowed',
    );
    await page.screenshot({ path: `${SHOTS}/create-room-custom-1440.png`, fullPage: true });
    await section.getByRole('button', { name: 'Create room' }).click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    expect(lobby.created).toEqual([
      {
        format: 'custom',
        visibility: 'public',
        spectatorsAllowed: true,
        title: "Tamer's room",
      },
    ]);
    await expect(page.getByRole('radio', { name: 'Unlimited + Custom Cards' })).toBeChecked();
    await expect(page.getByTestId('lobby-settings').getByRole('switch')).toHaveCount(2);
  });

  test('a room of another format: the custom deck is greyed out with a reason', async ({
    page,
  }) => {
    await lobbySetup(page, {
      lobbies: [
        lobbyStatus('g1', {
          participants: [lobbyParticipant('u1', 'Tamer', 'player')],
        }),
      ],
    });
    await page.goto('/game/g1');
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    await expect(page.getByTestId('lobby-custom-cards-hint')).toHaveText(
      'Decks with custom cards can only be played in "Unlimited + Custom Cards" rooms.',
    );
    // the default deck is the playable one, never the custom deck
    const select = page.getByRole('combobox', { name: 'Deck' });
    await expect(select).toContainText('Fixture Deck');
    await select.click();
    const option = page.getByRole('option', { name: /Custom Deck \(custom cards\)/ });
    await expect(option).toHaveAttribute('aria-disabled', 'true');
    await expect(option.getByTestId('custom-card-mark')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/lobby-custom-deck-blocked-1440.png` });
    await option.click({ force: true });
    await expect.poll(async () => (await lobbySent(page)).length).toBeGreaterThan(0);
    expect(await lobbySent(page)).not.toContainEqual({ kind: 'deck', deckKey: 'mine:d-custom' });
  });

  test('an "Unlimited + Custom Cards" room: a complete custom deck can be picked', async ({
    page,
  }) => {
    await lobbySetup(page, {
      lobbies: [
        lobbyStatus('g1', {
          format: 'custom',
          participants: [lobbyParticipant('u1', 'Tamer', 'player')],
        }),
      ],
    });
    await page.route('**/api/decks', (route) =>
      route.fulfill(json([CUSTOM_DECK, SHORT_CUSTOM_DECK, FIXTURE_DECK])),
    );
    await page.goto('/game/g1');
    const select = page.getByRole('combobox', { name: 'Deck' });
    await select.click();
    await expect(page.getByRole('option', { name: /Short Custom \(incomplete\)/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(page.getByRole('option', { name: 'Fixture Deck' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.getByRole('option', { name: 'Custom Deck' }).click();
    await expect
      .poll(() => lobbySent(page))
      .toContainEqual({ kind: 'deck', deckKey: 'mine:d-custom' });
    await expect(page.getByTestId('lobby-custom-cards-hint')).toHaveCount(0);
    // the room took it: the tile shows the wrench, the start is free
    const participants = (format: 'custom' | 'unlimited') => ({
      format,
      participants: [
        lobbyParticipant(
          'u1',
          'Tamer',
          'player',
          { name: 'Custom Deck', eligible: format === 'custom', hasCustomCards: true },
          'mine:d-custom',
        ),
        lobbyParticipant('u-amy', 'Amy', 'player', { name: 'Ready', eligible: true }),
      ],
    });
    await pushLobby(page, lobbyStatus('g1', participants('custom')));
    await expect(page.getByTestId('lobby-deck').getByTestId('custom-deck-icon')).toBeVisible();
    await expect(page.getByTestId('lobby-start')).toBeEnabled();
    await page.screenshot({ path: `${SHOTS}/lobby-custom-format-1440.png` });
    // the leader picks another format: the deck stays and blocks the start with the reason
    await pushLobby(page, lobbyStatus('g1', participants('unlimited')));
    await expect(page.getByTestId('lobby-start')).toBeDisabled();
    await expect(page.getByTestId('lobby-hint')).toHaveText(
      'Decks with custom cards can only be played in "Unlimited + Custom Cards" rooms.',
    );
    await expect(page.getByTestId('lobby-deck-state').first()).toContainText(
      'Custom Deck (custom cards)',
    );
  });

  test('Quick Play: no custom format, decks with custom cards cannot search', async ({ page }) => {
    await lobbySetup(page);
    // remembered by hand: an unknown mode falls back to Standard, the deck stays but is blocked
    await page.addInitScript(
      `globalThis.localStorage.setItem('drasil.quickPlay.u1', '{"format":"custom","deckKey":"mine:d-custom"}')`,
    );
    await page.goto('/game');
    const mode = page.getByRole('combobox', { name: 'Mode' });
    await expect(mode).toHaveText('Standard');
    await mode.click();
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText([
      /^Standard/,
      /^UnlimitedNo ban list$/,
      /^Highlander/,
      /^Pauper/,
      /^Starter Matchups/,
    ]);
    await page.keyboard.press('Escape');
    const find = page.getByTestId('quick-play-action').getByRole('button');
    await expect(find).toBeDisabled();
    await expect(find).toHaveAttribute('title', 'Custom cards are not allowed in Quick Play');
    const select = page.getByRole('combobox', { name: 'Deck' }).first();
    await select.click();
    await expect(
      page.getByRole('option', { name: /Custom Deck \(custom cards\)/ }),
    ).toHaveAttribute('aria-disabled', 'true');
  });
});
