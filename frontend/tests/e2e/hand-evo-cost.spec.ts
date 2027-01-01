import { expect, test, type Page } from '@playwright/test';
import {
  SHOTS,
  extendHand,
  loggedIn,
  startGame,
  withCards,
  zoomShot,
  type DevGame,
} from './gameFixtures';

/*
 * Digivolve conditions on own hand cards (human 2026-12-25): under a Digimon's play cost circle a
 * smaller ball per condition in the condition's colours, a small "Lv.n" over the digivolve cost.
 * Conditions with the same level and cost share one ball (colours side by side); cards without
 * conditions and non-Digimon show none.
 */
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );
const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

interface Evo {
  text: string;
  level: string | null;
  size: [number, number];
  /** Capped at 10: a full circle of the 20 px ball. */
  radius: number;
  fill: string[];
  color: string;
  /** Font size of the "Lv.n" line. */
  lv: string;
  /** Left / top inside the card's box. */
  at: [number, number];
}
interface Seen {
  cost: { text: string; size: [number, number]; at: [number, number]; fill: string[] } | null;
  evos: Evo[];
}

/** The cost circle and the digivolve balls of the first hand card with this id (page-side). */
const seen = (page: Page, id: string) =>
  page.evaluate<Seen>(`(() => {
    const el = document.querySelector('[data-testid="hand"] > [data-card-id="${id}"]');
    // layout offsets inside the card's box: the compact table and the hand's rise do not matter
    const at = (n) => [n.offsetParent.offsetLeft + n.offsetLeft, n.offsetParent.offsetTop + n.offsetTop];
    const cost = el.querySelector('[data-testid="hand-cost"]');
    return {
      cost: cost && { text: cost.textContent, size: [cost.offsetWidth, cost.offsetHeight], at: at(cost), fill: [...cost.querySelectorAll('[data-color]')].map((f) => getComputedStyle(f).backgroundColor) },
      evos: [...el.querySelectorAll('[data-testid="hand-evo"]')].map((n) => ({
        text: n.textContent,
        level: n.getAttribute('data-level'),
        size: [n.offsetWidth, n.offsetHeight],
        radius: Math.min(10, parseFloat(getComputedStyle(n).borderTopLeftRadius)),
        fill: [...n.querySelectorAll('[data-color]')].map((f) => getComputedStyle(f).backgroundColor),
        color: getComputedStyle(n).color,
        lv: getComputedStyle([...n.querySelectorAll('span')].find((x) => x.textContent.startsWith('Lv.')) ?? n).fontSize,
        at: at(n),
      })),
    };
  })()`);

const RED = 'rgb(176, 38, 38)';
const BLUE = 'rgb(1, 127, 194)';
const YELLOW = 'rgb(203, 188, 47)';
const WHITE_TEXT = 'rgb(248, 248, 255)';

for (const [w, h] of [
  [1600, 1000],
  [844, 390],
] as const) {
  test(`hand cards ${w}×${h}: digivolve balls under the play cost, coloured by condition`, async ({
    page,
  }) => {
    // the starter deck is picked in the page bar, which compact collapses: start large, then resize
    await page.setViewportSize({ width: 1600, height: 1000 });
    await loggedIn(page);
    await withCards(page, {
      // one condition
      'BT1-009': { digivolveConditions: [{ color: 'Red', cost: 0, level: '2' }] },
      // two colours, same level and cost: one ball; a third condition of its own: a second ball
      'ST7-10': {
        digivolveConditions: [
          { color: 'Red', cost: 3, level: '5' },
          { color: 'Blue', cost: 3, level: '5' },
          { color: 'Yellow', cost: 4, level: '4' },
        ],
      },
      // an Option never shows one, whatever the data says
      'ST1-16': { digivolveConditions: [{ color: 'Red', cost: 1, level: '3' }] },
      // a dual card without an option colour requirement: its use cost disc in the card's colours,
      // and the digivolve ball of its Digimon side
      'ST7-12': {
        cardType: 'Digimon/Option',
        color: ['Yellow'],
        playCost: 5,
        digivolveConditions: [{ color: 'Blue', cost: 2, level: '4' }],
      },
      // neither a cost nor a condition (like a Digi-Egg)
      'ST7-11': { playCost: null },
    });
    await startGame(page);
    await page.setViewportSize({ width: w, height: h });
    for (const id of ['BT1-009', 'ST7-10', 'ST1-16', 'ST7-12', 'ST7-11']) {
      const s = await state(page);
      if (s.hand.some((c) => c.cardId === id)) continue;
      // the shuffle may have put every copy into the security stack
      const from = [...s.deck, ...s.security].find((c) => c.cardId === id);
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: from!.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
    }
    await expect(
      page.locator('[data-testid="hand"] > [data-card-id="ST7-11"]').first(),
    ).toBeAttached();
    if (h < 600) await extendHand(page);

    const guilmon = await seen(page, 'BT1-009');
    expect(guilmon.cost).toEqual({ text: '3', size: [24, 24], at: [2, 2], fill: [] });
    expect(guilmon.evos).toEqual([
      // centred under the 24 px circle, directly below it
      {
        text: 'Lv.20',
        level: '2',
        size: [20, 20],
        radius: 10,
        fill: [RED],
        color: WHITE_TEXT,
        lv: '7px',
        at: [4, 26],
      },
    ]);

    const mega = await seen(page, 'ST7-10');
    expect(mega.cost?.text).toBe('12');
    expect(mega.evos).toEqual([
      {
        text: 'Lv.53',
        level: '5',
        size: [20, 20],
        radius: 10,
        fill: [RED, BLUE],
        color: WHITE_TEXT,
        lv: '7px',
        at: [4, 26],
      },
      {
        text: 'Lv.44',
        level: '4',
        size: [20, 20],
        radius: 10,
        fill: [YELLOW],
        color: 'rgb(0, 0, 0)',
        lv: '7px',
        at: [4, 46],
      },
    ]);

    const dual = await seen(page, 'ST7-12');
    expect(dual.cost).toEqual({ text: '5', size: [24, 24], at: [2, 2], fill: [YELLOW] });
    expect(dual.evos.map((e) => [e.text, e.fill])).toEqual([['Lv.42', [BLUE]]]);

    // no ball: an Option (its use cost circle stays), a card with neither (nothing at all)
    expect((await seen(page, 'ST1-16')).evos).toEqual([]);
    expect((await seen(page, 'ST1-16')).cost?.text).toBe('2');
    expect(await seen(page, 'ST7-11')).toEqual({ cost: null, evos: [] });

    await page.waitForTimeout(250);
    await expect(page.getByTestId('card-flight')).toHaveCount(0);
    // the cards' upper part, inside the viewport (the extended compact hand ends below the screen)
    const card = (await page
      .locator('[data-testid="hand"] > [data-card-id="ST7-10"] img')
      .first()
      .boundingBox())!;
    const row = (await page.getByTestId('hand').boundingBox())!;
    const y = Math.max(0, card.y - 4);
    await zoomShot(
      page,
      { x: row.x, y, width: Math.min(row.width, w - row.x), height: Math.min(80, h - y) },
      `${SHOTS}/hand-evo-${w}.png`,
    );
  });
}

test('a condition from a stage: the level text as it is, in the hand and in the details', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  await withCards(page, {
    // human 2027-01-01: red Lv.5 for 4, or any colour "Ult." for 4
    'BT1-009': {
      digivolveConditions: [
        { color: 'Red', cost: 4, level: '5' },
        { color: 'All', cost: 4, level: 'Ult.' },
      ],
    },
    // different costs: each named with its own
    'ST7-10': {
      digivolveConditions: [
        { color: 'Red', cost: 3, level: '5' },
        { color: 'Blue', cost: 3, level: '5' },
        { color: 'Yellow', cost: 4, level: '4' },
      ],
    },
  });
  await startGame(page);
  for (const id of ['BT1-009', 'ST7-10']) {
    const s = await state(page);
    if (s.hand.some((c) => c.cardId === id)) continue;
    const from = [...s.deck, ...s.security].find((c) => c.cardId === id);
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: from!.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
  }
  const inHand = (id: string) =>
    page.locator(`[data-testid="hand"] > [data-card-id="${id}"]`).first();
  const balls = inHand('BT1-009').getByTestId('hand-evo');
  await expect(balls).toHaveCount(2);
  await expect(balls.nth(0)).toHaveAttribute('data-level', '5');
  await expect(balls.nth(0)).toHaveText('Lv.54');
  await expect(balls.nth(1)).toHaveAttribute('data-level', 'Ult.');
  await expect(balls.nth(1)).toHaveText('Ult.4');

  const line = page.getByTestId('details-digivolve');
  await inHand('BT1-009').hover();
  await expect(line).toHaveText('Digivolve: 4 from 🔴 Lv.5 | ALL 🌈 Ult.');
  await inHand('ST7-10').hover();
  await expect(line).toHaveText('Digivolve: 3 from 🔴 | 🔵 Lv.5 | 4 from 🟡 Lv.4');
});
