import { expect, test, type Page } from '@playwright/test';
import { STARTER_DECKS, expandDeck } from '@drasil/shared';

// Screenshots (outside the repo; override with E2E_SHOTS).
const SHOTS = process.env.E2E_SHOTS ?? 'test-results/shots';

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

const card = (
  id: string,
  name: string,
  cardType: string,
  level: number | null,
  over: Record<string, unknown> = {},
): Record<string, unknown> => ({
  uniqueCardNumber: id,
  cardNumber: id.split('_')[0],
  name,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType,
  color: ['Red'],
  attribute: null,
  digivolveConditions: [],
  specialDigivolve: null,
  stage: null,
  digiType: [],
  dp: null,
  playCost: 3,
  level,
  mainEffect: null,
  inheritedEffect: null,
  aceEffect: null,
  burstDigivolve: null,
  digiXros: null,
  dnaDigivolve: null,
  securityEffect: null,
  rule: null,
  linkDP: null,
  linkEffect: null,
  linkRequirement: null,
  assembly: null,
  dualEffect: null,
  optionCardColorRequirement: null,
  optionCardEffect: null,
  restrictions: null,
  illustrator: 'Someone',
  rarity: 'C',
  ...over,
});

const CARDS = [
  card('BT1-009', 'Agumon', 'Digimon', 3, { dp: 3000, digiType: ['Reptile'] }),
  card('BT1-009_P1', 'Agumon', 'Digimon', 3, { dp: 3000, digiType: ['Reptile'] }),
  card('ST7-09', 'Gallantmon', 'Digimon', 6, {
    color: ['Red', 'Blue'],
    dp: 12000,
    rarity: 'SR',
    digiType: ['Holy Warrior', 'Royal Knight'],
  }),
  card('ST1-16', 'Gaia Force', 'Option', null, { rarity: 'U' }),
  card('ST7-12', 'Takato Matsuki', 'Tamer', null),
  card('ST7-01', 'Gigimon', 'Digi-Egg', 2),
  // the copy limit is read from the rule text (human 2027-01-01; before: a fixed list of numbers)
  card('BT11-061', 'Rulemon', 'Digimon', 4, {
    rule: "[Rule] You can include up to 50 copies of cards with this card's card number in your deck.",
  }),
  card('BT5-109', 'Bannedmon', 'Digimon', 5, {
    restrictions: { english: 'Banned', japanese: '', chinese: '', korean: '' },
  }),
  card('BT16-011', 'Limitmon', 'Digimon', 5, {
    restrictions: { english: 'Restricted to 1', japanese: '', chinese: '', korean: '' },
  }),
];

const STATS = {
  main: 0,
  egg: 0,
  digimon: 0,
  tamer: 0,
  option: 0,
  lv3: 0,
  lv4: 0,
  lv5: 0,
  lv6: 0,
  lv7: 0,
  red: 0,
  blue: 0,
  green: 0,
  yellow: 0,
  purple: 0,
  black: 0,
  white: 0,
};

interface FakeDeck {
  id: string;
  ownerId: string;
  name: string;
  main: string[];
  egg: string[];
  coverCardNumber: string;
  mainSleeveId: string;
  eggSleeveId: string;
  statistics: typeof STATS;
  allowedFormats: string[];
  createdAt: string;
  updatedAt: string;
}

const deck = (id: string, over: Partial<FakeDeck> = {}): FakeDeck => ({
  id,
  ownerId: 'u1',
  name: `Deck ${id}`,
  main: ['BT1-009'],
  egg: [],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: { ...STATS, main: 1, digimon: 1, lv3: 1, red: 1 },
  allowedFormats: [],
  createdAt: '2026-10-20T10:00:00.000Z',
  updatedAt: '2026-10-20T10:00:00.000Z',
  ...over,
});

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** In-memory deck API: what the editor wrote, and the decks it serves back. */
async function backend(page: Page, { decks = [] as FakeDeck[], quotaFull = false } = {}) {
  const fake = {
    decks: [...decks],
    posts: [] as Record<string, unknown>[],
    puts: [] as Record<string, unknown>[],
    cardRequests: 0,
  };
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/cards', (route) => {
    fake.cardRequests++;
    return route.fulfill(json(CARDS));
  });
  await page.route('**/api/decks', (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      fake.posts.push(body);
      const created = deck(`d${fake.decks.length + 1}`, {
        ...(body as Partial<FakeDeck>),
        coverCardNumber: (body.coverCardNumber as string | undefined) ?? 'BT1-009',
      });
      fake.decks.push(created);
      return route.fulfill(json(created, 201));
    }
    return route.fulfill(json(fake.decks));
  });
  await page.route('**/api/decks/*', (route) => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split('/').pop()!;
    if (id === 'starters') return route.fulfill(json([]));
    if (id === 'quota') {
      return route.fulfill(json({ count: quotaFull ? 32 : fake.decks.length, max: 32 }));
    }
    const found = fake.decks.find((d) => d.id === id);
    if (!found) return route.fulfill(json({ error: 'not_found' }, 404));
    if (request.method() === 'PUT') {
      const body = request.postDataJSON() as Partial<FakeDeck>;
      fake.puts.push(body as Record<string, unknown>);
      Object.assign(found, body);
      return route.fulfill(json(found));
    }
    if (request.method() === 'DELETE') {
      fake.decks = fake.decks.filter((d) => d !== found);
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill(json(found));
  });
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  return fake;
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Page' });
const saveButton = (page: Page) => page.getByTestId('save-deck');
const results = (page: Page) => page.getByTestId('search-results');
const stack = (page: Page, id: string) =>
  page.locator(`[data-testid="deck-stack"][data-card="${id}"]`);
const count = (page: Page, id: string) => stack(page, id).getByTestId('stack-count');

/** Types a name and waits out the 1400ms debounce. */
async function searchName(page: Page, name: string) {
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await expect(results(page)).toBeVisible({ timeout: 5000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Every test starts without a stored draft (reloads inside a test keep it).
    if (!sessionStorage.getItem('e2e-started')) {
      sessionStorage.setItem('e2e-started', '1');
      localStorage.removeItem('drasil.deckDraft');
    }
  });
});

test('/decks: plus tile after the decks, opens /decks/new; no card list request', async ({
  page,
}) => {
  const fake = await backend(page, { decks: [deck('d1')] });
  await page.goto('/decks');
  const section = page.getByRole('region', { name: 'My decks' });
  await expect(section.getByRole('article')).toHaveCount(1);
  const tile = section.getByRole('button', { name: 'New deck' });
  await expect(tile).toBeEnabled();
  // The tile is the last item of the list.
  const last = section.getByTestId('my-deck-tiles').locator(':scope > *').last();
  await expect(last.getByRole('button', { name: 'New deck' }).or(last)).toHaveAttribute(
    'aria-label',
    'New deck',
  );
  expect(fake.cardRequests).toBe(0);
  await tile.click();
  await expect(page).toHaveURL(/\/decks\/new$/);
  await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveValue('New Deck');
});

test('search, add, +/−, copy limit, exemption, save as a new deck', async ({ page }) => {
  const fake = await backend(page);
  await page.goto('/decks/new');
  // Initial state: Gatchmon alone, no cross.
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await expect(page.getByTestId('nothing-found')).toHaveCount(0);
  // A filter that finds nothing: Gatchmon with the cross.
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('zzzz-nonsense');
  await expect(page.getByTestId('nothing-found')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
  await expect(saveButton(page)).toHaveAttribute(
    'aria-label',
    'The main deck needs 1 to 50 cards.',
  );

  await searchName(page, 'agumon');
  await expect(results(page).locator('[data-card]')).toHaveCount(2);
  await expect(page.getByTestId('results-count')).toHaveText('2 results');
  await expect(page.getByTestId('results-window')).not.toContainText('Results');

  await results(page).getByAltText('Agumon BT1-009', { exact: true }).click();
  await expect(count(page, 'BT1-009')).toHaveText('1');
  await expect(saveButton(page)).toBeEnabled();

  const plus = stack(page, 'BT1-009').getByRole('button', { name: 'Add Agumon' });
  await plus.click();
  await plus.click();
  await plus.click();
  await expect(count(page, 'BT1-009')).toHaveText('4');
  await expect(plus).toBeDisabled();
  // A 5th copy is refused from the results too, alt art included (same base number).
  await results(page).getByAltText('Agumon BT1-009', { exact: true }).click();
  await results(page).getByAltText('Agumon BT1-009_P1').click();
  await expect(count(page, 'BT1-009')).toHaveText('4');
  await expect(stack(page, 'BT1-009_P1')).toHaveCount(0);

  await stack(page, 'BT1-009').getByRole('button', { name: 'Remove Agumon' }).click();
  await expect(count(page, 'BT1-009')).toHaveText('3');
  await expect(plus).toBeEnabled();

  // "Rule" card: its rule text allows 50 copies, no warning glow.
  await searchName(page, 'rulemon');
  const rule = results(page).getByAltText('Rulemon BT11-061');
  for (let i = 0; i < 5; i++) await rule.click();
  await expect(count(page, 'BT11-061')).toHaveText('5');
  await expect(stack(page, 'BT11-061')).toHaveAttribute('data-warn', 'false');

  // Option, Tamer, Digi-Egg, Gallantmon.
  await searchName(page, 'a');
  await results(page).getByAltText('Gaia Force ST1-16').click();
  await results(page).getByAltText('Takato Matsuki ST7-12').click();
  await results(page).getByAltText('Gallantmon ST7-09').click();
  await searchName(page, 'gigimon');
  await results(page).getByAltText('Gigimon ST7-01').click();
  await expect(count(page, 'ST7-01')).toHaveText('1');
  await expect(page.getByTestId('stat-main')).toHaveText('11 / 50');
  await expect(page.getByTestId('stat-egg')).toContainText('1 / 5');

  // Cover and sleeves.
  await page.getByRole('button', { name: 'Choose cover' }).click();
  const coverDialog = page.getByRole('dialog', { name: 'Cover card' });
  await coverDialog.getByRole('button', { name: 'Gallantmon ST7-09' }).click();
  await expect(coverDialog.getByRole('button', { name: 'Gallantmon ST7-09' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await coverDialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Choose cover' }).locator('img')).toHaveAttribute(
    'src',
    'https://web-garage.takaotaku.de/ST7-09.webp',
  );
  await page.getByRole('button', { name: 'Choose sleeve' }).click();
  const sleeves = page.getByRole('dialog', { name: 'Main deck sleeve' });
  await sleeves.getByRole('button', { name: 'Guilmon' }).click();
  await sleeves.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Choose sleeve' }).locator('img')).toHaveAttribute(
    'src',
    '/sleeves/main/guilmon.png',
  );
  await page.getByRole('button', { name: 'Choose egg sleeve' }).click();
  const eggSleeves = page.getByRole('dialog', { name: 'Egg deck sleeve' });
  await eggSleeves.getByRole('button', { name: 'Koromon' }).click();
  await page.keyboard.press('Escape');

  const name = page.getByRole('textbox', { name: 'Deck name' });
  await name.fill('My Deck');
  await expect(name).toHaveAttribute('maxlength', '35');

  await saveButton(page).click();
  await expect(page).toHaveURL(/\/decks\/d1$/);
  expect(fake.posts).toEqual([
    {
      name: 'My Deck',
      // old save order: type (Option, Tamer, Digimon), then level, then number
      main: [
        'ST1-16',
        'ST7-12',
        'BT1-009',
        'BT1-009',
        'BT1-009',
        'BT11-061',
        'BT11-061',
        'BT11-061',
        'BT11-061',
        'BT11-061',
        'ST7-09',
      ],
      egg: ['ST7-01'],
      coverCardNumber: 'ST7-09',
      mainSleeveId: 'guilmon',
      eggSleeveId: 'koromon',
    },
  ]);
  // Now the editor of the saved deck: name input and the delete button.
  await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveValue('My Deck');
  await expect(bar(page).getByRole('button', { name: 'Delete deck' })).toBeVisible();
  await expect(count(page, 'BT11-061')).toHaveText('5');
  // The draft is gone: /decks/new starts empty again.
  await page.goto('/decks/new');
  await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveValue('New Deck');
  await expect(page.getByTestId('deck-stack')).toHaveCount(0);
});

test('a loaded deck over the copy limit glows; exempt and fallback stacks do not', async ({
  page,
}) => {
  await backend(page, {
    decks: [
      deck('d1', {
        main: [...Array(5).fill('BT1-009'), ...Array(6).fill('BT11-061'), 'NOPE-1', 'NOPE-2'],
      }),
    ],
  });
  await page.goto('/decks/d1');
  await expect(count(page, 'BT1-009')).toHaveText('5');
  await expect(stack(page, 'BT1-009')).toHaveAttribute('data-warn', 'true');
  await expect(stack(page, 'BT1-009')).toHaveCSS('box-shadow', /rgba\(255, 207, 0, 0\.6\)/);
  await expect(count(page, 'BT1-009')).not.toHaveCSS('color', 'rgb(255, 207, 0)');
  await expect(stack(page, 'BT11-061')).toHaveAttribute('data-warn', 'false');
  await expect(stack(page, '1110101')).toHaveAttribute('data-warn', 'false');
  // Fallback stack: + disabled, − removes one unknown entry.
  await expect(stack(page, '1110101').getByRole('button', { name: /^Add/ })).toBeDisabled();
  await stack(page, '1110101')
    .getByRole('button', { name: /^Remove/ })
    .click();
  await expect(count(page, '1110101')).toHaveText('1');
  await stack(page, 'BT1-009').getByRole('button', { name: 'Remove Agumon' }).click();
  await expect(stack(page, 'BT1-009')).toHaveAttribute('data-warn', 'false');
});

test('edit mode: PUT with the changes, brief "Saved"', async ({ page }) => {
  const fake = await backend(page, { decks: [deck('d1')] });
  await page.goto('/decks/d1');
  await expect(count(page, 'BT1-009')).toHaveText('1');
  await stack(page, 'BT1-009').getByRole('button', { name: 'Add Agumon' }).click();
  await page.getByRole('textbox', { name: 'Deck name' }).fill('Renamed');
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute('aria-label', 'Saved');
  expect(fake.puts).toEqual([
    {
      name: 'Renamed',
      main: ['BT1-009', 'BT1-009'],
      egg: [],
      coverCardNumber: 'BT1-009',
      mainSleeveId: 'default',
      eggSleeveId: 'default',
    },
  ]);
  await expect(page).toHaveURL(/\/decks\/d1$/);
  await expect(saveButton(page)).toHaveAttribute('aria-label', 'Save deck', { timeout: 4000 });
});

test('removing the last copy of the cover card switches to the default cover', async ({ page }) => {
  await backend(page, {
    decks: [
      deck('d1', { main: ['ST1-16', 'BT1-009', 'BT1-009', 'ST7-09'], coverCardNumber: 'BT1-009' }),
    ],
  });
  await page.goto('/decks/d1');
  const thumb = page.getByRole('button', { name: 'Choose cover' }).locator('img');
  await page.getByRole('button', { name: 'Choose cover' }).click();
  await page
    .getByRole('dialog', { name: 'Cover card' })
    .getByRole('button', { name: 'Gaia Force ST1-16' })
    .click();
  await page.keyboard.press('Escape');
  await expect(thumb).toHaveAttribute('src', 'https://web-garage.takaotaku.de/ST1-16.webp');
  // Removing another card keeps the chosen cover.
  await stack(page, 'BT1-009').getByRole('button', { name: 'Remove Agumon' }).click();
  await expect(thumb).toHaveAttribute('src', 'https://web-garage.takaotaku.de/ST1-16.webp');
  // The cover card's last copy goes: default cover = last card of the sorted main deck.
  await stack(page, 'ST1-16').getByRole('button', { name: 'Remove Gaia Force' }).click();
  await expect(thumb).toHaveAttribute('src', 'https://web-garage.takaotaku.de/ST7-09.webp');
});

test('delete: confirmation dialog, then back to /decks', async ({ page }) => {
  const fake = await backend(page, { decks: [deck('d1', { name: 'Doomed' })] });
  await page.goto('/decks/d1');
  await bar(page).getByRole('button', { name: 'Delete deck' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete deck Doomed?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(fake.decks).toHaveLength(1);

  await bar(page).getByRole('button', { name: 'Delete deck' }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(/\/decks$/);
  expect(fake.decks).toHaveLength(0);
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('quota 32 / 32: plus tile and Save are disabled', async ({ page }) => {
  await backend(page, { quotaFull: true });
  await page.goto('/decks');
  await expect(page.getByRole('button', { name: 'New deck' })).toBeDisabled();
  // the quota stands under the plus (human 2027-01-01)
  await expect(page.getByTestId('new-tile-quota')).toHaveText('32 / 32');
  const quotaBox = (await page.getByTestId('new-tile-quota').boundingBox())!;
  const plusBox = (await page
    .getByRole('button', { name: 'New deck' })
    .locator('svg')
    .boundingBox())!;
  expect(quotaBox.y).toBeGreaterThanOrEqual(plusBox.y + plusBox.height);
  expect(
    Math.abs(quotaBox.x + quotaBox.width / 2 - (plusBox.x + plusBox.width / 2)),
  ).toBeLessThanOrEqual(1);
  await page.goto('/decks/new');
  await searchName(page, 'agumon');
  await results(page).getByAltText('Agumon BT1-009', { exact: true }).click();
  await expect(count(page, 'BT1-009')).toHaveText('1');
  await expect(saveButton(page)).toBeDisabled();
  await expect(saveButton(page)).toHaveAttribute('aria-label', '32 / 32 decks');
});

test('the draft survives a reload on /decks/new', async ({ page }) => {
  await backend(page);
  await page.goto('/decks/new');
  await searchName(page, 'gallantmon');
  await results(page).getByAltText('Gallantmon ST7-09').click();
  await page.getByRole('textbox', { name: 'Deck name' }).fill('Draft Deck');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveValue('Draft Deck');
  await expect(count(page, 'ST7-09')).toHaveText('1');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('drasil.deckDraft')!));
  expect(stored).toEqual({
    name: 'Draft Deck',
    main: ['ST7-09'],
    egg: [],
    coverCardNumber: null,
    mainSleeveId: 'default',
    eggSleeveId: 'default',
  });
});

test('the plus tile on /decks drops the stored draft: the editor starts empty', async ({
  page,
}) => {
  await backend(page);
  await page.goto('/decks/new');
  await searchName(page, 'gallantmon');
  await results(page).getByAltText('Gallantmon ST7-09').click();
  await page.getByRole('textbox', { name: 'Deck name' }).fill('Draft Deck');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('drasil.deckDraft')))
    .toContain('Draft Deck');
  await page.goto('/decks');
  await page
    .getByRole('region', { name: 'My decks' })
    .getByRole('button', { name: 'New deck' })
    .click();
  await expect(page).toHaveURL(/\/decks\/new$/);
  await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveValue('New Deck');
  await expect(page.getByTestId('deck-stack')).toHaveCount(0);
  // only the tile clears it: a reload or a direct visit still restores a draft (test above)
  const stored = await page.evaluate(() => localStorage.getItem('drasil.deckDraft'));
  expect(stored ?? '').not.toContain('Draft Deck');
});

test('search form: debounce, filters, CLEAR, badges, right click pins details', async ({
  page,
}) => {
  await backend(page);
  await page.goto('/decks/new');
  // Selects apply at once.
  await page.getByRole('combobox', { name: 'Level' }).selectOption('5');
  await expect(results(page).locator('[data-card]')).toHaveCount(2, { timeout: 500 });
  await expect(results(page).getByRole('img', { name: 'Banned', exact: true })).toBeVisible();
  await expect(
    results(page).getByRole('img', { name: 'Restricted to 1', exact: true }),
  ).toBeVisible();
  // A text field waits for the debounce.
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('limit');
  await page.waitForTimeout(600);
  await expect(results(page).locator('[data-card]')).toHaveCount(2);
  await expect(results(page).locator('[data-card]')).toHaveCount(1, { timeout: 3000 });
  // Right click pins the card in the details column, the context menu is suppressed.
  await results(page).getByAltText('Limitmon BT16-011').click({ button: 'right' });
  await page.mouse.move(5, 5);
  await expect(
    page
      .getByRole('complementary', { name: 'Card details' })
      .getByRole('heading', { name: 'Limitmon' }),
  ).toBeVisible();
  // CLEAR with alt arts on: everything unset, the empty state.
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Level' })).toHaveValue('-1');
  // Alt arts off is a filter of its own (old semantics): every base art of the small fixture
  // (the real list stays above 2000 results, i.e. the empty state). CLEAR keeps it off.
  // An eye switch since ADR-091; its label toggles it too.
  await page.getByText('Alt. Art', { exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Alt. Art' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(results(page).locator('[data-card]')).toHaveCount(8);
  // CLEAR keeps alt arts off and applies it (divergence #23): alt arts stay hidden.
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.getByRole('switch', { name: 'Alt. Art' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(results(page).locator('[data-card]')).toHaveCount(8);
  await expect(results(page).getByAltText('Agumon BT1-009_P1')).toHaveCount(0);
  // A select change during a pending text debounce is not overwritten when the timer fires.
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('mon');
  await page.getByRole('combobox', { name: 'Level' }).selectOption('5');
  await page.waitForTimeout(1800);
  await expect(results(page).locator('[data-card]')).toHaveCount(2);
  await expect(results(page).getByAltText('Bannedmon BT5-109')).toBeVisible();
  await expect(results(page).getByAltText('Limitmon BT16-011')).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR' }).click();
  // Alt arts off: only the base art.
  await page.getByRole('combobox', { name: 'Level' }).selectOption('3');
  await expect(results(page).locator('[data-card]')).toHaveCount(1);
  // Colour AND: Red + Blue → Gallantmon only.
  await page.getByRole('combobox', { name: 'Level' }).selectOption('-1');
  await page.getByRole('combobox', { name: 'Colour 1' }).selectOption('Red');
  await page.getByRole('combobox', { name: 'Colour 2' }).selectOption('Blue');
  await expect(results(page).locator('[data-card]')).toHaveCount(1);
  await expect(results(page).getByAltText('Gallantmon ST7-09')).toBeVisible();
});

test("search form: the trait is an autocomplete over the cards' traits", async ({ page }) => {
  await backend(page);
  await page.goto('/decks/new');
  const form = page.getByRole('search', { name: 'Search cards' });
  const trait = form.getByRole('combobox', { name: 'Trait' });
  const options = page.getByRole('listbox', { name: 'Trait' }).getByRole('option');
  // every trait of the card list, A–Z, as soon as the field has the focus
  await trait.click();
  await expect(options).toHaveText(['Holy Warrior', 'Reptile', 'Royal Knight']);
  // typing narrows the suggestions (substring, any case) and filters nothing yet
  await trait.fill('KNI');
  await expect(options).toHaveText(['Royal Knight']);
  await expect(page.getByTestId('search-empty')).toBeVisible();
  // a pick applies at once (no debounce)
  await options.first().click();
  await expect(trait).toHaveValue('Royal Knight');
  await expect(results(page).locator('[data-card]')).toHaveCount(1, { timeout: 500 });
  await expect(results(page).getByAltText('Gallantmon ST7-09')).toBeVisible();
  // keyboard: arrow + Enter picks; both arts of Agumon are Reptiles
  await trait.fill('rep');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(trait).toHaveValue('Reptile');
  await expect(results(page).locator('[data-card]')).toHaveCount(2, { timeout: 500 });
  // text that is no trait falls back to the chosen one when the field is left
  await trait.fill('nothing like that');
  await expect(options).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Illustrator' }).focus();
  await expect(trait).toHaveValue('Reptile');
  // the field sits in the row like the other compact inputs
  const [t, i] = [
    (await trait.locator('..').boundingBox())!,
    // (the glass input's box is two levels above its <input>)
    (await page
      .getByRole('textbox', { name: 'Illustrator' })
      .locator('xpath=../..')
      .boundingBox())!,
  ];
  expect(Math.abs(t.height - i.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(t.y - i.y)).toBeLessThanOrEqual(1);
  await trait.click();
  await page.screenshot({ path: `${SHOTS}/deck-editor-trait-autocomplete.png` });
  // × and CLEAR empty it
  await form.getByRole('button', { name: 'Clear Trait' }).click();
  await expect(trait).toHaveValue('');
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await trait.fill('holy');
  await options.first().click();
  await expect(results(page).locator('[data-card]')).toHaveCount(1);
  await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(trait).toHaveValue('');
});

test('search form: the trait suggestions are not cut off (more than 80 traits)', async ({
  page,
}) => {
  await backend(page);
  // 120 more traits on one card (routes registered later win)
  const many = Array.from({ length: 120 }, (_, n) => `Zeta ${String(n + 1).padStart(3, '0')}`);
  await page.route('**/api/cards', (route) =>
    route.fulfill(json([...CARDS, card('BT9-001', 'Manymon', 'Digimon', 4, { digiType: many })])),
  );
  await page.goto('/decks/new');
  const trait = page.getByRole('combobox', { name: 'Trait' });
  const options = page.getByRole('listbox', { name: 'Trait' }).getByRole('option');
  await trait.click();
  await expect(options).toHaveCount(123);
  await expect(options.last()).toHaveText('Zeta 120');
  // the list scrolls inside the window; the last trait can be reached and picked
  await options.last().scrollIntoViewIfNeeded();
  await options.last().click();
  await expect(trait).toHaveValue('Zeta 120');
  await expect(results(page).getByAltText('Manymon BT9-001')).toBeVisible();
});

test('search form: the Rarity select before the effect text filters by rarity', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await backend(page);
  await page.goto('/decks/new');
  const rarity = page.getByRole('combobox', { name: 'Rarity' });
  // "any" first, then the six rarities
  expect(
    await rarity.evaluate((el) =>
      Array.from((el as unknown as { options: { text: string }[] }).options, (o) => o.text),
    ),
  ).toEqual(['Rar.', 'C', 'U', 'R', 'SR', 'SEC', 'P']);
  await expect(rarity).toHaveValue('');
  // directly in front of the effect text, the colour selects' size
  const r = (await rarity.boundingBox())!;
  const effect = (await page.getByRole('textbox', { name: 'Effect text' }).boundingBox())!;
  const colour = (await page.getByRole('combobox', { name: 'Colour 1' }).boundingBox())!;
  expect(Math.abs(r.y + r.height / 2 - (effect.y + effect.height / 2))).toBeLessThan(3);
  expect(r.x + r.width).toBeLessThanOrEqual(effect.x);
  expect(effect.x - (r.x + r.width)).toBeLessThan(12);
  expect(Math.round(r.width)).toBe(Math.round(colour.width));
  expect(Math.round(r.height)).toBe(Math.round(colour.height));
  await page.getByRole('search', { name: 'Search cards' }).screenshot({
    path: `${SHOTS}/card-search-rarity-1440.png`,
  });
  // applies at once (a select)
  await rarity.selectOption('SR');
  await expect(results(page).locator('[data-card]')).toHaveCount(1, { timeout: 500 });
  await expect(results(page).getByAltText('Gallantmon ST7-09')).toBeVisible();
  await rarity.selectOption('U');
  await expect(results(page).locator('[data-card]')).toHaveCount(1);
  await expect(results(page).getByAltText('Gaia Force ST1-16')).toBeVisible();
  await rarity.selectOption('SEC');
  await expect(page.getByTestId('search-empty')).toBeVisible();
  // CLEAR resets it to "any"
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(rarity).toHaveValue('');
});

const WIDE_DECK = deck('d1', {
  main: ['BT1-009', 'BT1-009_P1', 'ST7-09', 'ST1-16', 'ST7-12', 'BT11-061', 'BT16-011'],
  egg: ['ST7-01'],
});

test('tablet 1024×768: search, results, deck (even heights), assets row at the bottom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await backend(page, { decks: [WIDE_DECK] });
  await page.goto('/decks/d1');
  await searchName(page, 'mon');
  const assets = (await page.getByRole('group', { name: 'Cover and sleeves' }).boundingBox())!;
  const form = (await page.getByTestId('search-window').boundingBox())!;
  const deckBox = (await page.getByTestId('deck-window').boundingBox())!;
  const resultsBox = (await page.getByTestId('results-window').boundingBox())!;
  // Order: search form, results, deck, assets row at the bottom.
  expect(form.y + form.height).toBeLessThanOrEqual(resultsBox.y);
  expect(resultsBox.y + resultsBox.height).toBeLessThanOrEqual(deckBox.y);
  expect(deckBox.y + deckBox.height).toBeLessThanOrEqual(assets.y);
  expect(Math.abs(deckBox.height - resultsBox.height)).toBeLessThanOrEqual(2);
  expect(assets.y + assets.height).toBeLessThanOrEqual(768);
  const [scrollHeight, innerHeight] = await page.evaluate<[number, number]>(
    '[document.documentElement.scrollHeight, innerHeight]',
  );
  expect(scrollHeight).toBeLessThanOrEqual(innerHeight);
  // No details column below xl: a tap opens the details dialog.
  await expect(page.getByRole('complementary', { name: 'Card details' })).toBeHidden();
  await stack(page, 'ST7-09').getByAltText('Gallantmon ST7-09').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/deck-editor-1024x768.png` });
});

test('mobile 390×844: deck and results are single horizontally scrolling rows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await backend(page, { decks: [WIDE_DECK] });
  await page.goto('/decks/d1');
  await searchName(page, 'mon');
  await expect(results(page).locator('[data-card]')).toHaveCount(7);
  // Order: search form, results row, deck row, assets row at the bottom.
  const tops = await Promise.all(
    [
      page.getByTestId('search-window'),
      page.getByTestId('results-window'),
      page.getByTestId('deck-window'),
      page.getByRole('group', { name: 'Cover and sleeves' }),
    ].map(async (el) => (await el.boundingBox())!),
  );
  for (let i = 1; i < tops.length; i++) {
    expect(tops[i - 1]!.y + tops[i - 1]!.height).toBeLessThanOrEqual(tops[i]!.y);
  }
  // Effect text (half width) and the three colour selects share one row.
  const effect = (await page.getByRole('textbox', { name: 'Effect text' }).boundingBox())!;
  const colours = (await page.getByTestId('colour-selects').boundingBox())!;
  expect(Math.abs(effect.y + effect.height / 2 - (colours.y + colours.height / 2))).toBeLessThan(3);
  expect(colours.x).toBeGreaterThan(effect.x + effect.width);
  const ace = (await page.getByText('ACE', { exact: true }).boundingBox())!;
  expect(ace.y).toBeGreaterThan(colours.y + colours.height);
  for (const box of [page.getByTestId('deck-stacks'), results(page)]) {
    await expect(box).toHaveCSS('overflow-x', 'auto');
    expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const tops = await box
      .locator(':scope > [data-card], :scope > [data-testid="deck-stack"]')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops.length).toBeGreaterThanOrEqual(6);
    expect(new Set(tops).size).toBe(1);
  }
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS}/deck-editor-390x844.png`, fullPage: true });
});

test.describe('import / export dialog', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  const openDialog = async (page: Page) => {
    await bar(page).getByRole('button', { name: 'Import / Export' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import / Export' });
    await expect(dialog).toBeVisible();
    return dialog;
  };

  test('edit: export PD to textarea and clipboard, import replaces the deck, invalid text', async ({
    page,
  }) => {
    await backend(page, { decks: [deck('d1', { main: ['BT1-009', 'BT1-009'], egg: ['ST7-01'] })] });
    await page.goto('/decks/d1');
    await expect(count(page, 'BT1-009')).toHaveText('2');
    const dialog = await openDialog(page);
    await expect(dialog.getByRole('radio', { name: 'PD' })).toBeChecked();
    await dialog.getByRole('button', { name: 'Export' }).click();
    const expected = '["BT1-009","BT1-009","ST7-01"]';
    await expect(dialog.getByRole('textbox', { name: 'Deck list' })).toHaveValue(expected);
    await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate<string>('navigator.clipboard.readText()')).toBe(expected);

    // TEXT export
    await dialog.getByText('Text', { exact: true }).click();
    await dialog.getByRole('button', { name: /Export|Copied/ }).click();
    await expect(dialog.getByRole('textbox', { name: 'Deck list' })).toHaveValue(
      '// Deck d1\n\n2 Agumon BT1-009\n1 Gigimon ST7-01',
    );
    await page.screenshot({ path: `${SHOTS}/deck-io-dialog-edit.png` });

    // Invalid: five copies of one base number.
    await dialog.getByText('PD', { exact: true }).click();
    await dialog
      .getByRole('textbox', { name: 'Deck list' })
      .fill(JSON.stringify(Array(5).fill('BT1-009')));
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog.getByRole('status')).toHaveText('INVALID!');
    await expect(dialog.getByRole('status')).toHaveCSS('background-color', 'rgb(220, 20, 60)');
    await expect(dialog.getByRole('status')).toHaveCount(0, { timeout: 5000 });

    // Valid PD import replaces the stacks.
    await dialog
      .getByRole('textbox', { name: 'Deck list' })
      .fill('["ST7-09","ST7-09","ST1-16","ST7-01"]');
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Imported');
    await expect(dialog.getByRole('textbox', { name: 'Deck list' })).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(stack(page, 'BT1-009')).toHaveCount(0);
    await expect(count(page, 'ST7-09')).toHaveText('2');
    await expect(count(page, 'ST1-16')).toHaveText('1');
    await expect(count(page, 'ST7-01')).toHaveText('1');
    await expect(saveButton(page)).toBeEnabled();
  });

  test('starter deck: export and "Add to my collection" copies it and opens the editor', async ({
    page,
  }) => {
    const fake = await backend(page);
    await page.goto('/starter-decks/gallantmon');
    const dialog = await openDialog(page);
    await expect(dialog.getByRole('button', { name: 'Import' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Export' }).click();
    await expect(dialog.getByRole('textbox', { name: 'Deck list' })).not.toHaveValue('');
    await page.screenshot({ path: `${SHOTS}/deck-io-dialog-starter.png` });
    await dialog.getByRole('button', { name: 'Add to my collection' }).click();
    await expect(page).toHaveURL(/\/decks\/d1$/);
    const starter = STARTER_DECKS.find((d) => d.id === 'starter-gallantmon')!;
    expect(fake.posts).toEqual([
      {
        name: starter.name,
        main: expandDeck(starter.main),
        egg: expandDeck(starter.egg),
        coverCardNumber: starter.coverCardNumber,
        mainSleeveId: starter.mainSleeveId,
        eggSleeveId: starter.eggSleeveId,
      },
    ]);
    await expect(bar(page).getByRole('button', { name: 'Delete deck' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Deck name' })).toHaveValue(starter.name);
  });

  test('starter deck at 32 / 32 decks: "Add to my collection" is disabled', async ({ page }) => {
    await backend(page, { quotaFull: true });
    await page.goto('/starter-decks/gallantmon');
    const dialog = await openDialog(page);
    await expect(dialog.getByRole('button', { name: 'Add to my collection' })).toBeDisabled();
    await expect(dialog.getByText('Your collection is full (32 / 32 decks).')).toBeVisible();
  });
});

const ALL_DECK = deck('d1', {
  main: ['BT1-009', 'BT1-009_P1', 'ST7-09', 'ST1-16', 'ST7-12', 'BT11-061', 'BT5-109', 'BT16-011'],
  egg: ['ST7-01'],
});

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 800 },
]) {
  test(`${viewport.width}px editor: ${viewport.width === 1920 ? 'exactly seven stacks and four result cards in a row' : 'no overflow'}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await backend(page, { decks: [ALL_DECK] });
    await page.goto('/decks/d1');
    await expect(page.getByTestId('deck-stack')).toHaveCount(9);
    /** Boxes of a wrapping row container's children, and the container's inner box. */
    const rowsOf = (testId: string, child: string) =>
      page.evaluate<{
        tops: number[];
        firstRight: number;
        left: number;
        width: number;
        padL: number;
        inner: number;
      }>(
        `(() => {
          const box = document.querySelector('[data-testid="${testId}"]');
          const rects = [...box.querySelectorAll('${child}')].map((el) => el.getBoundingClientRect());
          const tops = rects.map((r) => Math.round(r.top));
          const first = rects.filter((r) => Math.round(r.top) === tops[0]);
          const b = box.getBoundingClientRect();
          return {
            tops,
            firstRight: first[first.length - 1].right,
            left: first[0].left,
            width: first[0].width,
            padL: parseFloat(getComputedStyle(box).paddingLeft),
            inner: b.left + box.clientLeft + box.clientWidth,
          };
        })()`,
      );
    const stacks = await rowsOf('deck-stacks', '[data-testid="deck-stack"]');
    const firstRow = stacks.tops.filter((top) => top === stacks.tops[0]).length;
    if (viewport.width === 1920) {
      // the editor's larger card: 110 px + the tile's padding and border; seven fill the row, the
      // 8 px left over are the scrollbar's room (none here: nine stacks do not overflow)
      expect(firstRow).toBe(7);
      expect(stacks.width).toBe(120);
      expect((await page.getByTestId('deck-window').boundingBox())!.width).toBe(934);
      expect(stacks.inner - stacks.firstRight).toBe(8);
    } else expect(firstRow).toBeLessThan(7);
    const section = (await page.getByRole('region', { name: 'Deck' }).boundingBox())!;
    const window = (await page.getByTestId('deck-window').boundingBox())!;
    expect(window.x + window.width).toBeLessThanOrEqual(section.x + section.width + 0.5);
    // the search column: exactly four result cards in a row at every three-column width
    await searchName(page, 'a');
    await expect(results(page).locator('[data-card]')).toHaveCount(6);
    const found = await rowsOf('search-results', '[data-card]');
    expect(found.tops.filter((top) => top === found.tops[0]).length).toBe(4);
    expect(found.width).toBe(105);
    expect((await page.getByTestId('results-window').boundingBox())!.width).toBe(502);
    expect(found.inner - found.firstRight).toBe(8);
    const overflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    expect(overflow).toBeLessThanOrEqual(0);
    if (viewport.width === 1920) {
      await page.screenshot({ path: `${SHOTS}/deck-editor-1920x1080.png` });
    }
  });
}

test.describe('screenshots', () => {
  test('desktop editor with results and a stack, cover dialog', async ({ page }) => {
    await page.setViewportSize({ width: 1760, height: 960 });
    await backend(page);
    await page.goto('/decks/new');
    await searchName(page, 'a');
    await results(page).getByAltText('Gallantmon ST7-09').click();
    await results(page).getByAltText('Agumon BT1-009', { exact: true }).click();
    await results(page).getByAltText('Agumon BT1-009', { exact: true }).click();
    await page.mouse.move(5, 5);
    await expect(count(page, 'BT1-009')).toHaveText('2');
    // Three columns side by side from xl.
    const deckBox = (await page.getByTestId('deck-window').boundingBox())!;
    const resultsBox = (await page.getByTestId('results-window').boundingBox())!;
    expect(resultsBox.x).toBeGreaterThan(deckBox.x + deckBox.width);
    await page.screenshot({ path: `${SHOTS}/deck-editor-desktop.png` });
    const row = page.getByRole('group', { name: 'Cover and sleeves' });
    const buttons = await row.getByRole('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return `${Math.round(r.width)}x${Math.round(r.height)}`;
      }),
    );
    expect(new Set(buttons).size).toBe(1);
    await expect(row.getByText('Cover', { exact: true })).toHaveCSS('writing-mode', 'vertical-rl');
    await row.screenshot({ path: `${SHOTS}/deck-editor-assets-row.png` });
    await page.getByRole('button', { name: 'Choose cover' }).click();
    await expect(page.getByRole('dialog', { name: 'Cover card' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/deck-editor-cover-dialog.png` });
  });

  test('360×740 editor: no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await backend(page);
    await page.goto('/decks/new');
    await searchName(page, 'agumon');
    // Below xl the results sit under the deck window; off-screen tiles skip rendering
    // (`content-visibility: auto`) until scrolled to.
    await results(page).scrollIntoViewIfNeeded();
    await results(page).getByAltText('Agumon BT1-009', { exact: true }).click();
    await expect(count(page, 'BT1-009')).toHaveText('1');
    const overflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/deck-editor-360.png`, fullPage: true });
  });
});
