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
const playButton = (page: Page) => page.getByRole('button', { name: 'Start search' });
const stopButton = (page: Page) => page.getByRole('button', { name: 'Cancel search' });
// Scoped to Quick Play: the custom-room section below has the same format pills (ADR-078).
const format = (page: Page, name: 'Standard' | 'Starter Matchups') =>
  page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio', { name });

/** The visible radio label (the native radio is visually hidden): click it like a user. */
const modeLabel = (page: Page, name: 'Standard' | 'Starter Matchups') =>
  page.getByRole('radiogroup', { name: 'Mode' }).getByText(name, { exact: true });

async function pickDeck(page: Page, name: string) {
  await deckSelect(page).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('page bar: Game title, Play | Watch switch in the URL', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    const bar = page.getByRole('navigation', { name: 'Page' });
    await expect(bar.getByRole('heading', { level: 1, name: 'Game' })).toBeVisible();
    // one switch (as on /decks), no tabs
    await expect(bar.getByRole('switch')).toHaveCount(1);
    await expect(bar.getByRole('tab')).toHaveCount(0);
    const sw = bar.getByRole('switch', { name: 'Watch' });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('main', { name: 'Play' })).toBeVisible();

    // any spot flips it: the selected ("Play") half too
    const box = (await sw.boundingBox())!;
    await sw.click({ position: { x: box.width * 0.25, y: box.height / 2 } });
    await expect(page).toHaveURL(/\/game\?view=watch$/);
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('main', { name: 'Watch' })).toContainText('Coming soon');
    // pill first, then the label lights up
    const watch = sw.locator('[data-active]').nth(1);
    const lit = 'rgb(248, 248, 255)'; // ghostwhite
    await expect.poll(() => cssOf(watch, 'color')).toBe(lit);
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
    await expect(page).toHaveURL(/\/game\?view=watch$/);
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
    const sw = (await bar.getByRole('switch', { name: 'Watch' }).boundingBox())!;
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
      .getByRole('switch', { name: 'Watch' });
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(await cssOf(sw.locator('[data-active]').nth(1), 'transitionDelay')).toBe('0s');
    expect(await cssOf(sw.getByTestId('switch-pill'), 'transitionProperty')).toBe('none');
  });

  test('two columns: Quick Play left, deck block (glass select on the tile) right, same height', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    const deckCol = (await page.getByTestId('deck-column').boundingBox())!;
    const playCol = (await page.getByTestId('quick-play-column').boundingBox())!;
    expect(Math.abs(deckCol.y - playCol.y)).toBeLessThanOrEqual(1);
    // human 2026-11-08: the Quick Play card comes first
    expect(deckCol.x).toBeGreaterThan(playCol.x + playCol.width - 1);
    // the Quick Play card is exactly as tall as the deck block
    expect(Math.abs(deckCol.height - playCol.height)).toBeLessThanOrEqual(1);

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
    // (the Create room card below has its own format select)
    await expect(page.getByTestId('play-view').getByRole('combobox')).toHaveCount(1);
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
    // centred column: glowing headline, mode pills, play pill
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
    // no visible "Mode" caption, only the screen-reader legend; no info icon in the radios
    await expect(quick.getByText('Mode', { exact: true })).toHaveClass(/sr-only/);
    await expect(page.getByRole('button', { name: 'About Starter Matchups' })).toHaveCount(0);
    const group = quick.getByRole('radiogroup', { name: 'Mode' });
    const pills = group.getByTestId('pill-radio');
    await expect(pills).toHaveText(['Standard', 'Starter Matchups']);
    const groupBox = (await group.boundingBox())!;
    const button = (await playButton(page).boundingBox())!;
    expect(groupBox.y).toBeGreaterThan(title.y + title.height);
    expect(button.y).toBeGreaterThan(groupBox.y + groupBox.height);
    expect(Math.abs(groupBox.x + groupBox.width / 2 - centreX)).toBeLessThanOrEqual(1);
    expect(Math.abs(button.x + button.width / 2 - centreX)).toBeLessThanOrEqual(1);
    // pills: fully rounded, in the home rows' clear glass; the selected one glows
    for (const loc of [pills.first(), pills.last(), playButton(page)]) {
      const box = (await loc.boundingBox())!;
      expect(parseFloat(await cssOf(loc, 'borderTopLeftRadius'))).toBeGreaterThanOrEqual(
        box.height / 2,
      );
      expect(await cssOf(loc, 'backgroundImage')).toContain('linear-gradient');
    }
    expect(button.height).toBe(44);
    await expect(format(page, 'Standard')).toBeChecked();
    expect(await cssOf(pills.first(), 'borderTopColor')).toBe('rgba(148, 224, 255, 0.8)');
    expect(await cssOf(pills.last(), 'borderTopColor')).toBe('rgba(255, 255, 255, 0.18)');
    expect(await cssOf(pills.first(), 'boxShadow')).not.toBe(
      await cssOf(pills.last(), 'boxShadow'),
    );
    await expect(playButton(page)).toHaveText('Play');
    await expect(playButton(page)).toBeEnabled();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-idle.png` });
  });

  for (const [w, h] of [
    [1920, 1080],
    [2560, 1440],
  ] as const)
    test(`${w}×${h}: same layout, equal heights`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await page.goto('/game');
      await expect(deckSelect(page)).toHaveText('Ready Deck');
      const deckCol = (await page.getByTestId('deck-column').boundingBox())!;
      const playCol = (await page.getByTestId('quick-play-column').boundingBox())!;
      expect(Math.abs(deckCol.height - playCol.height)).toBeLessThanOrEqual(1);
      expect(deckCol.x).toBeGreaterThan(playCol.x + playCol.width - 1);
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

  test('Starter Matchups: no deck needed, whatever is selected (ADR-066)', async ({ page }) => {
    await loggedIn(page, [INCOMPLETE]);
    await page.route('**/api/decks/starters', (route) => route.fulfill(json([])));
    await page.goto('/game');
    await expect(playButton(page)).toBeDisabled();
    // the native radio is visually hidden: click its label like a user
    await modeLabel(page, 'Starter Matchups').click();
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
    await modeLabel(page, 'Starter Matchups').click();
    await expect(format(page, 'Starter Matchups')).toBeChecked();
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
    const after = (await page.getByTestId('quick-play-column').boundingBox())!;
    for (const k of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(after[k] - before[k])).toBeLessThanOrEqual(0.5);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-starter.png` });
    // back to Standard: the deck block returns
    await modeLabel(page, 'Standard').click();
    await expect(page.getByTestId('deck-column')).toBeVisible();
    await expect(card).toBeHidden();
    await expect(deckSelect(page)).toHaveText('Ready Deck');
  });

  test('Possible Games explains Starter Matchups and lists the matchups newest first', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await modeLabel(page, 'Starter Matchups').click();
    await page.getByRole('button', { name: 'Possible Games' }).click();
    const dialog = page.getByRole('dialog', { name: 'Starter Matchups' });
    await expect(dialog).toBeVisible();
    await expect(format(page, 'Starter Matchups')).toBeChecked();
    // one sentence: how a game starts, and the decks are the official starters plus extras
    await expect(dialog.getByTestId('starter-matchups-intro')).toHaveText(
      'Both players get the same random matchup and each picks one of its two decks (one reroll per game), then rock-paper-scissors decides who goes first; for now, the decks are the full official starter decks with a few extras.',
    );
    const items = dialog.getByRole('list', { name: 'Matchups' }).getByRole('listitem');
    await expect(items).toHaveCount(STARTER_MATCHUPS.length);
    await expect(items.first()).toHaveText('Seven Code vs Gaiamon');
    await expect(items.nth(1)).toHaveText(
      'Digimon Beatbreak (ST-23) vs Digimon Data Squad (ST-24)',
    );
    await expect(items.last()).toHaveText('Gallantmon (ST-7) vs UlforceVeedramon (ST-8)');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-starter-info.png` });
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(dialog).toBeHidden();
    await expect(format(page, 'Starter Matchups')).toBeChecked();
  });

  test('Possible Games stays usable while a Starter search runs', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await modeLabel(page, 'Starter Matchups').click();
    await playButton(page).click();
    await expect(stopButton(page)).toBeVisible();
    await expect(format(page, 'Standard')).toBeDisabled();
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
    await expect(
      page.getByRole('status').filter({ hasText: 'Searching for players…' }),
    ).toBeVisible();
    await expect(deckSelect(page)).toBeDisabled();
    await expect(format(page, 'Standard')).toBeDisabled();
    await expect(format(page, 'Starter Matchups')).toBeDisabled();
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-searching.png` });

    await stopButton(page).click();
    await expect(playButton(page)).toBeVisible();
    await expect(playButton(page).locator('svg[data-icon="circle-play"]')).toHaveCount(1);
    await expect(page.getByTestId('search-spinner')).toHaveCount(0);
    await expect(page.getByText('Searching for players…')).toHaveCount(0);
    await expect(deckSelect(page)).toBeEnabled();
    await expect(format(page, 'Starter Matchups')).toBeEnabled();
  });

  test('View deck opens the deck window read-only in a dialog', async ({ page }) => {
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
    // the dialog panel is the only glass layer: the window inside has no backdrop blur
    const blur = await cssOf(win, 'backdropFilter');
    expect(blur === 'none' || blur === '').toBe(true);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-1440-view-deck.png` });

    // a tapped card opens its details on top; closing returns to the deck
    await win.getByTestId('deck-stack').nth(1).locator('img').first().click();
    const details = page.getByRole('dialog').filter({ has: page.getByRole('switch') });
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
    // idle: the pill sits right below the radios, the column is centred in the card
    const radios = (await page.getByRole('radiogroup', { name: 'Mode' }).boundingBox())!;
    expect(idle.y).toBeGreaterThan(radios.y + radios.height);
    expect(idle.y - (radios.y + radios.height)).toBeLessThanOrEqual(16);

    await playButton(page).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Searching for players…' }),
    ).toBeVisible();
    await expect(page.getByTestId('queue-count')).toBeVisible();
    const searching = (await stopButton(page).boundingBox())!;
    expect(searching).toEqual(idle);
    // the status text stays inside the card
    const statusBox = (await page.getByTestId('quick-play-status').boundingBox())!;
    expect(statusBox.y + statusBox.height).toBeLessThanOrEqual(column.y + column.height);
    expect((await page.getByTestId('quick-play-column').boundingBox())!.height).toBe(column.height);

    await stopButton(page).click();
    await expect(playButton(page)).toBeEnabled();
    expect((await playButton(page).boundingBox())!).toEqual(idle);
  });

  test('last format and deck are remembered', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/game');
    await pickDeck(page, STARTER_NAME);
    // the native radio is visually hidden: click its label like a user
    await modeLabel(page, 'Starter Matchups').click();
    await page.reload();
    await expect(format(page, 'Starter Matchups')).toBeChecked();
    // the deck block is hidden in this mode; Standard shows the remembered deck again
    await modeLabel(page, 'Standard').click();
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
    await modeLabel(page, 'Starter Matchups').click();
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

  test('columns stack, no horizontal scroll; status dot without visible label', async ({
    page,
  }) => {
    await loggedIn(page);
    await page.goto('/game');
    await expect(deckSelect(page)).toHaveText('Ready Deck');
    const deckCol = (await page.getByTestId('deck-column').boundingBox())!;
    const playCol = (await page.getByTestId('quick-play-column').boundingBox())!;
    // Quick Play on top, the deck block below (human 2026-11-08)
    expect(deckCol.y).toBeGreaterThanOrEqual(playCol.y + playCol.height - 1);
    expect(Math.abs(playCol.x - deckCol.x)).toBeLessThanOrEqual(1);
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
    // the play pill sits below the mode pills
    const btn = (await playButton(page).boundingBox())!;
    const radios = (await page.getByRole('radiogroup', { name: 'Mode' }).boundingBox())!;
    expect(btn.y).toBeGreaterThan(radios.y + radios.height);
    await page.waitForTimeout(400); // colour transitions settle
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-idle.png`, fullPage: true });
    await page.screenshot({
      path: `${SHOTS}/game-lobby-390-deck-joint.png`,
      clip: { x: frame.x - 8, y: frame.y - 8, width: frame.width + 16, height: 80 },
    });

    const idle = (await playButton(page).boundingBox())!;
    await playButton(page).click();
    await expect(page.getByText('Searching for players…')).toBeVisible();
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
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/game-lobby-390-view-deck.png` });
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
    // the Quick Play card fits, the mode pills on one line
    const quick = (await page.getByTestId('quick-play-column').boundingBox())!;
    const button = (await playButton(page).boundingBox())!;
    expect(quick.x + quick.width).toBeLessThanOrEqual(360);
    expect(button.x + button.width).toBeLessThanOrEqual(quick.x + quick.width);
    const pills = page.getByTestId('quick-play-column').getByTestId('pill-radio');
    const p0 = (await pills.first().boundingBox())!;
    const p1 = (await pills.last().boundingBox())!;
    expect(Math.abs(p0.y - p1.y)).toBeLessThanOrEqual(0.5);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/game-lobby-360-idle.png`, fullPage: true });
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(360);
  });
});
