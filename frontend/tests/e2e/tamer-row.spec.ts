import { expect, test, type Page } from '@playwright/test';
import { APPMON, SHOTS, loggedIn, startGame, withCards, type DevGame } from './gameFixtures';

/*
 * Experimental battle row layout (human 2026-12-25, divergence #156): a stack with a Tamer on top
 * stands at the row's right end, whatever its place in the state's order, against the field's
 * right edge (as if the row filled the field's width); the other stacks stay exactly in the
 * field's centre, as without tamers, and only move left when the room runs out. Every stack
 * keeps standing on the row's bottom padding (a first version raised the others; dropped).
 */
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );
const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

interface Row {
  padB: number;
  /** The row's content box: left and right edge (inside the padding), and the column gap. */
  inner: [number, number];
  gap: number;
  stacks: {
    id: string;
    tamer: boolean;
    left: number;
    right: number;
    raise: number;
    fits: boolean;
  }[];
}

/** The row's stacks in DOM (= state) order with their layout (page-side: no DOM lib). */
const row = (page: Page) =>
  page.evaluate<Row>(`(() => {
    const el = document.querySelector('[data-testid="battle-row"]');
    const cell = document.querySelector('[data-testid="battle-area"]');
    return {
      padB: parseFloat(getComputedStyle(el).paddingBottom),
      inner: [parseFloat(getComputedStyle(el).paddingLeft), el.clientWidth - parseFloat(getComputedStyle(el).paddingRight)],
      gap: parseFloat(getComputedStyle(el).columnGap),
      stacks: [...el.querySelectorAll(':scope > [data-stack-id]')].map((s) => ({
        id: s.getAttribute('data-stack-id'),
        tamer: s.getAttribute('data-tamer') === 'true',
        left: s.offsetLeft,
        right: s.offsetLeft + s.offsetWidth,
        // the stack's distance above the row's padding edge
        raise: Math.round((el.clientHeight - parseFloat(getComputedStyle(el).paddingBottom) - s.offsetTop - s.offsetHeight) * 10) / 10,
        fits: s.offsetTop >= 0 && s.offsetTop + s.offsetHeight <= cell.clientHeight,
      })),
    };
  })()`);

async function play(page: Page, cardId: string) {
  const s = await state(page);
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: s.deck.find((c) => c.cardId === cardId)!.uid,
    to: { kind: 'newStack' },
    faceUp: true,
  });
}

for (const [w, h] of [
  [1440, 900],
  [844, 390],
] as const) {
  test(`battle row ${w}×${h}: tamers stand against the right edge, the others stay centred`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await withCards(page, { [APPMON]: { cardType: 'Tamer', name: 'Tamer X', level: null } });
    await startGame(page, 'own');
    const stacks = page.getByTestId('battle-row').locator('[data-stack-id]');
    const centreOf = (r: Row, from: number, to: number) =>
      (r.stacks[from]!.left + r.stacks[to]!.right) / 2 - (r.inner[0] + r.inner[1]) / 2;

    // without a tamer: two Digimon in the field's centre
    await play(page, 'BT1-009');
    await play(page, 'BT1-009');
    await expect(stacks).toHaveCount(2);
    const plain = await row(page);
    expect(plain.stacks.map((s) => s.tamer)).toEqual([false, false]);
    expect(Math.abs(centreOf(plain, 0, 1))).toBeLessThanOrEqual(1);

    // one tamer: it stands against the right edge, the two Digimon stay where they were
    await play(page, APPMON);
    await expect(stacks).toHaveCount(3);
    const one = await row(page);
    expect(Math.abs(one.stacks[2]!.right - one.inner[1])).toBeLessThanOrEqual(1);
    for (const i of [0, 1])
      expect(Math.abs(one.stacks[i]!.left - plain.stacks[i]!.left)).toBeLessThanOrEqual(1);

    // a second tamer, then two more Digimon — state order: D, D, T, T, D, D
    await play(page, APPMON);
    await expect(stacks).toHaveCount(4);
    const two = await row(page);
    // the tamers side by side against the right edge, in their order; the Digimon still centred
    expect(Math.abs(two.stacks[3]!.right - two.inner[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(two.stacks[3]!.left - two.stacks[2]!.right - two.gap)).toBeLessThanOrEqual(1);
    expect(Math.abs(centreOf(two, 0, 1))).toBeLessThanOrEqual(1);

    await play(page, 'BT1-009');
    await play(page, 'BT1-009');
    await expect(stacks).toHaveCount(6);
    const r = await row(page);
    expect(r.stacks.map((s) => s.tamer)).toEqual([false, false, true, true, false, false]);
    // the state keeps its order (the layout only sorts the view)
    const ids = r.stacks.map((s) => s.id);
    expect((await state(page)).battleArea.map((s) => s.id)).toEqual(ids);
    // on screen: the four Digimon left in their order, a gap apart, then the two tamers
    const onScreen = [...r.stacks].sort((a, b) => a.left - b.left);
    expect(onScreen.map((s) => s.id)).toEqual([ids[0], ids[1], ids[4], ids[5], ids[2], ids[3]]);
    for (let i = 1; i < 4; i++)
      expect(Math.abs(onScreen[i]!.left - onScreen[i - 1]!.right - r.gap)).toBeLessThanOrEqual(1);
    expect(Math.abs(onScreen[5]!.right - r.inner[1])).toBeLessThanOrEqual(1);
    // the room for a centred group has run out here: it has moved left, never right
    const off = (onScreen[0]!.left + onScreen[3]!.right) / 2 - (r.inner[0] + r.inner[1]) / 2;
    expect(off).toBeLessThanOrEqual(1);
    expect(onScreen[4]!.left - onScreen[3]!.right).toBeGreaterThanOrEqual(r.gap - 1);
    // nobody stands higher than the others: all on the row's bottom padding
    for (const s of r.stacks) {
      expect(Math.abs(s.raise)).toBeLessThanOrEqual(0.6);
      expect(s.fits).toBe(true);
    }

    await page.mouse.move(1, 1);
    await page.waitForTimeout(300);
    await page.getByTestId('battle-area').screenshot({ path: `${SHOTS}/tamer-row-${w}.png` });

    // a crowded row: nothing overlaps or leaves the field, the tamers stay rightmost
    for (let i = 0; i < 10; i++) await play(page, 'BT1-009');
    await expect(stacks).toHaveCount(16);
    const full = await row(page);
    const sorted = [...full.stacks].sort((a, b) => a.left - b.left);
    expect(sorted.slice(-2).map((x) => x.tamer)).toEqual([true, true]);
    expect(sorted[0]!.left).toBeGreaterThanOrEqual(full.inner[0] - 1);
    expect(sorted.at(-1)!.right).toBeLessThanOrEqual(full.inner[1] + 1);
    for (let i = 1; i < sorted.length; i++)
      expect(sorted[i]!.left).toBeGreaterThanOrEqual(sorted[i - 1]!.right - 0.5);
    await page.getByTestId('battle-area').screenshot({ path: `${SHOTS}/tamer-row-${w}-full.png` });
  });
}
