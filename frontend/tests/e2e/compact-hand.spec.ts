import { expect, test, type Page } from '@playwright/test';
import {
  CARDS,
  SHOTS,
  extendHand,
  handAtRest,
  loggedIn,
  startGame,
  withCards,
  zoomShot,
  type DevGame,
} from './gameFixtures';

/**
 * The own compact hand (human 2026-12-25): collapsed to a peek inside the strip below the battle
 * area, a tap extends it (straight row, up to the whole board width, interactive), a press beside
 * the cards collapses it and still reaches the board. Page-side code goes in as strings (no DOM lib).
 */

type Rect = { x: number; y: number; width: number; height: number };
const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;

const hand = (page: Page) => page.getByTestId('hand');
const handCards = (page: Page) => page.locator('[data-testid="hand"] > [data-uid]');
const stacks = (page: Page) => page.locator('[data-testid="battle-row"] > [data-stack-id]');
const details = (page: Page) => page.getByTestId('dialog-details-box');
const handMenu = (page: Page) => page.getByRole('menu', { name: 'Hand card' });
const cell = async (page: Page, name: string) =>
  (await page.locator(`[data-cell="${name}"]`).boundingBox())!;
const extended = (page: Page, value: boolean) =>
  expect(hand(page)).toHaveAttribute('data-extended', String(value));

const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );

/** Draws or trashes until the hand holds `n` cards; waits for the draw flights. */
async function setHand(page: Page, n: number) {
  const have = (await state(page)).hand;
  if (n > have.length) await send(page, { type: 'draw', seat: 0, count: n - have.length });
  for (const c of have.slice(n))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
  await expect(handCards(page)).toHaveCount(n);
  // the flights start a frame after the cards
  await page.waitForTimeout(100);
  await expect(page.getByTestId('card-flight')).toHaveCount(0);
}

const boxes = (page: Page) =>
  page.evaluate<Rect[]>(
    `[...document.querySelectorAll('[data-testid="hand"] > [data-uid]')].map((el) => {
      const r = el.querySelector('img').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })`,
  );

/** One straight row of unturned cards, left → right. */
function expectStraight(cards: Rect[]) {
  for (const [i, c] of cards.entries()) {
    expect(Math.abs(c.y - cards[0]!.y)).toBeLessThanOrEqual(0.5);
    expect(c.width / c.height).toBeGreaterThan(0.69);
    expect(c.width / c.height).toBeLessThan(0.73);
    if (i > 0) expect(c.x).toBeGreaterThan(cards[i - 1]!.x);
  }
}

/** The closest marked ancestor of the topmost element at a point. */
const zoneAt = (page: Page, x: number, y: number) =>
  page.evaluate<string | null>(
    `document.elementFromPoint(${x}, ${y})?.closest('[data-testid]')?.dataset.testid ?? null`,
  );

/** Real touch (CDP): down at a point, optional moves, up. */
async function touch(page: Page, points: { x: number; y: number }[], hold = 0) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]!] });
  if (hold) await page.waitForTimeout(hold);
  for (const p of points.slice(1))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** `top`: the top edge of the former arch's centre card (measured before the change, 7 cards). */
for (const { w, h, top } of [
  { w: 667, h: 375, top: 310 },
  { w: 844, h: 390, top: 325 },
  { w: 932, h: 430, top: 361.5 },
])
  test.describe(`compact hand ${w}×${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
    });

    for (const n of [3, 7, 14])
      test(`${n} cards: a peek in the strip, then a straight row at the arch centre's height`, async ({
        page,
      }) => {
        await setHand(page, n);
        await extended(page, false);
        const strip = await cell(page, 'hand');
        const battle = await cell(page, 'battle');
        const peek = await boxes(page);
        expectStraight(peek);
        // inside the strip: below the battle area, between the trash and the deck
        expect(strip.y).toBeGreaterThanOrEqual(bottom(battle) - 0.5);
        for (const c of peek) {
          // 7 px above the strip's top by default (human 2026-12-31), never more
          expect(c.y).toBeGreaterThanOrEqual(strip.y - 7 - 0.5);
          expect(c.y).toBeLessThanOrEqual(strip.y + 36 - 28 - 7 + 0.5);
          expect(c.x).toBeGreaterThanOrEqual(strip.x - 0.5);
          expect(right(c)).toBeLessThanOrEqual(right(strip) + 0.5);
          // only the top is visible, the cost circle (2 + 24 px) whole
          expect(h - c.y).toBeGreaterThanOrEqual(33);
          // (half the card before the 7 px)
          expect(h - c.y).toBeLessThanOrEqual(c.height * 0.5 + 7);
        }
        const cost = (await page.getByTestId('hand-cost').first().boundingBox())!;
        expect(bottom(cost)).toBeLessThanOrEqual(h);
        await page.screenshot({ path: `${SHOTS}/hand-${w}-${n}-collapsed.png` });

        await extendHand(page);
        await expect(details(page)).toHaveCount(0);
        await expect(page.getByRole('menu')).toHaveCount(0);
        const row = await boxes(page);
        expectStraight(row);
        for (const c of row) expect(Math.abs(c.y - top)).toBeLessThanOrEqual(1);
        expect(row[0]!.x).toBeGreaterThanOrEqual(0);
        expect(right(row.at(-1)!)).toBeLessThanOrEqual(w);
        const span = right(row.at(-1)!) - row[0]!.x;
        const natural = n * (row[0]!.width + 6) - 6;
        if (natural <= w - 8) {
          // side by side, centred over the battle area, no wider than the cards
          expect(Math.abs(span - natural)).toBeLessThanOrEqual(1);
          const mid = row[0]!.x + span / 2;
          expect(Math.abs(mid - (battle.x + battle.width / 2))).toBeLessThanOrEqual(
            natural < w - 50 ? 1 : 25,
          );
        } else {
          // shrunk slots over the whole width (at 667 px the cards overlap)
          expect(span).toBeGreaterThanOrEqual(w - 10);
          expect(row[1]!.x - row[0]!.x).toBeLessThan(row[0]!.width + (w === 667 ? 0 : 6));
        }
        await page.screenshot({ path: `${SHOTS}/hand-${w}-${n}-extended.png` });
      });

    test('extended cards: details, menu, Escape one layer at a time', async ({ page }) => {
      await extendHand(page);
      const c = (await boxes(page))[2]!;
      const at = { x: c.x + c.width / 2, y: c.y + 20 };
      await page.mouse.click(at.x, at.y);
      await expect(details(page)).toBeVisible();
      // a press in the dialog, then on its backdrop: only the dialog closes
      const box = (await details(page).boundingBox())!;
      await page.mouse.click(box.x + box.width - 30, box.y + 30);
      await expect(details(page)).toBeVisible();
      await extended(page, true);
      const overlay = (await page.getByTestId('board-dialog-backdrop').boundingBox())!;
      await page.mouse.click(overlay.x + 3, overlay.y + 3);
      await expect(details(page)).toHaveCount(0);
      await extended(page, true);
      await page.mouse.click(at.x, at.y);
      await expect(details(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(details(page)).toHaveCount(0);
      await extended(page, true);

      await page.mouse.click(at.x, at.y, { button: 'right' });
      await expect(handMenu(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(handMenu(page)).toHaveCount(0);
      await extended(page, true);
      // a press beside an open menu only closes the menu
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await expect(handMenu(page)).toBeVisible();
      await page.mouse.click(w / 2, 60);
      await expect(handMenu(page)).toHaveCount(0);
      await extended(page, true);

      await page.keyboard.press('Escape');
      await extended(page, false);
      await handAtRest(page);
      expect((await boxes(page))[0]!.y).toBeGreaterThan(top + 20);
    });

    test('a tap beside a short row collapses it and reaches the board element there', async ({
      page,
    }) => {
      await setHand(page, 3);
      await extendHand(page);
      const row = await boxes(page);
      // the trash, beside the row at the cards' height
      const trash = await cell(page, 'trash');
      const y = row[0]!.y + 20;
      expect(right(trash)).toBeLessThan(row[0]!.x);
      expect(await zoneAt(page, trash.x + trash.width / 2, y)).toBe('trash');
      await page.mouse.click(trash.x + trash.width / 2, y);
      await expect(page.getByRole('dialog', { name: /Trash/ })).toBeVisible();
      await extended(page, false);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: /Trash/ })).toHaveCount(0);
      await extended(page, false);

      // free on both sides right next to the cards, over the battle area
      await extendHand(page);
      for (const x of [row[0]!.x - 4, right(row[2]!) + 4])
        expect(await zoneAt(page, x, top + 8)).toMatch(/^battle-/);
      // in the strip itself: the click of the collapsing press does not extend it again
      await page.mouse.click(right(row[2]!) + 20, h - 12);
      await extended(page, false);
      await page.waitForTimeout(300);
      await extended(page, false);
    });

    test('drag from the extended hand plays the card and keeps it extended', async ({ page }) => {
      await extendHand(page);
      const uid = (await state(page)).hand[1]!.uid;
      const c = (await boxes(page))[1]!;
      const battle = await cell(page, 'battle');
      await page.mouse.move(c.x + c.width / 2, c.y + 20);
      await page.mouse.down();
      await page.mouse.move(c.x + c.width / 2, c.y, { steps: 4 });
      await page.mouse.move(battle.x + battle.width / 2, battle.y + 50, { steps: 10 });
      await page.mouse.up();
      await expect(stacks(page)).toHaveCount(1);
      expect((await state(page)).battleArea[0]!.cards[0]!.uid).toBe(uid);
      await extended(page, true);

      // back: the press on the field card collapses the hand, the collapsed strip takes the drop
      const field = (await stacks(page).first().locator('img').first().boundingBox())!;
      await page.waitForTimeout(100);
      await page.mouse.move(field.x + field.width / 2, field.y + 15);
      await page.mouse.down();
      await extended(page, false);
      await page.mouse.move(field.x + field.width / 2, field.y + 30, { steps: 4 });
      const strip = await cell(page, 'hand');
      await page.mouse.move(right(strip) - 10, strip.y + strip.height / 2, { steps: 10 });
      await expect(hand(page)).toHaveAttribute('data-drop', 'over');
      await page.mouse.up();
      await expect(stacks(page)).toHaveCount(0);
      expect((await state(page)).hand.at(-1)!.uid).toBe(uid);
      await extended(page, false);
    });

    test('collapsed cards take no drag and no menu; keyboard focus extends the hand', async ({
      page,
    }) => {
      const c = (await boxes(page))[2]!;
      const x = c.x + c.width / 2;
      await page.mouse.move(x, h - 10);
      await page.mouse.down();
      await page.mouse.move(x, 200, { steps: 10 });
      await expect(page.locator('html[data-dragging]')).toHaveCount(0);
      await page.mouse.up();
      await expect(stacks(page)).toHaveCount(0);
      await page.mouse.click(x, h - 10, { button: 'right' });
      await expect(page.getByRole('menu')).toHaveCount(0);
      await extended(page, false);
      await handCards(page).first().focus();
      await extended(page, true);
      await handAtRest(page);
      expect(Math.abs((await boxes(page))[0]!.y - top)).toBeLessThanOrEqual(1);
    });

    test('an arrow aimed at a hand card follows it, also without the transition', async ({
      page,
    }) => {
      const s = await state(page);
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: s.hand[0]!.uid,
        to: { kind: 'newStack' },
      });
      await expect(stacks(page)).toHaveCount(1);
      const target = s.hand[1]!.uid;
      await send(page, {
        type: 'addIndicator',
        seat: 0,
        fromCardId: s.hand[0]!.uid,
        toCardId: target,
        kind: 'effect',
      });
      await expect(page.getByTestId('indicator-path')).toHaveCount(1);
      /** Vertical distance between the arrow's end and the card's centre. */
      const gap = () =>
        page.evaluate<number>(`(() => {
          const d = document.querySelector('[data-testid="indicator-path"]').getAttribute('d');
          const top = document.querySelector('.game-board').getBoundingClientRect().top;
          const r = document.querySelector('[data-card-uid="${target}"]').getBoundingClientRect();
          return Math.abs(Number(d.split(',').at(-1)) + top - (r.top + r.height / 2));
        })()`);
      await extendHand(page);
      await expect.poll(gap).toBeLessThanOrEqual(1);
      await page.keyboard.press('Escape');
      await extended(page, false);
      await handAtRest(page);
      await expect.poll(gap).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${SHOTS}/hand-${w}-arrow.png` });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await hand(page).click();
      await extended(page, true);
      expect(Math.abs((await boxes(page))[0]!.y - top)).toBeLessThanOrEqual(1);
      await expect.poll(gap).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${SHOTS}/hand-${w}-field-extended.png` });
    });

    test('the last card played collapses the hand; an empty hand keeps its label', async ({
      page,
    }) => {
      await setHand(page, 1);
      await extendHand(page);
      await setHand(page, 0);
      await extended(page, false);
      await expect(hand(page).getByText('Hand', { exact: true })).toBeInViewport();
      await hand(page).click();
      await extended(page, false);
      await setHand(page, 1);
      await extended(page, false);
    });
  });

for (const [w, h] of [
  [667, 375],
  [844, 390],
] as const)
  test.describe(`compact hand ${w}×${h} touch`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test('tap extends, tap opens details, long press the menu, a drag plays, a tap beside collapses', async ({
      page,
    }) => {
      await loggedIn(page);
      await startGame(page, 'own');
      await setHand(page, 3);
      const strip = await cell(page, 'hand');
      const middle = { x: strip.x + strip.width / 2, y: strip.y + strip.height / 2 };
      await touch(page, [middle]);
      await extended(page, true);
      await handAtRest(page);
      await page.waitForTimeout(300);
      await expect(details(page)).toHaveCount(0);
      await expect(page.getByRole('menu')).toHaveCount(0);

      const c = (await boxes(page))[1]!;
      const at = { x: c.x + c.width / 2, y: c.y + 20 };
      await touch(page, [at]);
      await expect(details(page)).toBeVisible();
      await page.getByTestId('board-dialog-backdrop').getByRole('button', { name: 'Close' }).tap();
      await expect(details(page)).toHaveCount(0);
      await extended(page, true);

      await touch(page, [at], 700);
      await expect(handMenu(page)).toBeVisible();
      await extended(page, true);
      await page.keyboard.press('Escape');
      await expect(handMenu(page)).toHaveCount(0);
      // the click after a long press is swallowed for 700 ms
      await page.waitForTimeout(800);

      const battle = await cell(page, 'battle');
      const to = { x: battle.x + battle.width / 2, y: battle.y + 50 };
      const steps = Array.from({ length: 10 }, (_, i) => ({
        x: at.x + ((to.x - at.x) * (i + 1)) / 10,
        y: at.y + ((to.y - at.y) * (i + 1)) / 10,
      }));
      await touch(page, [at, ...steps]);
      await expect(stacks(page)).toHaveCount(1);
      await extended(page, true);

      await page.waitForTimeout(100);
      await touch(page, [{ x: right(strip) - 15, y: strip.y + 20 }]);
      await extended(page, false);
      await page.waitForTimeout(400);
      await extended(page, false);
    });
  });

/*
 * The name banner of the own hand cards, compact only, and the Option's coloured cost circle
 * (human 2026-12-25). The starter deck (varied cards) is picked in the desktop page bar.
 */
const LONG = 'Imperialdramon: Paladin Mode ACE';
const CHANGES = {
  'ST1-16': { name: 'Gaia Force', color: ['Red'] },
  'BT1-009': { name: 'Guilmon', color: ['Red'] },
  'ST7-02': { name: 'Patamon', color: ['Yellow'] },
  'ST7-04': { name: 'Omnimon', color: ['White', 'Black'] },
  // a little too long for 10 px: it shrinks, but not to the floor
  'BT1-019': { name: 'WarGreymon X', color: ['Blue', 'Green'] },
  'ST7-06': { name: LONG, color: ['Purple', 'Yellow'] },
  // no known colour, like an unknown id's fallback card
  'ST7-07': { color: ['Unknown'] },
};
const RGB = {
  Red: 'rgb(176, 38, 38)',
  Yellow: 'rgb(203, 188, 47)',
  Green: 'rgb(12, 138, 62)',
  Blue: 'rgb(1, 127, 194)',
  Purple: 'rgb(127, 45, 189)',
  Black: 'rgb(33, 33, 33)',
  White: 'rgb(219, 219, 219)',
} as Record<string, string>;
const WHITE = 'rgb(248, 248, 255)';
const TEXT: Record<string, string> = {
  'ST7-02': 'rgb(0, 0, 0)',
  'ST7-06': 'rgb(0, 0, 0)',
};

for (const [w, h] of [
  [667, 375],
  [844, 390],
  [932, 430],
] as const)
  test(`name banner on the extended hand ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await withCards(page, CHANGES);
    await startGame(page);
    const ids = Object.keys(CHANGES);
    const s = await state(page);
    for (const c of s.hand)
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      });
    for (const id of ids)
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: (await state(page)).deck.find((c) => c.cardId === id)!.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
    await expect(handCards(page)).toHaveCount(ids.length);
    await expect(page.getByTestId('hand-name').first()).toBeHidden();
    await page.setViewportSize({ width: w, height: h });
    // the board swaps to its compact parts
    await expect(page.getByTestId('page-bar-handle')).toBeVisible();
    await page.waitForTimeout(300);
    await extendHand(page);
    // no hover outline in the pictures
    await page.mouse.move(w / 2, 20);
    // the names are measured and fitted in the frames after layout
    await page.waitForTimeout(250);

    interface Seen {
      id: string;
      card: { left: number; right: number; bottom: number; height: number };
      banner: { left: number; right: number; top: number; bottom: number } | null;
      text: string;
      color: string;
      clipped: boolean;
      font: number;
      overflow: string;
      pad: string[];
      fill: string[];
    }
    const seen = await page.evaluate<Seen[]>(`
      [...document.querySelectorAll('[data-testid="hand"] > [data-uid]')].map((el) => {
        const box = (e) => {
          const { left, right, top, bottom, height } = e.getBoundingClientRect();
          return { left, right, top, bottom, height };
        };
        const banner = el.querySelector('[data-testid="hand-name"]');
        // the name's own element inside the banner's (one) band
        const text = banner?.querySelector('[data-band] > span:last-child');
        return {
          id: el.dataset.cardId,
          card: box(el.querySelector('img')),
          banner: banner && box(banner),
          text: banner?.textContent ?? '',
          color: text ? getComputedStyle(text).color : '',
          clipped: !!text && text.scrollWidth > text.clientWidth,
          font: text ? parseFloat(getComputedStyle(text).fontSize) : 0,
          overflow: text ? getComputedStyle(text).textOverflow : '',
          pad: banner
            ? [
                getComputedStyle(banner.querySelector('[data-band]')).paddingLeft,
                getComputedStyle(banner.querySelector('[data-band]')).paddingRight,
              ]
            : [],
          fill: [...(banner?.querySelectorAll('[data-color]') ?? [])]
            .map((f) => getComputedStyle(f).backgroundColor),
        };
      })`);
    expect(seen.map((c) => c.id)).toEqual(ids);
    for (const { id, card, banner, ...c } of seen) {
      const change = CHANGES[id as keyof typeof CHANGES];
      if (id === 'ST7-07') {
        expect(banner).toBeNull();
        continue;
      }
      expect(c.text).toBe('name' in change ? change.name : '');
      expect(Math.abs(banner!.left - card.left)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(banner!.right - card.right)).toBeLessThanOrEqual(0.5);
      // the bottom edge just above a quarter of the card, all of it on screen with 2 px to spare
      const up = (card.bottom - banner!.bottom) / card.height;
      expect(up).toBeGreaterThan(0.25);
      expect(up).toBeLessThan(0.28);
      expect(banner!.bottom).toBeLessThanOrEqual(h - 2);
      if (id === 'ST1-16')
        console.log(
          `[hand-name ${w}×${h}] card ${card.height} px, banner ${banner!.top.toFixed(1)}–${banner!.bottom.toFixed(1)}, ${(h - banner!.bottom).toFixed(1)} px above the screen edge`,
        );
      expect(c.fill).toEqual(change.color.map((x) => RGB[x]));
      expect(c.color, id).toBe(TEXT[id] ?? WHITE);
      // 1 px less padding on the left; a short name stays at 10 px, the long one shrinks to the
      // 7 px floor and is then cut off without an ellipsis (human 2027-01-01)
      expect(c.pad).toEqual(['2px', '3px']);
      expect(c.overflow).toBe('clip');
      expect(c.font, id).toBeGreaterThanOrEqual(7);
      expect(c.font, id).toBeLessThanOrEqual(10);
      if (id === 'ST7-06') expect(c.font, id).toBe(7);
      if (id === 'ST7-02') expect(c.font, id).toBe(10);
      if (id === 'BT1-019') {
        expect(c.font, id).toBeGreaterThan(7);
        expect(c.font, id).toBeLessThan(10);
      }
      // only a name at the floor may be cut
      expect(c.clipped, id).toBe(id === 'ST7-06');
      console.log(`[hand-name ${w}×${h}] ${id} "${c.text}" ${c.font} px`);
    }
    // the Option's cost circle in its colour, a Digimon's stays dark
    const cost = (id: string) =>
      page.locator(`[data-testid="hand"] > [data-card-id="${id}"]`).getByTestId('hand-cost');
    await expect(cost('ST1-16').locator('[data-color]')).toHaveCSS('background-color', RGB.Red!);
    await expect(cost('BT1-009').locator('[data-color]')).toHaveCount(0);
    expect(CARDS.find((c) => c.uniqueCardNumber === 'ST1-16')!.cardType).toBe('Option');

    await page.screenshot({ path: `${SHOTS}/hand-name-${w}.png` });
    const left = seen[0]!.card.left - 6;
    const width = seen.at(-1)!.card.right + 6 - left;
    await zoomShot(
      page,
      { x: left, y: h - 75, width, height: 75 },
      `${SHOTS}/hand-name-${w}-crop.png`,
    );
  });
