import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { FALLBACK_CARD, type Card, type CustomCardDto } from '@drasil/shared';
import { installFriendsApi, installPresenceMock, type PresenceEntry } from './friendsMock';
import { FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';
import { installLobbyMock, lobbyParticipant, lobbySent, lobbyStatus } from './lobbyMock';

/*
 * Saved custom cards (ADR-091) end to end without a backend: the /custom-card save flow and the
 * own list, the admin Uploads tab, the deckbuilder's Alt. Art / Custom switches, the © on deck
 * panels, "Allow custom cards" when creating a room and the blocked custom deck in a room / Quick
 * Play. `/api/custom-cards/*` and `/api/admin/*` are stateful `page.route` fakes.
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
    await expect(mine.getByTestId('my-custom-cards-quota')).toHaveText('1 / 10');
    await expect(mine.getByTestId('my-custom-card')).toHaveCount(1);
    await expect(mine.getByTestId('my-custom-card-status')).toHaveText('Approved');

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

    await expect(mine.getByTestId('my-custom-cards-quota')).toHaveText('2 / 10');
    const rows = mine.getByTestId('my-custom-card');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAttribute('data-number', 'CUSTOM-002');
    await expect(rows.first()).toHaveAttribute('data-editing', 'true');
    await expect(rows.first().getByTestId('my-custom-card-status')).toHaveText('Pending');
    await expect(page.getByTestId('custom-card-editing')).toContainText('CUSTOM-002');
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

    // delete asks first; the opened card is gone → a new draft
    await rows.nth(1).getByRole('button', { name: 'Delete CUSTOM-007' }).click();
    await rows.nth(1).getByTestId('my-custom-card-delete-confirm').click();
    await expect(rows).toHaveCount(1);
    expect(api.seen.some((r) => r.method === 'DELETE' && r.path === '/CUSTOM-007')).toBe(true);
    await expect(page.getByTestId('custom-card-number')).toHaveText('CUSTOM-XXX');
  });

  test('at the limit a new card is not saved (quota message)', async ({ page }) => {
    await loggedIn(page);
    const mine = Array.from({ length: 10 }, (_, i) =>
      dto(`CUSTOM-${String(i + 1).padStart(3, '0')}`, false),
    );
    const api = await installCustomCardApi(page, { mine });
    await page.goto('/custom-card');
    await expect(page.getByTestId('my-custom-cards-quota')).toHaveText('10 / 10');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save-notice')).toContainText('already have 10');
    expect(api.seen.filter((r) => r.method === 'POST')).toEqual([]);
  });
});

test.describe('admin Uploads tab', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('pending first, image + owner + art link; approve, revoke, delete with confirm', async ({
    page,
  }) => {
    await loggedIn(page, { isAdmin: true, discordId: '9001' });
    await installCustomCardApi(page);
    const cards = [
      {
        ...dto('CUSTOM-003', false),
        owner: { id: 'u-amy', displayName: 'Amy', discordId: '1001' },
        approvedAt: null,
        approvedBy: null,
      },
      {
        ...dto('CUSTOM-001', true, { updatedAt: '2026-11-16T11:00:00.000Z' }),
        owner: { id: 'u-bob', displayName: 'Bob', discordId: '1002' },
        approvedAt: '2026-11-16T12:00:00.000Z',
        approvedBy: 'Admin',
      },
    ];
    const writes: string[] = [];
    await page.route(/\/api\/admin\/.*/, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/^\/api\/admin/, '');
      if (path === '/custom-cards' && request.method() === 'GET') {
        const status = url.searchParams.get('status');
        const list = cards.filter((c) => status !== 'pending' || !c.approved);
        return route.fulfill(json({ cards: list, nextCursor: null }));
      }
      if (path.startsWith('/custom-cards/')) {
        writes.push(`${request.method()} ${path} ${request.postData() ?? ''}`.trim());
        const number = path.split('/')[2]!;
        const card = cards.find((c) => c.number === number)!;
        if (request.method() === 'DELETE') {
          cards.splice(cards.indexOf(card), 1);
          return route.fulfill({ status: 204, body: '' });
        }
        card.approved = (request.postDataJSON() as { approved: boolean }).approved;
        return route.fulfill(json({ number, approved: card.approved, approvedAt: null }));
      }
      return route.fulfill(json({ users: [], nextCursor: null }));
    });
    await page.goto('/');
    await page.getByTestId('admin-button').first().click();
    const panel = page.getByTestId('admin-panel');
    const tabs = panel.getByRole('tab');
    await expect(tabs).toHaveText(['Bans', 'Reports', 'Uploads']);
    await panel.getByRole('tab', { name: 'Uploads' }).click();
    const rows = panel.getByTestId('admin-upload-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAttribute('data-number', 'CUSTOM-003');
    await expect(rows.first().getByTestId('admin-upload-status')).toHaveText('Pending');
    await expect(rows.first()).toContainText('Amy');
    // our rendered image, never the remote art; the art URL is a link
    await expect(rows.first().locator('img')).toHaveAttribute(
      'src',
      /\/api\/custom-cards\/image\/CUSTOM-003\?v=1$/,
    );
    await expect(rows.first().getByTestId('admin-upload-art-url')).toHaveAttribute('href', ART_URL);
    await expect(rows.nth(1)).toContainText('Approved');
    await expect(rows.nth(1)).toContainText('by Admin');
    for (const i of [0, 1]) {
      const img = rows.nth(i).locator('img');
      await expect
        .poll(() => img.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
        .toBeGreaterThan(0);
    }
    await page.screenshot({ path: `${SHOTS}/admin-uploads-1440.png` });

    await rows.first().getByTestId('admin-upload-approve').click();
    await expect(rows.first().getByTestId('admin-upload-status')).toHaveText('Approved');
    await rows.nth(1).getByTestId('admin-upload-revoke').click();
    await expect(rows.nth(1).getByTestId('admin-upload-status')).toHaveText('Pending');
    await rows.first().getByTestId('admin-upload-delete').click();
    await expect(rows.first()).toContainText('Delete CUSTOM-003?');
    await rows.first().getByTestId('admin-upload-delete-confirm').click();
    await expect(rows).toHaveCount(1);
    expect(writes).toEqual([
      'PUT /custom-cards/CUSTOM-003/approval {"approved":true}',
      'PUT /custom-cards/CUSTOM-001/approval {"approved":false}',
      'DELETE /custom-cards/CUSTOM-003',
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

test('deck panel: © before the title of a deck with custom cards', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loggedIn(page);
  await page.route('**/api/decks', (route) => route.fulfill(json([FIXTURE_DECK, CUSTOM_DECK])));
  await page.goto('/decks');
  const custom = page.getByRole('article', { name: 'Custom Deck' });
  const plain = page.getByRole('article', { name: 'Fixture Deck' });
  await expect(custom.getByTestId('custom-card-mark')).toBeVisible();
  await expect(custom.getByRole('img', { name: 'Contains custom cards' })).toBeVisible();
  await expect(plain.getByTestId('custom-card-mark')).toHaveCount(0);
  await expect(custom.getByTestId('custom-card-mark')).toHaveCSS('color', 'rgb(201, 162, 39)');
  await custom.screenshot({ path: `${SHOTS}/deck-panel-custom-mark.png` });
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

  test('create: "Allow custom cards" (default off) goes into the POST', async ({ page }) => {
    const lobby = await lobbySetup(page, {
      createdId: 'g-new',
      rooms: [
        {
          gameId: 'g-open',
          title: 'Custom night',
          leaderName: 'Amy',
          format: 'standard',
          players: 1,
          spectators: 0,
          hasPassword: false,
          spectatorsAllowed: true,
          customCardsAllowed: true,
        },
      ],
      lobbies: [lobbyStatus('g-new', { customCardsAllowed: true })],
    });
    await page.goto('/game');
    const section = page.getByRole('region', { name: 'Create room' });
    // the room list marks rooms that allow custom cards
    await expect(page.getByTestId('room-custom-cards')).toBeVisible();
    const toggle = section.getByRole('switch', { name: 'Allow custom cards' });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await section.screenshot({ path: `${SHOTS}/create-room-custom-cards-1440.png` });
    await section.getByRole('button', { name: 'Create room' }).click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    expect(lobby.created).toEqual([expect.objectContaining({ customCardsAllowed: true })]);
    await expect(page.getByTestId('lobby-custom-cards')).toHaveText('Custom cards');
  });

  test('a room without custom cards: the custom deck is greyed out with a reason', async ({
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
    await expect(page.getByTestId('lobby-custom-cards')).toHaveText('No custom cards');
    await expect(page.getByTestId('lobby-custom-cards-hint')).toContainText(
      'Custom cards are not allowed in this room.',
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

  test('a room that allows them: the custom deck can be picked, © in the select', async ({
    page,
  }) => {
    await lobbySetup(page, {
      lobbies: [
        lobbyStatus('g1', {
          customCardsAllowed: true,
          participants: [lobbyParticipant('u1', 'Tamer', 'player')],
        }),
      ],
    });
    await page.goto('/game/g1');
    const select = page.getByRole('combobox', { name: 'Deck' });
    await select.click();
    await page.getByRole('option', { name: 'Custom Deck' }).click();
    await expect
      .poll(() => lobbySent(page))
      .toContainEqual({ kind: 'deck', deckKey: 'mine:d-custom' });
    await expect(page.getByTestId('lobby-custom-cards-hint')).toHaveCount(0);
  });

  test('Quick Play: decks with custom cards cannot search', async ({ page }) => {
    await lobbySetup(page);
    await page.goto('/game');
    const select = page.getByRole('combobox', { name: 'Deck' }).first();
    await select.click();
    await expect(
      page.getByRole('option', { name: /Custom Deck \(custom cards\)/ }),
    ).toHaveAttribute('aria-disabled', 'true');
  });
});
