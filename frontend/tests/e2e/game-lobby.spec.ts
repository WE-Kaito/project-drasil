import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  STARTER_DECKS,
  STARTER_MATCHUPS,
  deckStatistics,
  expandDeck,
  indexCards,
  allowedFormats,
} from '@drasil/shared';
import { installColyseusMock } from './colyseusMock';
import { CARDS } from './gameFixtures';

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
    allowedFormats: allowedFormats({ main, egg }, indexCards([])),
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
// The served formats are the server's (ADR-080); the client trusts them.
const PAUPER = {
  ...ownDeck('d-pauper', 'Pauper Deck', Array<string>(50).fill('ST7-03')),
  allowedFormats: ['unlimited', 'pauper'],
};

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
    allowedFormats: allowedFormats({ main, egg }, indexCards([])),
  };
});
const STARTER_NAME = STARTERS[0]!.name;

/** Computed style property of a locator's element (the spec tsconfig has no DOM lib). */
const cssOf = (loc: Locator, prop: string) =>
  loc.evaluate(
    (el, p) =>
      (
        globalThis as unknown as { getComputedStyle(e: unknown): Record<string, string> }
      ).getComputedStyle(el)[p]!,
    prop,
  );
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function loggedIn(page: Page, decks: unknown[] = [READY, RESTRICTED, INCOMPLETE]) {
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/decks', (route) => route.fulfill(json(decks)));
  await page.route('**/api/decks/starters', (route) => route.fulfill(json(STARTERS)));
  await page.route('**/api/cards', (route) => route.fulfill(json(CARDS)));
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  // No backend: the queue's acknowledgement comes from the adapter's DEV mock.
  await installColyseusMock(page);
}

const deckSelect = (page: Page) => page.getByRole('combobox', { name: 'Deck' });
const playButton = (page: Page) => page.getByRole('button', { name: 'Find Game' });
const stopButton = (page: Page) => page.getByRole('button', { name: 'Cancel search' });

/**
 * The Quick Play card's one column (human 2026-11-09), spread with `justify-between`: headline +
 * Mode select at the top, the deck block (or the Starter Matchups card) in the middle, the Find
 * Game pill at the bottom (no status area); all inside the card (16 px padding + 1 px border).
 */
async function expectQuickPlayOrder(page: Page, block: 'deck-column' | 'starter-column') {
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const card = await box('quick-play-column');
  const head = await box('quick-play-head');
  const help = await box('quick-play-mode-help');
  const mid = await box(block);
  const action = await box('quick-play-action');
  await expect(page.getByTestId('quick-play-status')).toHaveCount(0);
  expect(Math.abs(head.y - (card.y + 17))).toBeLessThanOrEqual(1);
  expect(mid.y).toBeGreaterThanOrEqual(help.y + help.height);
  expect(action.y).toBeGreaterThanOrEqual(mid.y + mid.height);
  expect(Math.abs(card.y + card.height - 17 - (action.y + action.height))).toBeLessThanOrEqual(1);
  expect(mid.x).toBeGreaterThanOrEqual(card.x);
  expect(mid.x + mid.width).toBeLessThanOrEqual(card.x + card.width);
  return { card, mid };
}

/**
 * The visible child groups of a card body spread with `justify-between`: the space above the
 * first (vs the card's top), the gaps between them and below the last (vs the card's bottom).
 */
async function groupSpacing(page: Page, body: string) {
  return page.evaluate<{ top: number; gaps: number[]; bottom: number }>(`(() => {
    const body = document.querySelector('[data-testid=${body}]');
    const card = body.parentElement.getBoundingClientRect();
    const rects = [...body.children]
      .filter((e) => !e.hidden)
      .map((e) => e.getBoundingClientRect());
    return {
      top: rects[0].top - card.top,
      gaps: rects.slice(1).map((r, i) => r.top - rects[i].bottom),
      bottom: card.bottom - rects[rects.length - 1].bottom,
    };
  })()`);
}
// Quick Play's Mode select (human 2026-11-09: the Create room card's dropdown); the custom-room
// card below has its own "Room format" select.
const modeSelect = (page: Page) => page.getByRole('combobox', { name: 'Mode' });

type ModeName = 'Standard' | 'Unlimited' | 'Highlander' | 'Pauper' | 'Starter Matchups';

async function pickMode(page: Page, name: ModeName) {
  await modeSelect(page).click();
  await page.getByRole('listbox').getByRole('option').filter({ hasText: name }).click();
}

/** Stores the remembered Quick Play choice (`drasil.quickPlay.<userId>`) and reloads. */
async function remember(page: Page, prefs: unknown) {
  await page.evaluate(
    (value) =>
      (
        globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }
      ).localStorage.setItem('drasil.quickPlay.u1', value),
    JSON.stringify(prefs),
  );
  await page.reload();
}

async function pickDeck(page: Page, name: string) {
  await deckSelect(page).click();
  await page.getByRole('listbox').getByRole('option', { name, exact: true }).click();
}

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('page bar: Game title, Play | Spectate switch in the URL', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    const bar = page.getByRole('navigation', { name: 'Page' });
    await expect(bar.getByRole('heading', { level: 1, name: 'Game' })).toBeVisible();
    // one switch (as on /decks), no tabs
    await expect(bar.getByRole('switch')).toHaveCount(1);
    await expect(bar.getByRole('tab')).toHaveCount(0);
    const sw = bar.getByRole('switch', { name: 'Spectate' });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('main', { name: 'Play' })).toBeVisible();

    // any spot flips it: the selected ("Play") half too
    const box = (await sw.boundingBox())!;
    await sw.click({ position: { x: box.width * 0.25, y: box.height / 2 } });
    await expect(page).toHaveURL(/\/game\?view=spectate$/);
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('main', { name: 'Spectate' })).toContainText('Running games');
    // pill first, then the label lights up
    const spectate = sw.locator('[data-active]').nth(1);
    const lit = 'rgb(248, 248, 255)'; // ghostwhite
    await expect.poll(() => cssOf(spectate, 'color')).toBe(lit);
    const pill = (await sw.getByTestId('switch-pill').boundingBox())!;
    expect(pill.x).toBeGreaterThan(box.x + box.width / 2 - 2);

    // keyboard: Enter / Space flip it, focus stays
    await sw.focus();
    await page.keyboard.press('Space');
    await expect(page).toHaveURL(/\/game$/);
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(sw).toBeFocused();
    await expect(playButton(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/game\?view=spectate$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/game$/);
    await expect(sw).toHaveAttribute('aria-checked', 'false');
  });

  test('page bar pill: back button and switch nestle 3px inside the rounded edge', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    const bar = page.getByRole('navigation', { name: 'Page' });
    await expect(bar).toHaveAttribute('data-scrolled', 'false');
    const back = bar.getByRole('button', { name: 'Back' });
    const pill = back.locator('xpath=ancestor::*[contains(@class,"rounded-full")][1]');
    await expect(pill).toHaveClass(/translate-y-3/);
    const p = (await pill.boundingBox())!;
    const b = (await back.boundingBox())!;
    const sw = (await bar.getByRole('switch', { name: 'Spectate' }).boundingBox())!;
    // 1px border + 3px padding (human 2026-11-08)
    expect(b.x - p.x).toBeGreaterThanOrEqual(3);
    expect(b.x - p.x).toBeLessThanOrEqual(5);
    expect(p.x + p.width - (sw.x + sw.width)).toBeGreaterThanOrEqual(3);
    expect(p.x + p.width - (sw.x + sw.width)).toBeLessThanOrEqual(5);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${SHOTS}/game-lobby-1440-page-bar-pill.png`,
      clip: { x: p.x - 12, y: p.y - 12, width: p.width + 24, height: p.height + 24 },
    });
  });

  test('page bar switch: reduced motion switches at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await page.goto('/game');
    const sw = page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('switch', { name: 'Spectate' });
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(await cssOf(sw.locator('[data-active]').nth(1), 'transitionDelay')).toBe('0s');
    expect(await cssOf(sw.getByTestId('switch-pill'), 'transitionProperty')).toBe('none');
  });

  test('Quick Play card: one column (Mode, deck block, Play); Create room card beside it', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    // human 2026-11-09: headline + Mode, deck block, Find Game pill, spread over the card
    const { card: playCol } = await expectQuickPlayOrder(page, 'deck-column');
    // stretched over the whole row (no empty space at the bottom): the headline near the top, the
    // Find Game pill at the bottom padding (no status area, human 2026-11-09)
    const pillBox = (await playButton(page).boundingBox())!;
    const headBox = (await page.getByRole('heading', { name: 'Quick Play' }).boundingBox())!;
    expect(Math.abs(headBox.y - (playCol.y + 17))).toBeLessThanOrEqual(1);
    expect(
      Math.abs(playCol.y + playCol.height - 17 - (pillBox.y + pillBox.height)),
    ).toBeLessThanOrEqual(1);
    // the deck tile keeps its own size
    expect((await page.getByTestId('lobby-deck').boundingBox())!.width).toBe(286);
    // the Create room card to the right: equal width and height, same row
    const createTile = (await page
      .getByRole('region', { name: 'Create room' })
      .locator('..')
      .boundingBox())!;
    expect(Math.abs(createTile.y - playCol.y)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(createTile.height - playCol.height)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(createTile.width - playCol.width)).toBeLessThanOrEqual(0.5);
    expect(createTile.x).toBeGreaterThan(playCol.x + playCol.width - 1);

    await expect(deckSelect(page)).toHaveText('Ready Deck');
    const panel = page.getByRole('article', { name: 'Ready Deck' });
    await expect(panel).toBeVisible();
    // no card around the deck block, no "Deck" heading; the select keeps its name
    await expect(page.getByRole('heading', { name: 'Deck', exact: true })).toHaveCount(0);
    await expect(
      page
        .getByTestId('deck-column')
        .locator('xpath=ancestor-or-self::*[contains(@class,"backdrop-blur")]'),
    ).toHaveCount(0);
    // the deck select and Quick Play's Mode select (the Create room card beside has its own)
    await expect(page.getByTestId('quick-play-column').getByRole('combobox')).toHaveCount(2);
    // the select is the top section of the tile's frame: one framed object
    const select = deckSelect(page);
    await expect(select).toHaveAttribute('data-variant', 'sheen');
    await expect(select.getByTestId('select-sheen')).toHaveCount(1);
    expect(await cssOf(select, 'backgroundImage')).toContain('linear-gradient');
    const frame = page.getByTestId('lobby-deck');
    const frameBox = (await frame.boundingBox())!;
    const selectBox = (await select.boundingBox())!;
    const panelBox = (await panel.boundingBox())!;
    const gridBox = (await panel.getByTestId('deck-panel-grid').boundingBox())!;
    // same left / right edges and top as the frame; the deck part below shares them too
    expect(Math.abs(selectBox.x - frameBox.x)).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(selectBox.x + selectBox.width - (frameBox.x + frameBox.width)),
    ).toBeLessThanOrEqual(0.5);
    expect(Math.abs(selectBox.y - frameBox.y)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(panelBox.x - frameBox.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(panelBox.width - frameBox.width)).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(panelBox.y + panelBox.height - (frameBox.y + frameBox.height)),
    ).toBeLessThanOrEqual(0.5);
    // the bar's bottom touches the deck's top (the black grid): no gap, no overlap
    expect(Math.abs(selectBox.y + selectBox.height - gridBox.y)).toBeLessThanOrEqual(0.5);
    expect(selectBox.height).toBeGreaterThanOrEqual(36);
    // one frame: rounded top only on the bar, no own border, the tile has no frame of its own
    expect(await cssOf(select, 'borderTopWidth')).toBe('0px');
    expect(await cssOf(select, 'borderTopLeftRadius')).toBe('12px');
    expect(await cssOf(select, 'borderBottomLeftRadius')).toBe('0px');
    expect(await cssOf(frame, 'borderTopLeftRadius')).toBe('12px');
    expect(await cssOf(panel, 'backgroundImage')).toBe('none');
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${SHOTS}/game-lobby-1440-deck-joint.png`,
      clip: { x: frameBox.x - 8, y: frameBox.y - 8, width: frameBox.width + 16, height: 80 },
    });
    // hover / focus glow
    const rest = await cssOf(select, 'boxShadow');
    await select.hover();
    await expect.poll(() => cssOf(select, 'boxShadow')).not.toBe(rest);
    // the only corner action views the deck
    await expect(panel.getByRole('button', { name: 'View deck' })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^(Open|Use) / })).toHaveCount(0);

    // Quick Play (human 2026-11-08): the board fields' underlay (tint-only tile, no blur), one
    // centred column: glowing headline, Mode select, play pill
    const quick = page.getByTestId('quick-play-column');
    expect(await cssOf(quick, 'backgroundImage')).toContain('linear-gradient');
    const quickBlur = await cssOf(quick, 'backdropFilter');
    expect(quickBlur === 'none' || quickBlur === '').toBe(true);
    const heading = quick.getByRole('heading', { name: 'Quick Play' });
    expect(await cssOf(heading, 'fontFamily')).toContain('Frutiger');
    expect(await cssOf(heading, 'color')).toBe('rgb(142, 203, 255)');
    expect(await cssOf(heading, 'textShadow')).toContain('rgba(30, 144, 255');
    await expect
      .poll(() => page.evaluate<boolean>(`document.fonts.check('700 18px Frutiger')`))
      .toBe(true);
    const title = (await heading.boundingBox())!;
    const quickBox = (await quick.boundingBox())!;
    const titleText = await heading.evaluate((el) => {
      const r = (
        globalThis as unknown as {
          document: {
            createRange(): {
              selectNodeContents(n: unknown): void;
              getBoundingClientRect(): { x: number; width: number };
            };
          };
        }
      ).document.createRange();
      r.selectNodeContents(el);
      const b = r.getBoundingClientRect();
      return { x: b.x, width: b.width };
    });
    const centreX = quickBox.x + quickBox.width / 2;
    expect(Math.abs(titleText.x + titleText.width / 2 - centreX)).toBeLessThanOrEqual(1);
    // the Mode select (human 2026-11-09): the Create room card's dropdown, the mode's description
    // below; no info icon
    await expect(page.getByRole('button', { name: 'About Starter Matchups' })).toHaveCount(0);
    await expect(quick.getByRole('radiogroup')).toHaveCount(0);
    const mode = modeSelect(page);
    await expect(mode).toHaveText('Standard');
    await expect(page.getByTestId('quick-play-mode-help')).toHaveText('Ban list enabled');
    const modeBox = (await mode.boundingBox())!;
    const helpBox = (await page.getByTestId('quick-play-mode-help').boundingBox())!;
    const button = (await playButton(page).boundingBox())!;
    expect(modeBox.y).toBeGreaterThan(title.y + title.height);
    expect(helpBox.y).toBeGreaterThanOrEqual(modeBox.y + modeBox.height);
    expect(button.y).toBeGreaterThan(helpBox.y + helpBox.height);
    expect(Math.abs(modeBox.x + modeBox.width / 2 - centreX)).toBeLessThanOrEqual(1);
    expect(Math.abs(button.x + button.width / 2 - centreX)).toBeLessThanOrEqual(1);
    // the play pill: fully rounded, in the home rows' clear glass
    expect(parseFloat(await cssOf(playButton(page), 'borderTopLeftRadius'))).toBeGreaterThanOrEqual(
      button.height / 2,
    );
    expect(await cssOf(playButton(page), 'backgroundImage')).toContain('linear-gradient');
    expect(button.height).toBe(44);
    // the options: the five formats with their descriptions (human 2026-11-09)
    await mode.click();
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText([
      'StandardBan list enabled',
      'UnlimitedNo ban list',
      'HighlanderEach card number only once',
      'PauperOnly C / U rarity',
      'Starter MatchupsRandom starter deck pair',
    ]);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-mode-open.png` });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(playButton(page)).toHaveText('Find Game');
    await expect(playButton(page)).toBeEnabled();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-idle.png` });

    // human 2026-11-09: both cards' groups spread over the stretched row height
    // (`justify-between`): the first group at the top padding, the last at the bottom padding
    // (16 px + 1 px border), equal gaps of at least the 12 px minimum.
    const expectSpread = (sp: { top: number; gaps: number[]; bottom: number }) => {
      expect(Math.abs(sp.top - 17)).toBeLessThanOrEqual(1);
      expect(Math.abs(sp.bottom - 17)).toBeLessThanOrEqual(1);
      for (const g of sp.gaps) {
        expect(g).toBeGreaterThanOrEqual(11.5);
        expect(Math.abs(g - sp.gaps[0])).toBeLessThanOrEqual(1);
      }
    };
    expectSpread(await groupSpacing(page, 'quick-play-body'));
    expectSpread(await groupSpacing(page, 'create-room'));
    // a taller Custom room card (its error line under Create) stretches the Quick Play card: its
    // gaps grow (deck block → play pill > 16 px), the groups still touch both paddings
    await page.route('**/api/lobbies', (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback(),
    );
    await page
      .getByRole('region', { name: 'Create room' })
      .getByRole('button', { name: 'Create room' })
      .click();
    await expect(page.getByText('The room could not be created. Try again.')).toBeVisible();
    const quickSpread = await groupSpacing(page, 'quick-play-body');
    expectSpread(quickSpread);
    expect(quickSpread.gaps).toHaveLength(2);
    expect(quickSpread.gaps[1]).toBeGreaterThan(16);
    const createSpread = await groupSpacing(page, 'create-room');
    expectSpread(createSpread);
    const rowCards = [
      (await quick.boundingBox())!,
      (await page.getByRole('region', { name: 'Create room' }).locator('..').boundingBox())!,
    ];
    expect(Math.abs(rowCards[0].height - rowCards[1].height)).toBeLessThanOrEqual(0.5);
  });

  for (const [w, h] of [
    [1920, 1080],
    [2560, 1440],
  ] as const)
    test(`${w}×${h}: same layout, deck block between Mode and Play`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await page.goto('/game');
      await expect(deckSelect(page)).toHaveText('Ready Deck');
      await expectQuickPlayOrder(page, 'deck-column');
      const frame = (await page.getByTestId('lobby-deck').boundingBox())!;
      const select = (await deckSelect(page).boundingBox())!;
      const grid = (await page.getByTestId('deck-panel-grid').boundingBox())!;
      expect(Math.abs(select.x - frame.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(select.width - frame.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(select.y + select.height - grid.y)).toBeLessThanOrEqual(0.5);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/game-lobby-${w}-idle.png` });
      await page.screenshot({
        path: `${SHOTS}/game-lobby-${w}-deck-joint.png`,
        clip: { x: frame.x - 8, y: frame.y - 8, width: frame.width + 16, height: 80 },
      });
    });

  test('Standard: decks not allowed are marked and disabled; a remembered one blocks', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await deckSelect(page).click();
    for (const name of ['Incomplete Deck (not Standard)', 'Restricted Deck (not Standard)'])
      await expect(
        page.getByRole('listbox').getByRole('option', { name, exact: true }),
      ).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    // A remembered deck that is not allowed stays selected; the pill says why.
    await remember(page, { format: 'standard', deckKey: 'mine:d-restricted' });
    await expect(deckSelect(page)).toHaveText('Restricted Deck (not Standard)');
    await expect(page.getByRole('article', { name: 'Restricted Deck' })).toBeVisible();
    await expect(playButton(page)).toBeDisabled();
    await expect(playButton(page)).toHaveAttribute('title', 'Pick a complete, ban-list-legal deck');
    await expect(page.getByText('Pick a complete, ban-list-legal deck')).toBeAttached();

    // a starter deck is complete and legal: Standard may use it
    await pickDeck(page, STARTER_NAME);
    await expect(playButton(page)).toBeEnabled();
  });

  test('Mode select: the five formats with their one-line rule, Starter Matchups last', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await modeSelect(page).click();
    const options = page.getByRole('listbox').getByRole('option');
    await expect(options).toHaveText([
      'StandardBan list enabled',
      'UnlimitedNo ban list',
      'HighlanderEach card number only once',
      'PauperOnly C / U rarity',
      'Starter MatchupsRandom starter deck pair',
    ]);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-mode-select-open.png` });
    await options.filter({ hasText: 'Highlander' }).click();
    await expect(modeSelect(page)).toHaveText('Highlander');
    await expect(page.getByTestId('quick-play-mode-help')).toHaveText('Each card number only once');
  });

  test('deck formats: the deck select and the blocker follow the mode', async ({ page }) => {
    await loggedIn(page, [READY, RESTRICTED, INCOMPLETE, PAUPER]);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    await pickDeck(page, STARTER_NAME);

    // Pauper: the remembered deck stays, marked; the pill names the format.
    await pickMode(page, 'Pauper');
    await expect(deckSelect(page)).toHaveText(`${STARTER_NAME} (not Pauper)`);
    await expect(playButton(page)).toBeDisabled();
    await expect(playButton(page)).toHaveAttribute('title', 'This deck is not Pauper-legal');
    await expect(page.getByText('This deck is not Pauper-legal')).toBeAttached();
    await deckSelect(page).click();
    await expect(
      page.getByRole('listbox').getByRole('option', { name: 'Restricted Deck (not Pauper)' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await page
      .getByRole('listbox')
      .getByRole('option', { name: 'Pauper Deck', exact: true })
      .click();
    await expect(playButton(page)).toBeEnabled();

    // Highlander: no deck of this user is allowed.
    await pickMode(page, 'Highlander');
    await expect(deckSelect(page)).toHaveText('Pauper Deck (not Highlander)');
    await expect(playButton(page)).toHaveAttribute('title', 'This deck is not Highlander-legal');

    // Unlimited: the banned card does not matter; the search carries the format.
    await pickMode(page, 'Unlimited');
    await pickDeck(page, 'Restricted Deck');
    await expect(playButton(page)).toBeEnabled();
    await expect(playButton(page)).not.toHaveAttribute('title');
    await playButton(page).click();
    await expect(stopButton(page)).toBeVisible();
    const options = await page.evaluate(
      () =>
        (globalThis as unknown as { __drasilQueue: { options: unknown } }).__drasilQueue.options,
    );
    expect(options).toEqual({ format: 'unlimited', deckKey: 'mine:d-restricted' });
    // Mode and deck are locked while searching.
    await expect(modeSelect(page)).toBeDisabled();
  });

  test('Standard: only an incomplete own deck and no starters → no search', async ({ page }) => {
    await loggedIn(page, [INCOMPLETE]);
    await page.route('**/api/decks/starters', (route) => route.fulfill(json([])));
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Pick a deck');
    await expect(playButton(page)).toBeDisabled();
    await expect(page.getByText('Pick a complete, ban-list-legal deck')).toBeVisible();
  });

  test('Starter Matchups: no deck needed, whatever is selected (ADR-066)', async ({ page }) => {
    await loggedIn(page, [INCOMPLETE]);
    await page.route('**/api/decks/starters', (route) => route.fulfill(json([])));
    await page.goto('/game');
    await expect(playButton(page)).toBeDisabled();
    await pickMode(page, 'Starter Matchups');
    await expect(playButton(page)).toBeEnabled();
    // no hint line any more (human 2026-11-08)
    await expect(page.getByText('Decks are picked in the game')).toHaveCount(0);
  });

  test("Starter Matchups: an info card in the deck block's place, exactly its size", async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    await expect(page.getByTestId('starter-column')).toBeHidden();
    const before = (await page.getByTestId('quick-play-column').boundingBox())!;
    const deckBox = (await page.getByTestId('lobby-deck').boundingBox())!;
    const deckBg = await cssOf(page.getByTestId('lobby-deck'), 'backgroundImage');
    await pickMode(page, 'Starter Matchups');
    await expect(modeSelect(page)).toHaveText('Starter Matchups');
    await expect(page.getByTestId('deck-column')).toBeHidden();
    await expect(deckSelect(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'View deck' })).toHaveCount(0);
    const card = page.getByTestId('starter-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText(
      'Beginner friendly, randomly selected pair of balanced starter decks from the same era.',
    );
    const info = card.getByRole('button', { name: 'Possible Games' });
    await expect(info.locator('svg[data-icon="circle-info"]')).toHaveCount(1);
    const cardBox = (await card.boundingBox())!;
    for (const k of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(cardBox[k] - deckBox[k])).toBeLessThanOrEqual(0.5);
    // the deck frame's background and corners
    expect(await cssOf(card, 'backgroundImage')).toBe(deckBg);
    expect(await cssOf(card, 'borderTopLeftRadius')).toBe('12px');
    await expectQuickPlayOrder(page, 'starter-column');
    const after = (await page.getByTestId('quick-play-column').boundingBox())!;
    for (const k of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(after[k] - before[k])).toBeLessThanOrEqual(0.5);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-starter.png` });
    // back to Standard: the deck block returns
    await pickMode(page, 'Standard');
    await expect(page.getByTestId('deck-column')).toBeVisible();
    await expect(card).toBeHidden();
    await expect(deckSelect(page)).toHaveText('Ready Deck');
  });

  test('Possible Games explains Starter Matchups and lists the matchups newest first', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await pickMode(page, 'Starter Matchups');
    await page.getByRole('button', { name: 'Possible Games' }).click();
    const dialog = page.getByRole('dialog', { name: 'Starter Matchups' });
    await expect(dialog).toBeVisible();
    await expect(modeSelect(page)).toHaveText('Starter Matchups');
    // one sentence: how a game starts, and the decks are the official starters plus extras
    await expect(dialog.getByTestId('starter-matchups-intro')).toHaveText(
      'Both players get the same random matchup and each picks one of its two decks (one reroll per game), then rock-paper-scissors decides who goes first; for now, the decks are the full official starter decks with a few extras.',
    );
    const items = dialog.getByRole('list', { name: 'Matchups' }).getByRole('listitem');
    await expect(items).toHaveCount(STARTER_MATCHUPS.length);
    await expect(items.first()).toHaveText('Rubeusdramon (ST-25) vs Yukinamon (ST-26)');
    await expect(items.nth(1)).toHaveText('Eater vs Hudie');
    await expect(items.nth(2)).toHaveText('Seven Code vs Gaiamon');
    await expect(items.nth(3)).toHaveText(
      'Digimon Beatbreak (ST-23) vs Digimon Data Squad (ST-24)',
    );
    await expect(items.last()).toHaveText('Gallantmon (ST-7) vs UlforceVeedramon (ST-8)');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-starter-info.png` });
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(dialog).toBeHidden();
    await expect(modeSelect(page)).toHaveText('Starter Matchups');
  });

  test('Possible Games stays usable while a Starter search runs', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await pickMode(page, 'Starter Matchups');
    await playButton(page).click();
    await expect(stopButton(page)).toBeVisible();
    await expect(modeSelect(page)).toBeDisabled();
    await page.getByRole('button', { name: 'Possible Games' }).click();
    await expect(page.getByRole('dialog', { name: 'Starter Matchups' })).toBeVisible();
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
    await expect(stopButton(page)).toHaveText('Cancel');
    // the spinner fits the pill's right round end: diameter = height − 2 × 4 px, centred in the
    // right semicircle (layout boxes: the bounding box of the spinning ring is rotated)
    const geo = await page.getByTestId('search-spinner').evaluate((el) => {
      const e = el as unknown as {
        offsetLeft: number;
        offsetTop: number;
        offsetWidth: number;
        offsetHeight: number;
        parentElement: {
          offsetWidth: number;
          offsetHeight: number;
          clientLeft: number;
          clientTop: number;
        };
      };
      const p = e.parentElement;
      return {
        h: p.offsetHeight,
        w: p.offsetWidth,
        d: e.offsetWidth,
        dh: e.offsetHeight,
        cx: p.clientLeft + e.offsetLeft + e.offsetWidth / 2,
        cy: p.clientTop + e.offsetTop + e.offsetHeight / 2,
      };
    });
    expect(geo.d).toBe(geo.h - 8);
    expect(geo.dh).toBe(geo.d);
    expect(geo.cy).toBe(geo.h / 2);
    expect(geo.cx).toBe(geo.w - geo.h / 2);
    await expect(stopButton(page)).toBeVisible();
    await expect(deckSelect(page)).toBeDisabled();
    await expect(modeSelect(page)).toBeDisabled();
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-searching.png` });

    await stopButton(page).click();
    await expect(playButton(page)).toBeVisible();
    await expect(playButton(page).locator('svg[data-icon="circle-play"]')).toHaveCount(1);
    await expect(page.getByTestId('search-spinner')).toHaveCount(0);
    await expect(page.getByText('Searching for players…')).toHaveCount(0);
    await expect(deckSelect(page)).toBeEnabled();
    await expect(modeSelect(page)).toBeEnabled();
  });

  test('View deck: the read-only deck window is the dialog, with its red close button', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await page.getByRole('button', { name: 'View deck' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ready Deck' });
    await expect(dialog).toBeVisible();
    const win = dialog.getByTestId('deck-window');
    await expect(win).toBeVisible();
    // 50 × ST7-02 and 4 eggs: two stacks, read-only (no + / −), sort buttons available
    await expect(win.getByTestId('deck-stack')).toHaveCount(2);
    await expect(win.getByTestId('stack-count')).toHaveText(['4', '50']);
    await expect(win.getByRole('button', { name: /^(Add|Remove) / })).toHaveCount(0);
    // The window is the dialog (human 2027-01-01): no panel around it, it is the one glass layer
    // and fills the dialog's box; the deck's name only names the dialog.
    expect(await cssOf(win, 'backdropFilter')).toContain('blur(');
    const outer = (await dialog.boundingBox())!;
    const inner = (await win.boundingBox())!;
    expect(Math.abs(outer.width - inner.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(outer.height - inner.height)).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole('heading')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(1);
    // the red close button: right of the sort buttons, a gap apart, in their build
    const close = win.getByTestId('window-close');
    const sortBox = (await win.getByRole('group', { name: 'Sort stacks' }).boundingBox())!;
    const closeBox = (await close.boundingBox())!;
    expect(Math.round(closeBox.x - (sortBox.x + sortBox.width))).toBe(12);
    expect(closeBox.height).toBe(sortBox.height);
    expect(Math.abs(closeBox.y - sortBox.y)).toBeLessThanOrEqual(0.5);
    expect(await cssOf(close, 'backgroundImage')).toContain('rgba(248, 113, 113');
    expect(await cssOf(close, 'borderRadius')).toBe('4px');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-view-deck.png` });

    // a tapped card opens its details on top; closing returns to the deck
    await win.getByTestId('deck-stack').nth(1).locator('img').first().click();
    // (at this width image and details stand side by side, without the Details switch; #151)
    const details = page
      .getByRole('dialog')
      .filter({ has: page.getByTestId('dialog-details-box') });
    await expect(details).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    // a different deck shows its own cards
    await pickDeck(page, STARTER_NAME);
    await page.getByRole('button', { name: 'View deck' }).click();
    await expect(page.getByRole('dialog', { name: STARTER_NAME })).toBeVisible();
  });

  test('the status line never moves the play button', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(playButton(page)).toBeEnabled();
    const idle = (await playButton(page).boundingBox())!;
    const column = (await page.getByTestId('quick-play-column').boundingBox())!;
    // idle: the pill sits below the deck block (human 2026-11-09)
    const deckBlock = (await page.getByTestId('deck-column').boundingBox())!;
    expect(idle.y).toBeGreaterThan(deckBlock.y + deckBlock.height);

    await playButton(page).click();
    await expect(stopButton(page)).toBeVisible();
    // no status text and no queue counter (human 2026-11-09): the pill alone shows the search
    await expect(page.getByText('Searching for players…')).toHaveCount(0);
    await expect(page.getByTestId('queue-count')).toHaveCount(0);
    const searching = (await stopButton(page).boundingBox())!;
    expect(searching).toEqual(idle);
    expect((await page.getByTestId('quick-play-column').boundingBox())!.height).toBe(column.height);

    await stopButton(page).click();
    await expect(playButton(page)).toBeEnabled();
    expect((await playButton(page).boundingBox())!).toEqual(idle);
  });

  test('last format and deck are remembered', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await pickDeck(page, STARTER_NAME);
    await pickMode(page, 'Starter Matchups');
    await page.reload();
    await expect(modeSelect(page)).toHaveText('Starter Matchups');
    await expect(page.getByTestId('quick-play-mode-help')).toHaveText('Random starter deck pair');
    // the deck block is hidden in this mode; Standard shows the remembered deck again
    await pickMode(page, 'Standard');
    await expect(deckSelect(page)).toHaveText(STARTER_NAME);
  });

  test('every mode is remembered; old values stay valid, unknown ones fall back', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await pickMode(page, 'Pauper');
    await page.reload();
    await expect(modeSelect(page)).toHaveText('Pauper');
    await expect(page.getByTestId('quick-play-mode-help')).toHaveText('Only C / U rarity');
    await remember(page, { format: 'starter', deckKey: null });
    await expect(modeSelect(page)).toHaveText('Starter Matchups');
    await remember(page, { format: 'casual', deckKey: null });
    await expect(modeSelect(page)).toHaveText('Standard');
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

test.describe('compact 667x375', () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test('Standard, Starter Matchups (info card = deck block size), searching, dialog', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    const quick = (await page.getByTestId('quick-play-column').boundingBox())!;
    const button = (await playButton(page).boundingBox())!;
    expect(quick.x).toBeGreaterThanOrEqual(0);
    expect(button.x + button.width).toBeLessThanOrEqual(quick.x + quick.width);
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(667);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-667-standard.png`, fullPage: true });

    const deckBox = (await page.getByTestId('lobby-deck').boundingBox())!;
    await pickMode(page, 'Starter Matchups');
    await expect(page.getByTestId('deck-column')).toBeHidden();
    const cardBox = (await page.getByTestId('starter-card').boundingBox())!;
    for (const k of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(cardBox[k] - deckBox[k])).toBeLessThanOrEqual(0.5);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-667-starter.png`, fullPage: true });

    await playButton(page).click();
    await expect(page.getByTestId('search-spinner')).toBeVisible();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-667-searching.png`, fullPage: true });

    await page.getByRole('button', { name: 'Possible Games' }).click();
    const dialog = page.getByRole('dialog', { name: 'Starter Matchups' });
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-667-dialog.png` });
  });
});

test.describe('mobile 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('cards stack, deck block inside Quick Play, no horizontal scroll; status dot without visible label', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    // the Quick Play card's column order; the Create room card below it (human 2026-11-09)
    const { card: playCol } = await expectQuickPlayOrder(page, 'deck-column');
    const createTile = (await page
      .getByRole('region', { name: 'Create room' })
      .locator('..')
      .boundingBox())!;
    expect(createTile.y).toBeGreaterThanOrEqual(playCol.y + playCol.height);
    expect(Math.abs(createTile.x - playCol.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(createTile.width - playCol.width)).toBeLessThanOrEqual(0.5);
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(390);
    const status = page.getByRole('banner').getByRole('status');
    await expect(status).toHaveText('Offline');
    await expect(status.getByText('Offline')).toHaveClass(/max-sm:sr-only/);
    const frame = (await page.getByTestId('lobby-deck').boundingBox())!;
    const select = (await deckSelect(page).boundingBox())!;
    const grid = (await page.getByTestId('deck-panel-grid').boundingBox())!;
    expect(Math.abs(select.x - frame.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(select.width - frame.width)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(select.y + select.height - grid.y)).toBeLessThanOrEqual(0.5);
    // the play pill sits below the Mode select
    const btn = (await playButton(page).boundingBox())!;
    const modeBox = (await modeSelect(page).boundingBox())!;
    expect(btn.y).toBeGreaterThan(modeBox.y + modeBox.height);
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-idle.png`, fullPage: true });
    await page.screenshot({
      path: `${SHOTS}/game-lobby-390-deck-joint.png`,
      clip: { x: frame.x - 8, y: frame.y - 8, width: frame.width + 16, height: 80 },
    });

    const idle = (await playButton(page).boundingBox())!;
    await playButton(page).click();
    await expect(page.getByRole('button', { name: 'Cancel search' })).toBeVisible();
    expect((await stopButton(page).boundingBox())!).toEqual(idle);
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-searching.png`, fullPage: true });
  });

  test('View deck dialog fits the width', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await page.getByRole('button', { name: 'View deck' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ready Deck' });
    await expect(dialog.getByTestId('deck-stack')).toHaveCount(2);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(390);
    // narrow window: the sort buttons wrap under the stats instead of overlapping them
    const stats = (await dialog.getByTestId('deck-stats').boundingBox())!;
    const sort = (await dialog.getByRole('group', { name: 'Sort stacks' }).boundingBox())!;
    expect(sort.y).toBeGreaterThanOrEqual(stats.y + stats.height - 1);
    expect(sort.x + sort.width).toBeLessThanOrEqual(box.x + box.width);
    // the close button stays beside them, inside the window
    const close = (await dialog.getByTestId('window-close').boundingBox())!;
    expect(close.x).toBeGreaterThan(sort.x + sort.width);
    expect(close.x + close.width).toBeLessThanOrEqual(box.x + box.width);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-view-deck.png` });
    await dialog.getByTestId('window-close').click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('mobile 360x740', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('no horizontal scroll; deck tile, select bar and Quick Play card fit', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    const card = (await page.getByRole('article', { name: 'Ready Deck' }).boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(360);
    const select = (await deckSelect(page).boundingBox())!;
    expect(select.x).toBeGreaterThanOrEqual(0);
    expect(select.x + select.width).toBeLessThanOrEqual(360);
    // the Quick Play card fits, the Mode select inside it
    const quick = (await page.getByTestId('quick-play-column').boundingBox())!;
    const button = (await playButton(page).boundingBox())!;
    expect(quick.x + quick.width).toBeLessThanOrEqual(360);
    expect(button.x + button.width).toBeLessThanOrEqual(quick.x + quick.width);
    const mode = (await modeSelect(page).boundingBox())!;
    expect(mode.x).toBeGreaterThanOrEqual(quick.x);
    expect(mode.x + mode.width).toBeLessThanOrEqual(quick.x + quick.width);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-360-idle.png`, fullPage: true });
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(360);
  });
});
