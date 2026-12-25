import { expect, test, type Page } from '@playwright/test';
import {
  FALLBACK_CARD,
  STARTER_DECKS,
  deckStatistics,
  expandDeck,
  indexCards,
  type Card,
  allowedFormats,
} from '@drasil/shared';

// Screenshots of the mobile dialog (outside the repo; override with E2E_SHOTS).
const SHOTS = process.env.E2E_SHOTS ?? 'test-results/shots';

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

/** Full card record (the details view reads every field). */
const card = (
  id: string,
  cardType: string,
  level: number | null,
  over: Record<string, unknown> = {},
): Record<string, unknown> => ({
  uniqueCardNumber: id,
  cardNumber: id,
  name: `Card ${id}`,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType,
  color: ['Red'],
  attribute: cardType === 'Digimon' ? 'Virus' : null,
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
  ...over,
});

/** ST7-09 carries every effect field, timings, traits and keywords. */
const GALLANTMON = card('ST7-09', 'Digimon', 6, {
  name: 'Gallantmon',
  color: ['Red', 'Blue'],
  stage: 'Mega',
  digiType: ['Holy Knight', 'Royal Knight'],
  dp: 12000,
  playCost: 12,
  digivolveConditions: [{ color: 'Red', cost: 3, level: 5 }],
  mainEffect:
    "[When Digivolving] ＜Blocker＞ Delete 1 of your opponent's [Royal Knight] Digimon.\n[Once Per Turn] ＜Security Attack +1＞",
  inheritedEffect: '[Your Turn] This Digimon gets +1000 DP.',
  securityEffect: '[Security] Play this card.',
  specialDigivolve: 'Digivolve from [Guilmon]',
  burstDigivolve: '＜Burst Digivolve: 0 from [Guilmon]＞',
  dnaDigivolve: '[DNA Digivolve] red Lv.5 + all Lv.5 : Cost 0',
  digiXros: '[DigiXros -2] [Guilmon]×[Growlmon]',
  rule: '[Rule] Name: also treated as [Dukemon].',
  linkDP: 2000,
  linkEffect: '[Your Turn] Gains ＜Rush＞.',
  linkRequirement: '[Link] Lv.4 Digimon',
  assembly: '[Assembly -3] 3 [Guilmon]',
  dualEffect: 'Dual text',
  aceEffect: 'Overflow ＜-4＞',
  illustrator: 'Tamer Artist',
});

const CARDS = [
  card('ST1-16', 'Option', null, { optionCardColorRequirement: 'Red', optionCardEffect: 'x' }),
  card('ST7-11', 'Option', null),
  card('ST7-12', 'Tamer', null, { name: 'Takato Matsuki', inheritedEffect: '[Your Turn] x' }),
  card('BT1-009', 'Digimon', 3, { dp: 3000 }),
  card('ST7-02', 'Digimon', 3),
  card('ST7-03', 'Digimon', 3),
  card('ST7-04', 'Digimon', 4, { dp: 5000 }),
  card('BT1-019', 'Digimon', 4),
  card('ST7-05', 'Digimon', 4),
  card('ST7-06', 'Digimon', 5, { dp: 7000 }),
  card('BT1-020', 'Digimon', 5),
  card('ST7-07', 'Digimon', 5),
  card('ST7-08', 'Digimon', 6),
  GALLANTMON,
  card('ST7-10', 'Digimon', 6),
  card('ST7-01', 'Digi-Egg', 2),
];

/** Own deck with an unknown card: the fallback stack must sit in its sorted place. */
const OWN_DECK = {
  id: 'd1',
  ownerId: 'u1',
  name: 'Own Deck',
  main: ['BT1-009', 'NOPE-1', 'ST7-12'],
  egg: ['ST7-01'],
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: deckStatistics(
    ['BT1-009', 'NOPE-1', 'ST7-12'],
    ['ST7-01'],
    indexCards(CARDS as unknown as Card[]),
  ),
  allowedFormats: [],
  createdAt: '2026-10-18T10:00:00.000Z',
  updatedAt: '2026-10-18T10:00:00.000Z',
};

const GALLANTMON_DECK = STARTER_DECKS.find((d) => d.id === 'starter-gallantmon')!.name;

const STARTERS = STARTER_DECKS.map((deck) => {
  const main = expandDeck(deck.main);
  const egg = expandDeck(deck.egg);
  const index = indexCards(CARDS.map((c) => ({ ...FALLBACK_CARD, ...c }) as Card));
  return {
    ...deck,
    ownerId: null,
    main,
    egg,
    statistics: deckStatistics(main, egg, index),
    allowedFormats: allowedFormats({ main, egg }, index),
  };
});

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function loggedIn(page: Page) {
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/cards', (route) => route.fulfill(json(CARDS)));
  await page.route('**/api/decks', (route) => route.fulfill(json([OWN_DECK])));
  await page.route('**/api/decks/*', (route) => {
    const url = route.request().url();
    if (url.endsWith('/api/decks/d1')) return route.fulfill(json(OWN_DECK));
    if (url.endsWith('/api/decks/starters')) return route.fulfill(json(STARTERS));
    if (url.endsWith('/api/decks/quota')) return route.fulfill(json({ count: 1, max: 32 }));
    return route.fulfill(json({ error: 'not_found' }, 404));
  });
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

const details = (page: Page) => page.getByRole('complementary', { name: 'Card details' });
const separator = (page: Page) =>
  details(page).getByRole('separator', { name: 'Resize image and details' });
const detailsSwitch = (scope: Page | ReturnType<Page['getByRole']>) =>
  scope.getByRole('switch', { name: 'Details' });

test.describe('desktop', () => {
  test('starter deck: name pill, stats, sorted stacks with counts', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByRole('heading', { level: 1, name: 'Gallantmon' })).toBeVisible();
    await expect(page.getByTestId('deck-name')).toHaveCount(0);
    await expect(page.getByTestId('stat-main')).toHaveText('50 / 50');
    await expect(page.getByTestId('stat-egg')).toContainText('4 / 5');
    await expect(page.getByTestId('stat-option')).toContainText('6');
    await expect(page.getByTestId('stat-tamer')).toContainText('4');
    await expect(page.getByTestId('stat-digimon')).toContainText('40');
    await expect(
      page.getByTestId('deck-stats').getByRole('img', { name: 'Level distribution' }),
    ).toHaveCount(1);

    const stacks = page.getByTestId('deck-stack');
    await expect(stacks).toHaveCount(16);
    const order = await stacks.evaluateAll((els) => els.map((el) => el.getAttribute('data-card')));
    expect(order).toEqual([
      'ST7-01',
      'ST1-16',
      'ST7-11',
      'ST7-12',
      'BT1-009',
      'ST7-02',
      'ST7-03',
      'BT1-019',
      'ST7-04',
      'ST7-05',
      'BT1-020',
      'ST7-06',
      'ST7-07',
      'ST7-08',
      'ST7-09',
      'ST7-10',
    ]);
    const counts = await page.getByTestId('stack-count').allTextContents();
    expect(counts).toEqual([
      '4',
      '4',
      '2',
      '4',
      '4',
      '4',
      '2',
      '4',
      '4',
      '2',
      '2',
      '4',
      '4',
      '4',
      '2',
      '4',
    ]);
    for (const stack of await stacks.all()) {
      expect(await stack.getByRole('img').count()).toBeLessThanOrEqual(4);
    }
    await expect(stacks.first().getByRole('img')).toHaveCount(4);
    await expect(stacks.nth(2).getByRole('img')).toHaveCount(2);
  });

  test('empty frame without a card; image and details side by side', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    const panel = details(page);
    const stacksBefore = await page.getByTestId('deck-stacks').boundingBox();
    // Nothing hovered or selected: frame and separator only, both boxes empty.
    await expect(separator(page)).toBeVisible();
    await expect(panel.getByRole('img')).toHaveCount(0);
    await expect(panel.getByRole('heading')).toHaveCount(0);
    await expect(detailsSwitch(panel)).toHaveCount(0);

    const gallantmon = page.getByAltText('Gallantmon ST7-09').first();
    await gallantmon.hover();
    await expect(panel.getByRole('img', { name: 'Gallantmon' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Gallantmon' })).toBeVisible();
    // The column is reserved: hovering does not move the deck.
    expect(await page.getByTestId('deck-stacks').boundingBox()).toEqual(stacksBefore);

    await page.mouse.move(5, 5);
    await expect(panel.getByRole('img')).toHaveCount(0);
    await expect(panel.getByRole('heading')).toHaveCount(0);

    await gallantmon.click();
    await page.getByAltText('Card BT1-009 BT1-009').first().hover();
    await expect(panel.getByRole('heading', { name: 'Card BT1-009' })).toBeVisible();
    await expect(panel.getByRole('img', { name: 'Card BT1-009' })).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(panel.getByRole('heading', { name: 'Gallantmon' })).toBeVisible();
    await expect(panel.getByRole('img', { name: 'Gallantmon' })).toBeVisible();
  });

  test('separator drag persists the split', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await page.getByAltText('Gallantmon ST7-09').first().click();
    const handle = separator(page);
    await expect(handle).toHaveAttribute('aria-valuenow', '50');

    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 100, { steps: 10 });
    await page.mouse.up();

    await expect(handle).not.toHaveAttribute('aria-valuenow', '50');
    const value = Number(await handle.getAttribute('aria-valuenow'));
    expect(value).toBeGreaterThan(50);
    expect(
      await page.evaluate<string | null>("localStorage.getItem('drasil.cardDetailsSplit')"),
    ).toBe(String(value));

    await page.reload();
    await expect(separator(page)).toHaveAttribute('aria-valuenow', String(value));
    const image = (await page.getByTestId('details-image-box').boundingBox())!;
    const text = (await page.getByTestId('details-text-box').boundingBox())!;
    expect(image.height).toBeGreaterThan(text.height);

    // keyboard: ArrowUp moves the separator up by 2 per press
    await separator(page).focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(separator(page)).toHaveAttribute('aria-valuenow', String(value - 4));
    expect(
      await page.evaluate<string | null>("localStorage.getItem('drasil.cardDetailsSplit')"),
    ).toBe(String(value - 4));
  });

  test('hover shows a card in the details panel, click keeps it', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    const panel = details(page);
    const gallantmon = page.getByAltText('Gallantmon ST7-09').first();
    const agumon = page.getByAltText('Card BT1-009 BT1-009').first();

    await agumon.click();
    await expect(panel.getByRole('heading', { name: 'Card BT1-009' })).toBeVisible();

    await gallantmon.hover();
    const name = panel.getByRole('heading', { name: 'Gallantmon' });
    await expect(name).toBeVisible();
    await expect(name).toHaveCSS('text-align', 'center');
    await expect(panel.getByRole('img', { name: 'Gallantmon' })).toBeVisible();
    await expect(panel.getByText('Holy Knight')).toBeVisible();
    await expect(panel.getByText('MAIN EFFECT')).toBeVisible();
    await expect(panel.getByText('SECURITY EFFECT')).toBeVisible();
    await expect(panel.getByText('ACE-4')).toBeVisible();
    await expect(panel.getByRole('link', { name: 'ℹ️ Rulings' }).last()).toHaveAttribute(
      'href',
      'https://digimoncardgame.fandom.com/wiki/ST7-09/Rulings',
    );

    // leaving falls back to the selected card
    await page.mouse.move(5, 5);
    await expect(panel.getByRole('heading', { name: 'Card BT1-009' })).toBeVisible();

    await gallantmon.click();
    await page.mouse.move(5, 5);
    await expect(panel.getByRole('heading', { name: 'Gallantmon' })).toBeVisible();

    // hovering another card wins over the selection
    await agumon.hover();
    await expect(panel.getByRole('heading', { name: 'Card BT1-009' })).toBeVisible();
  });

  test('stacks: own glass panel each, front card at the bottom, copies 5px up behind it', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    const stack = page.getByTestId('deck-stack').first();
    const copies = stack.locator('[data-copy]');
    await expect(copies).toHaveCount(4);
    const boxes = await copies.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          z: Number(
            (
              globalThis as unknown as { getComputedStyle: (e: unknown) => { zIndex: string } }
            ).getComputedStyle(el).zIndex,
          ),
        };
      }),
    );
    // Desktop Chrome is 1280px wide: 100×140 cards.
    expect(boxes[0]!.width).toBeCloseTo(100, 0);
    expect(boxes[0]!.height).toBeCloseTo(140, 0);
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]!.top).toBeCloseTo(boxes[i - 1]!.top - 5, 0);
      expect(boxes[i]!.left).toBeCloseTo(boxes[i - 1]!.left, 0);
      expect(boxes[i]!.z).toBeLessThan(boxes[i - 1]!.z);
    }

    // Every stack panel has the same size, also for 2-copy stacks.
    const fans = await page
      .getByTestId('stack-fan')
      .evaluateAll((els) => els.map((el) => `${el.clientWidth}x${el.clientHeight}`));
    expect(new Set(fans)).toEqual(new Set(['108x163']));

    // The count pill hangs flush under the tile (1px overlap), same width, count centred.
    const tile = await stack.getByTestId('stack-fan').boundingBox();
    const pill = await stack.getByTestId('stack-pill').boundingBox();
    expect(pill!.y).toBeCloseTo(tile!.y + tile!.height - 1, 0);
    expect(pill!.width).toBeCloseTo(tile!.width, 0);
    expect(pill!.x).toBeCloseTo(tile!.x, 0);
    const count = await stack.getByTestId('stack-count').boundingBox();
    expect(count!.x + count!.width / 2).toBeCloseTo(pill!.x + pill!.width / 2, 0);
  });

  test('keyword pill tooltip on hover and focus, with Rulings link', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await page.getByAltText('Gallantmon ST7-09').first().click();
    await page.mouse.move(5, 5);

    const blocker = details(page).getByText('Blocker', { exact: true });
    const tip = page.getByRole('tooltip');
    await expect(tip).toHaveCount(0);
    await blocker.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('This Digimon can block in the blocker timing');
    await expect(tip.getByRole('link', { name: 'ℹ️ Rulings' })).toHaveAttribute(
      'href',
      'https://digimoncardgame.fandom.com/wiki/Blocker#Rulings',
    );
    // Portal: a direct descendant of <body>, outside the details column.
    expect(
      await tip.evaluate(
        (el) => el.closest('[data-floating-ui-portal]')?.parentElement?.tagName ?? null,
      ),
    ).toBe('BODY');
    await expect(details(page).getByRole('tooltip')).toHaveCount(0);
    // The trigger is described by the tooltip.
    const describedBy = await blocker.locator('..').getAttribute('aria-describedby');
    expect(describedBy).toBe(await tip.getAttribute('id'));

    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
  });

  test('view only: no editing controls', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    for (const name of [/save/i, /delete/i, /^\+$/, /^−$/, /search/i]) {
      await expect(page.getByRole('button', { name })).toHaveCount(0);
    }
    // Only the Import / Export dialog button (export and "Add to my collection").
    await expect(page.getByRole('button', { name: 'Import / Export' })).toHaveCount(1);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    // Stack cards: neon select cursor (divergence #14), keyword pills keep `help`.
    await expect(page.getByAltText('Gallantmon ST7-09').first()).toHaveCSS(
      'cursor',
      /\/cursors\/neon-select\.cur/,
    );
    await expect(page.getByRole('searchbox')).toHaveCount(0);
  });

  test('own deck: fallback stack in its sorted position', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/d1');
    await expect(page.getByRole('heading', { level: 1, name: 'Own Deck' })).toBeVisible();
    const order = await page
      .getByTestId('deck-stack')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-card')));
    expect(order).toEqual(['ST7-01', 'ST7-12', '1110101', 'BT1-009']);
  });

  test('unknown or foreign deck id → Deck not found', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/someone-elses');
    await expect(page.getByRole('alert')).toHaveText('Deck not found');
    await page.goto('/decks/starter-nope');
    await expect(page.getByRole('alert')).toHaveText('Deck not found');
  });

  test('deck panel actions open the deck view; back returns to the list', async ({ page }) => {
    await loggedIn(page);
    // the starter decks sit one slide right of My Decks on /decks (human 2026-11-11)
    await page.goto('/decks');
    await page.getByRole('button', { name: 'Show starter decks' }).click();
    await page.getByRole('button', { name: `See ${GALLANTMON_DECK}` }).click();
    await expect(page).toHaveURL(/\/decks\/starter-gallantmon$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Gallantmon' })).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/decks$/);

    await page.goto('/decks');
    await page.getByRole('button', { name: 'Open Own Deck' }).click();
    await expect(page).toHaveURL(/\/decks\/d1$/);
  });
});

test.describe('page bar title', () => {
  // /playground (pinned game shell) keeps its title at the left edge: covered in game-test.spec.ts.
  for (const path of ['/profile', '/game', '/decks', '/decks/starter-gallantmon']) {
    test(`centred on ${path}`, async ({ page }) => {
      await loggedIn(page);
      await page.goto(path);
      const bar = page.getByRole('navigation', { name: 'Page' });
      const title = bar.getByRole('heading', { level: 1 });
      await expect(title).toBeVisible();
      // the inner row (back button · title · actions) spans the pill minus its padding
      const row = await title.locator('..').boundingBox();
      const box = await title.boundingBox();
      expect(Math.abs(box!.x + box!.width / 2 - (row!.x + row!.width / 2))).toBeLessThanOrEqual(2);
    });
  }

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 360, height: 740 },
  ]) {
    test(`${viewport.width}px: a fitting title is fully visible after the decode`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await loggedIn(page);
      // Home first so Digicode is loaded and the decode runs on the client-side navigation.
      await page.goto('/');
      await page.waitForFunction(`document.fonts.check("16px 'Digicode'")`);
      await page.evaluate(`history.pushState({}, '', '/decks/starter-gallantmon');
        dispatchEvent(new PopStateEvent('popstate'))`);
      const title = page.getByRole('heading', { level: 1, name: GALLANTMON_DECK });
      await expect(title).toBeVisible();
      await page.waitForTimeout(1500);
      const row = title.locator('[data-decoded-title]');
      // The decode ran: every letter is a decode cell.
      await expect(row.locator('[data-decode-final]')).toHaveCount(
        [...GALLANTMON_DECK].filter((c) => /[A-Za-z]/.test(c)).length,
      );
      expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(title).toContainText(GALLANTMON_DECK);
    });
  }

  test('long title truncates at 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await loggedIn(page);
    // A deck of someone else (view mode, the name is the decoded title, not the editor's input).
    const long = {
      ...OWN_DECK,
      ownerId: 'u2',
      name: 'A really very long deck name for truncation',
    };
    await page.route('**/api/decks/d1', (route) => route.fulfill(json(long)));
    await page.goto('/decks/d1');
    const title = page.getByRole('heading', { level: 1, name: long.name });
    await expect(title).toBeVisible();
    // The letter row inside the h1 truncates with an ellipsis.
    const row = title.locator('[data-decoded-title]');
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(row).toHaveCSS('text-overflow', 'ellipsis');
    const overflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
]) {
  test(`${viewport.width}×${viewport.height}: stack box reaches the screen bottom, page does not scroll`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    const area = page.getByTestId('deck-stacks');
    const box = await page.getByTestId('deck-window').boundingBox();
    expect(Math.round(box!.y + box!.height)).toBe(viewport.height);
    const [scrollHeight, innerHeight] = await page.evaluate<[number, number]>(
      '[document.documentElement.scrollHeight, innerHeight]',
    );
    expect(scrollHeight).toBeLessThanOrEqual(innerHeight);
    // the box scrolls internally (at 390×844 all 16 stacks happen to fit)
    await expect(area).toHaveCSS('overflow-y', 'auto');
    if (viewport.width === 360) {
      expect(await area.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    }
  });
}

test('desktop: deck window fills its column, no fixed max height', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks/starter-gallantmon');
  await expect(page.getByTestId('deck-stack')).toHaveCount(16);
  const window = page.getByTestId('deck-window');
  await expect(window).toHaveCSS('max-height', 'none');
  await expect(page.getByTestId('deck-stacks')).toHaveCSS('max-height', 'none');
  await expect(page.getByTestId('deck-stacks')).toHaveCSS('overflow-y', 'auto');
  // main has `md:p-4`: its content box ends 16px above the viewport bottom
  const viewport = page.viewportSize()!;
  const box = (await window.boundingBox())!;
  expect(Math.abs(box.y + box.height - (viewport.height - 16))).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${SHOTS}/deck-window-desktop.png` });
});

test('1920×1080: eight stack columns fit at max width, window inside its column', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await page.goto('/decks/starter-gallantmon');
  const stacks = page.getByTestId('deck-stack');
  await expect(stacks).toHaveCount(16);
  const tops = await stacks.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(tops.filter((top) => top === tops[0]).length).toBe(8);
  const section = (await page.getByRole('region', { name: 'Deck' }).boundingBox())!;
  const window = (await page.getByTestId('deck-window').boundingBox())!;
  expect(window.x).toBeGreaterThanOrEqual(section.x - 0.5);
  expect(window.x + window.width).toBeLessThanOrEqual(section.x + section.width + 0.5);
  // Gallantmon sits in the second row, visible without scrolling the deck window.
  await page.getByAltText('Gallantmon ST7-09').first().hover();
  await expect(details(page).getByRole('heading', { name: 'Gallantmon' })).toBeVisible();
  expect(await page.getByTestId('deck-stacks').evaluate((el) => el.scrollTop)).toBe(0);
  await page.screenshot({ path: `${SHOTS}/deck-window-1920x1080.png` });
});

test('1280×800: fewer columns, the window stays inside its column, no overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loggedIn(page);
  await page.goto('/decks/starter-gallantmon');
  await expect(page.getByTestId('deck-stack')).toHaveCount(16);
  const section = (await page.getByRole('region', { name: 'Deck' }).boundingBox())!;
  const window = (await page.getByTestId('deck-window').boundingBox())!;
  expect(window.x + window.width).toBeLessThanOrEqual(section.x + section.width + 0.5);
  const tops = await page
    .getByTestId('deck-stack')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops.filter((top) => top === tops[0]).length).toBeLessThan(8);
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('deck window: title-bar stats and frame, unblurred content area', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks/starter-gallantmon');
  const window = page.getByTestId('deck-window');
  const stats = window.getByTestId('deck-stats');
  await expect(stats).toBeVisible();
  await expect(window.getByTestId('stat-main')).toHaveText('50 / 50');
  await expect(window.getByTestId('stat-main')).toHaveCSS('font-size', '14px');
  await expect(window.getByTestId('stat-egg')).toContainText('4 / 5');
  await expect(stats.getByRole('img', { name: 'Level distribution' })).toHaveCount(1);
  const sortGroup = window.getByRole('group', { name: 'Sort stacks' });
  await expect(sortGroup.getByRole('button')).toHaveText(['DP', 'Lv', 'Cost']);

  // Title bar above the content; the controls sit right of the stats on the same row.
  const statsBox = (await stats.boundingBox())!;
  const groupBox = (await sortGroup.boundingBox())!;
  const area = page.getByTestId('deck-stacks');
  const areaBox = (await area.boundingBox())!;
  expect(statsBox.y + statsBox.height).toBeLessThanOrEqual(areaBox.y);
  expect(groupBox.y + groupBox.height).toBeLessThanOrEqual(areaBox.y);
  expect(groupBox.x).toBeGreaterThan(statsBox.x);
  // Frame blurs, client area does not.
  await expect(window).toHaveCSS('backdrop-filter', /blur/);
  const client = area.locator('..');
  await expect(client).toHaveCSS('background-color', 'rgba(8, 10, 14, 0.35)');
  await expect(client).toHaveCSS('backdrop-filter', 'none');
});

test('sort buttons cycle neutral → desc → asc → neutral; one key at a time', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks/starter-gallantmon');
  const stacks = page.getByTestId('deck-stack');
  await expect(stacks).toHaveCount(16);
  const order = () => stacks.evaluateAll((els) => els.map((el) => el.getAttribute('data-card')));
  const legacy = await order();
  const group = page.getByRole('group', { name: 'Sort stacks' });
  const dp = group.getByRole('button', { name: /^Sort by DP/ });
  const lv = group.getByRole('button', { name: /^Sort by Lv/ });

  await expect(dp).toHaveAttribute('aria-pressed', 'false');
  await expect(dp).toHaveAttribute('data-direction', 'none');
  await expect(dp.locator('svg')).toHaveAttribute('data-icon', 'genderless');

  await dp.click();
  await expect(dp).toHaveAccessibleName('Sort by DP, descending');
  await expect(dp).toHaveAttribute('aria-pressed', 'true');
  await expect(dp.locator('svg')).toHaveAttribute('data-icon', 'caret-down');
  expect((await order()).slice(0, 4)).toEqual(['ST7-09', 'ST7-06', 'ST7-04', 'BT1-009']);
  // no DP: legacy order behind the sorted ones
  expect((await order()).slice(4)).toEqual(
    legacy.filter((key) => !['ST7-09', 'ST7-06', 'ST7-04', 'BT1-009'].includes(key!)),
  );
  await page.screenshot({ path: `${SHOTS}/deck-window-desktop-dp-desc.png` });

  await dp.click();
  await expect(dp).toHaveAccessibleName('Sort by DP, ascending');
  await expect(dp.locator('svg')).toHaveAttribute('data-icon', 'caret-up');
  expect((await order()).slice(0, 4)).toEqual(['BT1-009', 'ST7-04', 'ST7-06', 'ST7-09']);

  await dp.click();
  await expect(dp).toHaveAccessibleName('Sort by DP');
  await expect(dp).toHaveAttribute('aria-pressed', 'false');
  expect(await order()).toEqual(legacy);

  // Activating Lv resets DP.
  await dp.click();
  await lv.click();
  await expect(lv).toHaveAccessibleName('Sort by Lv, descending');
  await expect(dp).toHaveAccessibleName('Sort by DP');
  await expect(dp).toHaveAttribute('aria-pressed', 'false');
  const byLevel = await order();
  expect(byLevel.slice(0, 3)).toEqual(['ST7-08', 'ST7-09', 'ST7-10']);

  // Keyboard focusable and operable.
  await lv.focus();
  await page.keyboard.press('Enter');
  await expect(lv).toHaveAccessibleName('Sort by Lv, ascending');
});

test('desktop: details column reaches the screen bottom, page does not scroll, image fits', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/decks/starter-gallantmon');
  await expect(page.getByTestId('deck-stack')).toHaveCount(16);
  const viewport = page.viewportSize()!;
  const column = await details(page).boundingBox();
  // `md:p-4`: 16px below the column is the viewport bottom
  expect(Math.round(column!.y + column!.height)).toBe(viewport.height - 16);
  const [scrollHeight, innerHeight] = await page.evaluate<[number, number]>(
    '[document.documentElement.scrollHeight, innerHeight]',
  );
  expect(scrollHeight).toBeLessThanOrEqual(innerHeight);

  await page.getByAltText('Gallantmon ST7-09').first().hover();
  const image = await details(page).getByRole('img', { name: 'Gallantmon' }).boundingBox();
  const box = await page.getByTestId('details-image-box').boundingBox();
  expect(image!.y).toBeGreaterThanOrEqual(box!.y);
  expect(image!.y + image!.height).toBeLessThanOrEqual(box!.y + box!.height + 1);
  expect(image!.width / image!.height).toBeCloseTo(0.7, 1);
  // One title-less GlassWindow frame; image and details are tinted panes inside it, connected by
  // the frame band that is the separator.
  const frame = page.getByTestId('details-window');
  await expect(frame).toHaveCSS('backdrop-filter', /blur/);
  await expect(frame.getByTestId('details-image-box')).toHaveCSS(
    'background-color',
    'rgba(8, 10, 14, 0.35)',
  );
  const text = frame.getByTestId('details-text-box');
  await expect(text).toHaveCSS('background-color', 'rgba(8, 10, 14, 0.35)');
  await expect(frame.getByRole('separator', { name: 'Resize image and details' })).toHaveCount(1);
  // Details scroll inside their pane.
  await expect(text).toHaveCSS('overflow-y', 'auto');
  expect(await text.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('full-width stacks box, compact one-row stats bar without level chart', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    const bar = page.getByTestId('deck-stats');
    await expect(bar.getByRole('img', { name: 'Level distribution' })).toHaveCount(0);

    const area = await page.getByTestId('deck-window').boundingBox();
    expect(area!.x).toBe(0);
    expect(area!.width).toBe(360);
    const barBox = await bar.boundingBox();

    // one row: every stat is vertically inside the bar's single line
    const tops = await bar
      .locator('[data-testid^="stat-"]')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(8);
    expect(barBox!.height).toBeLessThan(45);
    await expect(page.getByTestId('stat-main')).toHaveCSS('font-size', '14px');
    // stats and sort buttons share the title bar row
    const group = await page.getByRole('group', { name: 'Sort stacks' }).boundingBox();
    expect(group!.x).toBeGreaterThanOrEqual(barBox!.x + barBox!.width - 1);
    expect(group!.x + group!.width).toBeLessThanOrEqual(360);
    expect(
      Math.abs(group!.y + group!.height / 2 - (barBox!.y + barBox!.height / 2)),
    ).toBeLessThanOrEqual(2);
    await page.screenshot({ path: `${SHOTS}/deck-window-360x740.png` });

    const overflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('no details column; tapping a card opens the details dialog', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    await expect(details(page)).toBeHidden();

    await page.getByAltText('Gallantmon ST7-09').first().click();
    const dialog = page.getByRole('dialog', { name: 'Gallantmon' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img', { name: 'Gallantmon' })).toBeVisible();

    // The toggle sits in the top row, left of the close button, on the same line.
    const toggle = detailsSwitch(dialog);
    const close = dialog.getByRole('button', { name: 'Close' });
    const toggleBox = (await toggle.boundingBox())!;
    const closeBox = (await close.boundingBox())!;
    const dialogBox = (await dialog.boundingBox())!;
    expect(toggleBox.x + toggleBox.width).toBeLessThan(closeBox.x);
    expect(toggleBox.x - dialogBox.x).toBeLessThan(dialogBox.width / 2);
    expect(
      Math.abs(toggleBox.y + toggleBox.height / 2 - (closeBox.y + closeBox.height / 2)),
    ).toBeLessThanOrEqual(1);
    const contentBox = (await dialog.getByTestId('dialog-details-box').boundingBox())!;
    expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(contentBox.y);
    // The image fills the fixed 7:10 box.
    expect(contentBox.width / contentBox.height).toBeCloseTo(0.7, 2);

    await page.screenshot({ path: `${SHOTS}/dialog-image-360x740.png` });
    await toggle.click();
    await expect(dialog.getByText('MAIN EFFECT')).toBeVisible();
    await expect(dialog.getByRole('img', { name: 'Gallantmon' })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/dialog-details-360x740.png` });

    // Same dialog box in both views; the long details scroll inside it.
    const detailsDialogBox = (await dialog.boundingBox())!;
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(detailsDialogBox[key] - dialogBox[key])).toBeLessThanOrEqual(1);
    }
    const scroller = dialog.getByTestId('dialog-details-box').locator('> div');
    expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await toggle.click();
    await expect(dialog.getByRole('img', { name: 'Gallantmon' })).toBeVisible();
    const backBox = (await dialog.boundingBox())!;
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(backBox[key] - dialogBox[key])).toBeLessThanOrEqual(1);
    }
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();

    await page.getByAltText('Card BT1-009 BT1-009').first().click();
    await expect(page.getByRole('dialog', { name: 'Card BT1-009' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // String expression: the e2e tsconfig has no DOM lib.
    const overflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

// A phone held sideways (human 2026-12-25, divergence #151): no image / details toggle.
test.describe('landscape phone 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test('card details dialog: image left, details right, no toggle; portrait gets the toggle back', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    await page.getByAltText('Gallantmon ST7-09').first().click();
    const dialog = page.getByRole('dialog', { name: 'Gallantmon' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('switch')).toHaveCount(0);
    const box = dialog.getByTestId('dialog-details-box');
    await expect(box).toHaveAttribute('data-layout', 'side');
    const img = box.getByRole('img', { name: 'Gallantmon' });
    const text = box.locator('> div');
    await expect(img).toBeVisible();
    await expect(text.getByText('MAIN EFFECT')).toBeVisible();

    const [i, t, b, d, close] = [
      (await img.boundingBox())!,
      (await text.boundingBox())!,
      (await box.boundingBox())!,
      (await dialog.boundingBox())!,
      (await dialog.getByRole('button', { name: 'Close' }).boundingBox())!,
    ];
    // image left at 7:10 and as high as the box, the details right of it, filling the rest
    expect(Math.abs(i.x - b.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(i.height - b.height)).toBeLessThanOrEqual(1);
    expect(i.width / i.height).toBeCloseTo(0.7, 2);
    expect(t.x).toBeGreaterThanOrEqual(i.x + i.width + 8);
    expect(Math.abs(t.x + t.width - (b.x + b.width))).toBeLessThanOrEqual(1);
    expect(t.width).toBeGreaterThan(i.width);
    expect(Math.abs(t.height - b.height)).toBeLessThanOrEqual(1);
    // wider than the portrait dialog (28rem) and inside the viewport; close button top right
    expect(d.width).toBeGreaterThan(448);
    expect(d.x).toBeGreaterThanOrEqual(0);
    expect(d.x + d.width).toBeLessThanOrEqual(667);
    expect(d.y).toBeGreaterThanOrEqual(0);
    expect(d.y + d.height).toBeLessThanOrEqual(375);
    expect(close.y + close.height).toBeLessThanOrEqual(b.y);
    // the details scroll inside their column, the dialog itself does not
    expect(await text.evaluate((el) => el.scrollHeight >= el.clientHeight)).toBe(true);
    await expect(text).toHaveCSS('overflow-y', 'auto');
    await page.screenshot({ path: `${SHOTS}/dialog-side-667x375.png` });

    // turned upright: the toggle is back, one view at a time
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(detailsSwitch(dialog)).toBeVisible();
    await expect(box).not.toHaveAttribute('data-layout', 'side');
    await expect(dialog.getByRole('img', { name: 'Gallantmon' })).toBeVisible();
    await expect(dialog.getByText('MAIN EFFECT')).toHaveCount(0);
  });
});

// Title-bar format icons and the stats marquee (divergence #118).
test.describe('deck window title bar: format icons and marquee', () => {
  const GALLANTMON_STARTER = STARTERS.find((d) => d.id === 'starter-gallantmon')!;
  const FORMATS = ['standard', 'highlander', 'pauper', 'unlimited'];

  /** The four icons in the title bar's stats (not the marquee copy). */
  const formatIcons = (page: Page) =>
    page.getByTestId('deck-window').getByTestId('deck-formats').getByRole('img');

  async function expectIconsRightOfDigimon(page: Page) {
    const window = page.getByTestId('deck-window');
    const digimon = (await window.getByTestId('stat-digimon').boundingBox())!;
    const formats = (await window.getByTestId('deck-formats').boundingBox())!;
    expect(formats.x).toBeGreaterThanOrEqual(digimon.x + digimon.width);
    expect(formats.x - (digimon.x + digimon.width)).toBeLessThanOrEqual(16);
    expect(
      Math.abs(formats.y + formats.height / 2 - (digimon.y + digimon.height / 2)),
    ).toBeLessThanOrEqual(3);
    // All four the same small size.
    const sizes = await formatIcons(page).evaluateAll((els) =>
      els.map((el) => `${el.getBoundingClientRect().width}x${el.getBoundingClientRect().height}`),
    );
    expect(sizes).toEqual(['14x14', '14x14', '14x14', '14x14']);
  }

  const track = (page: Page) => page.getByTestId('deck-stats').locator('> div');
  const copy = (page: Page) => page.getByTestId('deck-stats').locator('[data-marquee-copy]');

  test('view 1440: icons right of the Digimon count, computed formats, no fade, no loop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    const allowed = GALLANTMON_STARTER.allowedFormats as string[];
    const icons = formatIcons(page);
    await expect(icons).toHaveCount(4);
    expect(
      await icons.evaluateAll((els) => els.map((el) => el.getAttribute('data-format'))),
    ).toEqual(FORMATS);
    for (const [i, format] of FORMATS.entries()) {
      await expect(icons.nth(i)).toHaveAttribute('data-allowed', String(allowed.includes(format)));
    }
    // No rarity in the mocked cards: Pauper fails; Highlander fails on the duplicates.
    await expect(icons.nth(0)).toHaveAccessibleName('Standard: allowed');
    await expect(icons.nth(0)).toHaveCSS('color', 'rgb(127, 255, 212)');
    await expect(icons.nth(1)).toHaveAccessibleName('Highlander: not allowed (duplicate cards)');
    await expect(icons.nth(1)).toHaveAttribute(
      'title',
      'Highlander: not allowed (duplicate cards)',
    );
    await expect(icons.nth(1)).toHaveCSS('color', 'rgb(255, 127, 80)');
    await expect(icons.nth(2)).toHaveAccessibleName('Pauper: not allowed (rare cards)');
    await expect(icons.nth(3)).toHaveAccessibleName('Unlimited: allowed');
    await expectIconsRightOfDigimon(page);

    const stats = page.getByTestId('deck-stats');
    await expect(stats).toHaveAttribute('data-overflow', 'false');
    await expect(stats).toHaveCSS('mask-image', 'none');
    await expect(track(page)).toHaveCSS('animation-name', 'none');
    await expect(copy(page)).toBeHidden();
    // The content ends left of the sort buttons.
    const row = (await page.getByTestId('deck-stats-row').boundingBox())!;
    const group = (await page.getByRole('group', { name: 'Sort stacks' }).boundingBox())!;
    expect(row.x + row.width).toBeLessThan(group.x);
    await page.screenshot({ path: `${SHOTS}/deck-window-formats-1440.png` });
  });

  test("another user's published deck (ADR-082): view-only with import, back goes to Browse", async ({
    page,
  }) => {
    await loggedIn(page);
    await page.route('**/api/decks/pub1', (route) =>
      route.fulfill(
        json({
          ...OWN_DECK,
          id: 'pub1',
          ownerId: 'u2',
          name: 'Bobs Deck',
          isPublic: true,
          ownerName: 'Bob',
          votes: 3,
          votedByMe: false,
        }),
      ),
    );
    await page.route(/\/api\/decks\/browse(\?.*)?$/, (route) =>
      route.fulfill(json({ items: [], total: 0 })),
    );
    await page.route('**/api/decks/traits', (route) => route.fulfill(json([])));
    await page.goto('/decks/pub1');
    await expect(page.getByRole('heading', { level: 1, name: 'Bobs Deck' })).toBeVisible();
    // no editor (no name input, no save)
    await expect(page.getByRole('button', { name: /save/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/decks\?view=browse$/);
  });

  test('view: a saved deck shows its stored formats', async ({ page }) => {
    await loggedIn(page);
    // Someone else's deck (view-only) whose stored list differs from what the lists would give.
    await page.route('**/api/decks/d2', (route) =>
      route.fulfill(json({ ...OWN_DECK, id: 'd2', ownerId: 'u2', allowedFormats: ['unlimited'] })),
    );
    await page.goto('/decks/d2');
    const icons = formatIcons(page);
    await expect(icons).toHaveCount(4);
    await expect(icons.nth(3)).toHaveAccessibleName('Unlimited: allowed');
    await expect(icons.nth(0)).toHaveAccessibleName(
      'Standard: not allowed (main deck not 50 cards)',
    );
  });

  test('editor: formats follow the unsaved lists', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    const full = {
      ...OWN_DECK,
      main: GALLANTMON_STARTER.main,
      egg: GALLANTMON_STARTER.egg,
      allowedFormats: GALLANTMON_STARTER.allowedFormats,
    };
    await page.route('**/api/decks/d1', (route) => route.fulfill(json(full)));
    await page.goto('/decks/d1');
    await expect(page.getByTestId('save-deck')).toBeVisible();
    const icons = formatIcons(page);
    await expect(icons.nth(0)).toHaveAccessibleName('Standard: allowed');
    await expect(icons.nth(3)).toHaveAccessibleName('Unlimited: allowed');
    await expectIconsRightOfDigimon(page);

    // One card less: computed client-side, no save needed.
    await page.getByRole('button', { name: 'Remove Gallantmon' }).first().click();
    await expect(page.getByTestId('stat-main')).toHaveText('49 / 50');
    for (const [i] of FORMATS.entries()) {
      await expect(icons.nth(i)).toHaveAttribute('data-allowed', 'false');
    }
    await expect(icons.nth(0)).toHaveAccessibleName(
      'Standard: not allowed (main deck not 50 cards)',
    );
  });

  for (const width of [800, 390]) {
    test(`view ${width}: clipped with a fade towards the buttons, looping; buttons clickable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await loggedIn(page);
      await page.goto('/decks/starter-gallantmon');
      await expect(page.getByTestId('deck-stack')).toHaveCount(16);
      const stats = page.getByTestId('deck-stats');
      await expect(stats).toHaveAttribute('data-overflow', 'true');
      await expect(stats).toHaveCSS('overflow-x', 'hidden');
      await expect(stats).toHaveCSS('mask-image', /linear-gradient/);
      await expect(track(page)).toHaveCSS('animation-name', 'marquee');
      await expect(track(page)).toHaveCSS('animation-iteration-count', 'infinite');
      // Content duplicated for the seamless loop; the copy is hidden from assistive tech.
      await expect(copy(page)).toBeVisible();
      await expect(copy(page)).toHaveAttribute('aria-hidden', 'true');
      await expect(copy(page).locator('[data-format]')).toHaveCount(4);
      await expect(
        copy(page).getByRole('img', { name: 'Level distribution', includeHidden: true }),
      ).toHaveCount(width >= 768 ? 1 : 0);
      await expect(page.getByTestId('deck-formats')).toHaveCount(1);
      const [first, second] = await track(page)
        .locator('> div')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
      expect(second).toBeCloseTo(first!, 0);
      // The strip ends where the buttons start; nothing of it reaches under them.
      const strip = (await stats.boundingBox())!;
      const group = page.getByRole('group', { name: 'Sort stacks' });
      const groupBox = (await group.boundingBox())!;
      expect(strip.x + strip.width).toBeLessThanOrEqual(groupBox.x);
      expect(groupBox.x + groupBox.width).toBeLessThanOrEqual(width);
      // Hover pauses the loop (pure CSS).
      await stats.hover();
      await expect(track(page)).toHaveCSS('animation-play-state', 'paused');
      await page.mouse.move(0, 0);
      await expect(track(page)).toHaveCSS('animation-play-state', 'running');
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${SHOTS}/deck-window-marquee-${width}.png` });

      const dp = group.getByRole('button', { name: /^Sort by DP/ });
      await dp.click();
      await expect(dp).toHaveAttribute('aria-pressed', 'true');
    });
  }

  test('390, reduced motion: fade and clip only, no loop, no copy', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 800 });
    await loggedIn(page);
    await page.goto('/decks/starter-gallantmon');
    await expect(page.getByTestId('deck-stack')).toHaveCount(16);
    const stats = page.getByTestId('deck-stats');
    await expect(stats).toHaveAttribute('data-overflow', 'true');
    await expect(stats).toHaveCSS('mask-image', /linear-gradient/);
    await expect(track(page)).toHaveCSS('animation-name', 'none');
    await expect(copy(page)).toBeHidden();
    await page
      .getByRole('group', { name: 'Sort stacks' })
      .getByRole('button', { name: /^Sort by Lv/ })
      .click();
  });
});
