import { expect, test, type Page } from '@playwright/test';
import { SHOTS, extendHand, loggedIn, startGame, withCards, type DevGame } from './gameFixtures';

/*
 * Dual "Digimon/Option" cards (human 2026-12-25): the name splits at the "/" into the Digimon's
 * and the Option's name. In compact, hand and field cards carry two name bands (the Digimon's in
 * the card's colours, below it the Option's in the Option side's colours); the desktop shows no
 * name banners. The card details give each side its own header with the name on the colours and
 * the colour words tiny in the corner: the traits under the Digimon header, "Can't play" in the
 * stats, the Option header with "Use: n" under the Digimon's effects, then the Option's effect as
 * a main effect box.
 */
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );
const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

const RED = 'rgb(176, 38, 38)';
const BLUE = 'rgb(1, 127, 194)';

const DUAL = {
  cardType: 'Digimon/Option',
  name: 'Guilmon / Fire Ball',
  color: ['Red'],
  optionCardColorRequirement: 'Blue',
  optionCardEffect: '[Main] Delete 1 of your opponent\u2019s Digimon.',
  mainEffect: '[On Play] Draw 1.',
  inheritedEffect: '[Your Turn] This Digimon gets +1000 DP.',
  securityEffect: '[Security] Activate this card\u2019s [Main] effect.',
  playCost: 3,
  digivolveConditions: [{ color: 'Red', cost: 0, level: '2' }],
};

interface Bands {
  bands: { name: string; fill: string[]; h: number }[];
  /** Gap between the banner's bottom edge and the card's. */
  gap: number;
  w: number;
  cardW: number;
}

/** The bands of a banner (`hand-name` / `stack-name`) inside `root` (page-side: no DOM lib). */
const bandsOf = (page: Page, root: string, testId: string) =>
  page.evaluate<Bands>(`(() => {
    const el = document.querySelector('${root} [data-testid="${testId}"]');
    const card = el.parentElement.querySelector('img[data-card-uid]');
    return {
      bands: [...el.querySelectorAll('[data-band]')].map((b) => ({
        name: b.textContent,
        fill: [...b.querySelectorAll('[data-color]')].map((f) => getComputedStyle(f).backgroundColor),
        h: b.offsetHeight,
      })),
      gap: Math.round((card.offsetTop + card.offsetHeight - el.offsetTop - el.offsetHeight) * 10) / 10,
      w: el.offsetWidth,
      cardW: card.offsetWidth,
    };
  })()`);

const TWO = [
  { name: 'Guilmon', fill: [RED], h: 13 },
  { name: 'Fire Ball', fill: [BLUE], h: 13 },
];

test('dual card 844×390: two name bands on hand and field cards', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await loggedIn(page);
  await withCards(page, { 'BT1-009': DUAL });
  await startGame(page, 'own');
  const s = await state(page);
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: s.deck.find((c) => c.cardId === 'BT1-009')!.uid,
    to: { kind: 'newStack' },
    faceUp: true,
  });
  await expect(page.getByTestId('battle-row').getByTestId('stack-name')).toHaveCount(1);
  await extendHand(page);

  // hand: the Digimon's name over the Option's, standing on the quarter line; the upper name
  // starts right of the digivolve ball
  const hand = await bandsOf(page, '[data-testid="hand"] > [data-card-id="BT1-009"]', 'hand-name');
  expect(hand.bands).toEqual(TWO);
  expect(hand.w).toBe(hand.cardW);
  expect(hand.gap).toBeGreaterThan(15);
  const upper = await page.evaluate<{ pad: string; align: string }>(`(() => {
    const band = document.querySelector('[data-testid="hand"] > [data-card-id="BT1-009"] [data-testid="hand-name"] [data-band]');
    return { pad: getComputedStyle(band).paddingLeft, align: getComputedStyle(band.lastElementChild).textAlign };
  })()`);
  expect(upper).toEqual({ pad: '25px', align: 'left' });

  // field: the same two bands along the top card's bottom edge, the level badge above both
  const field = await bandsOf(page, '[data-testid="battle-row"]', 'stack-name');
  expect(field).toEqual({ bands: TWO, gap: 0, w: field.cardW, cardW: field.cardW });
  const level = await page.evaluate<number>(
    `parseFloat(getComputedStyle(document.querySelector('[data-testid="battle-row"] [data-testid="badge-level"]')).bottom)`,
  );
  expect(level).toBeGreaterThanOrEqual(27);

  await page.mouse.move(1, 1);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/dual-card-844.png` });
});

test('desktop: no name banners, neither on hand nor on field cards', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  await withCards(page, { 'BT1-009': DUAL });
  await startGame(page, 'own');
  const s = await state(page);
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: s.deck.find((c) => c.cardId === 'BT1-009')!.uid,
    to: { kind: 'newStack' },
    faceUp: true,
  });
  await expect(page.getByTestId('battle-row').locator('[data-stack-id]')).toHaveCount(1);
  await expect(page.getByTestId('hand-name').first()).toBeHidden();
  await expect(page.getByTestId('stack-name').first()).toBeHidden();
  await page.mouse.move(1, 1);
  await page.screenshot({ path: `${SHOTS}/dual-card-1600.png` });
});

test('dual card details: a header per side, "Can\'t play", the Option header with its use cost', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  await withCards(page, { 'BT1-009': DUAL });
  await startGame(page, 'own');
  await page.locator('[data-testid="hand"] > [data-card-id="BT1-009"] img').first().hover();
  const details = page.getByRole('complementary', { name: 'Card details' });
  await expect(details.getByTestId('side-name')).toHaveText(['Guilmon', 'Fire Ball']);

  // the heading still carries the whole name, but is not shown
  const heading = details.getByRole('heading', { name: 'Guilmon / Fire Ball' });
  await expect(heading).toHaveCount(1);
  expect((await heading.boundingBox())!.width).toBeLessThanOrEqual(1);

  interface Side {
    name: string;
    nameColor: string;
    fills: string[];
    words: { text: string; size: string; right: number; bottom: number }[];
    top: number;
  }
  const sides = await page.evaluate<Side[]>(`
    [...document.querySelectorAll('[aria-label="Card details"] [data-side-header]')].map((el) => {
      const name = el.querySelector('[data-testid="side-name"]');
      return {
        name: name.textContent,
        nameColor: getComputedStyle(name).color,
        fills: [...el.querySelectorAll('[data-color]')].map((f) => getComputedStyle(f).backgroundColor),
        words: [...el.querySelectorAll('[data-testid="side-color"]')].map((w) => {
          const area = w.parentElement.getBoundingClientRect();
          const box = w.getBoundingClientRect();
          return { text: w.textContent, size: getComputedStyle(w).fontSize, right: Math.round(area.right - box.right), bottom: Math.round(area.bottom - box.bottom) };
        }),
        top: el.getBoundingClientRect().top,
      };
    })
  `);
  // the name on the colours; the colour's word tiny in the area's bottom-right corner
  expect(sides.map(({ top: _top, ...side }) => side)).toEqual([
    {
      name: 'Guilmon',
      nameColor: 'rgb(248, 248, 255)',
      fills: [RED],
      words: [{ text: 'Red', size: '9px', right: 3, bottom: 1 }],
    },
    {
      name: 'Fire Ball',
      nameColor: 'rgb(248, 248, 255)',
      fills: [BLUE],
      words: [{ text: 'Blue', size: '9px', right: 3, bottom: 1 }],
    },
  ]);

  // each header's type icon stands in the middle of its header's height (human 2027-01-02)
  const iconOffsets = await page.evaluate<number[]>(`
    [...document.querySelectorAll('[aria-label="Card details"] [data-side-header]')].map((el) => {
      const row = el.parentElement.getBoundingClientRect();
      const icon = el.parentElement.querySelector('svg[data-icon]').getBoundingClientRect();
      return Math.abs((icon.top + icon.bottom) / 2 - (row.top + row.bottom) / 2);
    })
  `);
  expect(iconOffsets).toHaveLength(2);
  for (const offset of iconOffsets) expect(offset).toBeLessThanOrEqual(0.5);

  // the traits stand under the Digimon header, above the stats
  const traits = (await details.getByTestId('details-traits').boundingBox())!;
  expect(traits.y).toBeGreaterThan(sides[0]!.top);
  expect(traits.y).toBeLessThan((await details.getByText("Can't play").boundingBox())!.y);

  // the stats say "Can't play" (play bold) instead of a use cost; the use cost is on the Option header
  const cant = details.getByText("Can't play");
  await expect(cant).toBeVisible();
  await expect(cant.locator('span')).toHaveCSS('font-weight', '700');
  await expect(details.getByTestId('option-header')).toContainText('Use: 3');
  await expect(details.getByText('Play:')).toHaveCount(0);
  await expect(details.getByText('Option Color')).toHaveCount(0);

  // order: Digimon header, its main and inherited effect, the Option header, its main effect, security
  const order = await page.evaluate<string[]>(`
    [...document.querySelectorAll('[aria-label="Card details"] [data-side-header], [aria-label="Card details"] [data-effect-box]')].map(
      (el) => (el.hasAttribute('data-side-header') ? 'header:' + el.querySelector('[data-testid="side-name"]').textContent : el.getAttribute('data-effect-box')),
    )
  `);
  expect(order).toEqual([
    'header:Guilmon',
    'main',
    'inherited',
    'header:Fire Ball',
    'main',
    'security',
  ]);
  const boxes = details.locator('[data-effect-box="main"]');
  await expect(boxes.nth(0)).toContainText('Draw 1.');
  await expect(boxes.nth(1)).toContainText('Delete 1 of your opponent');
  await details.screenshot({ path: `${SHOTS}/dual-card-details.png` });
});

test('card details: a number the card does not have reads "–", a cost of 0 stays 0', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  // (human 2027-01-02; before, a missing level or cost read 0)
  await withCards(page, { 'BT1-009': { level: null, playCost: null } });
  await startGame(page, 'own');
  await page.locator('[data-testid="hand"] > [data-card-id="BT1-009"] img').first().hover();
  const details = page.getByRole('complementary', { name: 'Card details' });
  await expect(details.getByText('Lv.–', { exact: true })).toBeVisible();
  await expect(details.getByText('Play: –', { exact: true })).toBeVisible();

  // a cost of 0 is a real cost
  await withCards(page, { 'BT1-009': { level: null, playCost: 0 } });
  await startGame(page, 'own');
  await page.locator('[data-testid="hand"] > [data-card-id="BT1-009"] img').first().hover();
  await expect(details.getByText('Play: 0', { exact: true })).toBeVisible();
});

test('card details: the attribute icons are the new files, "NO DATA" has one too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  // (human 2027-01-02: new icons for the six attributes, "NO DATA" had none; Appmon icons stay)
  await withCards(page, { 'BT1-009': { attribute: 'NO DATA' } });
  await startGame(page, 'own');
  await page.locator('[data-testid="hand"] > [data-card-id="BT1-009"] img').first().hover();
  const details = page.getByRole('complementary', { name: 'Card details' });
  const icon = details.getByAltText('attribute');
  await expect(icon).toHaveAttribute('src', '/icons/attribute/no-data.webp');
  await expect
    .poll(() => icon.evaluate((img) => (img as { naturalWidth: number }).naturalWidth))
    .toBe(128);
  if (SHOTS)
    await details
      .locator('[data-side-header]')
      .locator('..')
      .screenshot({ path: `${SHOTS}/details-attribute-no-data.png` });

  // every file is there
  const types = await page.evaluate<string[]>(`
    Promise.all(
      ['virus', 'data', 'vaccine', 'free', 'variable', 'unknown', 'no-data'].map((name) =>
        fetch('/icons/attribute/' + name + '.webp').then((r) => r.status + ' ' + r.headers.get('content-type')),
      ),
    )
  `);
  expect(types).toEqual(Array(7).fill('200 image/webp'));
});

test("every card: the name stands on the header's colours, the colour word tiny in the corner", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  await withCards(page, {
    'BT1-009': {
      color: ['Red', 'Yellow'],
      digiType: ['Reptile', 'Bagra Army'],
      mainEffect:
        '{Hand} [Counter] (Once Per Turn) Draw 1 [Bagra Army] or [Royal Knight] card, not [Agumon]. (Reminder.)',
    },
  });
  await startGame(page, 'own');
  await page.locator('[data-testid="hand"] > [data-card-id="BT1-009"] img').first().hover();
  const details = page.getByRole('complementary', { name: 'Card details' });
  // the name is the heading, inside the one header; no heading above it any more
  const heading = details.getByRole('heading', { name: 'Guilmon' });
  await expect(heading).toBeVisible();
  await expect(details.getByRole('heading')).toHaveCount(1);
  await expect(details.locator('[data-side-header]')).toHaveCount(1);
  await expect(details.locator('[data-side-header]').getByTestId('side-name')).toHaveText(
    'Guilmon',
  );
  // black on red + yellow by the contrast rule
  await expect(heading).toHaveCSS('color', 'rgb(0, 0, 0)');
  const words = details.getByTestId('side-color');
  await expect(words).toHaveText(['Red', 'Yellow']);
  await expect(words.first()).toHaveCSS('font-size', '9px');
  // two colours: the first one's word in its area's bottom-left corner, the last one's bottom right
  const corners = await page.evaluate<number[][]>(`
    [...document.querySelectorAll('[aria-label="Card details"] [data-testid="side-color"]')].map((w) => {
      const area = w.parentElement.getBoundingClientRect();
      const box = w.getBoundingClientRect();
      return [Math.round(box.left - area.left), Math.round(area.right - box.right), Math.round(area.bottom - box.bottom)];
    })
  `);
  expect(corners[0]!.slice(0, 1).concat(corners[0]![2]!)).toEqual([3, 1]);
  expect(corners[1]!.slice(1)).toEqual([3, 1]);
  // the traits follow under the header, above the stats
  const header = (await details.locator('[data-side-header]').boundingBox())!;
  const traits = (await details.getByTestId('details-traits').boundingBox())!;
  const play = (await details.getByText('Play:').boundingBox())!;
  expect(traits.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(traits.y).toBeLessThan(play.y);
  await expect(details.getByTestId('option-header')).toHaveCount(0);
  // a location in curly brackets is the pink timing chip (human 2026-12-29, #157)
  const chips = details.locator('[data-effect-box="main"] [data-chip="timing"]');
  // … and so is a per-turn limit in parentheses; other parentheses stay text
  await expect(chips).toHaveText(['Hand', 'Counter', 'Once Per Turn']);
  await expect(chips.nth(0)).toHaveCSS('background-image', /rgb\(94, 23, 60\)/);
  await expect(chips.nth(1)).toHaveCSS('background-image', /rgb\(69, 77, 217\)/);
  await expect(chips.nth(2)).toHaveCSS('background-image', /rgb\(94, 23, 60\)/);
  const box = details.locator('[data-effect-box="main"]');
  await expect(box).not.toContainText('{');
  await expect(box).not.toContainText('(Once');
  await expect(box).toContainText('(Reminder.)');
  // a trait the card list declares is a trait chip like one of the fixed list; other words are
  // names (human 2026-12-31, #159)
  await expect(box.locator('[data-chip="trait"]')).toHaveText(['Bagra Army', 'Royal Knight']);
  await expect(box.locator('[data-chip="name"]')).toHaveText(['Agumon']);
  await details.screenshot({ path: `${SHOTS}/card-details-name-header.png` });
});

/*
 * A keyword pill too long for its line (the "Decode (…)" keywords) stays on one line and shrinks
 * its font until it fits (human 2026-12-29, divergence #158); shorter pills keep their size.
 */
for (const [w, h] of [
  [1600, 1000],
  [1300, 800],
] as const) {
  test(`card details ${w}×${h}: a keyword pill too long for the line shrinks instead of breaking`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await loggedIn(page);
    await withCards(page, {
      'BT1-009': {
        mainEffect:
          '＜Decode (Lv.4 or lower w/[Gabumon]/[Garurumon]\u00a0in name or w/[NSo]/[VB]\u00a0trait)＞ ＜Blocker＞ Draw 1.',
      },
    });
    await startGame(page, 'own');
    await page.setViewportSize({ width: w, height: h });
    const details = page.getByRole('complementary', { name: 'Card details' });
    // (the resized board settles under the pointer and can end the hover: hover again each time)
    const hover = () =>
      page.locator('[data-testid="hand"] > [data-card-id="BT1-009"] img').first().hover();
    await expect(async () => {
      await hover();
      await expect(details.locator('[data-effect-box="main"] [data-keyword]')).toHaveCount(2, {
        timeout: 500,
      });
    }).toPass();
    const measure = async () => {
      await hover();
      return page.evaluate<
        { size: number; h: number; left: number; right: number; line: number[] }[]
      >(`
        [...document.querySelectorAll('[aria-label="Card details"] [data-effect-box="main"] [data-keyword]')].map((p) => {
          const line = p.closest('[data-kw-fit]').getBoundingClientRect();
          const box = p.getBoundingClientRect();
          return { size: parseFloat(getComputedStyle(p).fontSize), h: box.height, left: box.left, right: box.right, line: [line.left, line.right] };
        })
      `);
    };
    // the long pill: smaller font, one line high, inside its line
    await expect.poll(async () => (await measure())[0]?.size ?? 99).toBeLessThan(15);
    const [long, short] = (await measure()) as [
      Awaited<ReturnType<typeof measure>>[number],
      Awaited<ReturnType<typeof measure>>[number],
    ];
    expect(long.size).toBeGreaterThan(5);
    expect(Math.abs(long.h - long.size * 1.4375)).toBeLessThanOrEqual(1);
    expect(long.left).toBeGreaterThanOrEqual(long.line[0]! - 0.5);
    expect(long.right).toBeLessThanOrEqual(long.line[1]! + 0.5);
    // it uses the line: no more than 12 px left over
    expect(long.line[1]! - long.right).toBeLessThanOrEqual(12);
    // the short pill keeps the text's size
    expect(short.size).toBe(16);
    // (one picture is enough; the narrower panel loses the hover while the shot scrolls)
    if (w === 1600)
      await details
        .locator('[data-effect-box="main"]')
        .screenshot({ path: `${SHOTS}/keyword-pill-fit-${w}.png` });
  });
}
