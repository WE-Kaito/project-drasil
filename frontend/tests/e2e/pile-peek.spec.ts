import { expect, test, type Locator, type Page } from '@playwright/test';
import { loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * "Look at top card" on the own deck / egg deck (human 2026-11-11, divergence #120): local UI
 * only. Outside compact the top card slides up out of its pile (one card height + 5 px); it
 * toggles to "Stop looking", closes when the pile's top card changes, deck and egg deck
 * independently. Compact: both flat in the own battle area's bottom-right corner (#135). No entry on the
 * opponent's piles. Since human 2026-11-12 (divergence #125) the raised card is draggable like any
 * board card; moving it away ends the look. The opponent's view: `pile-peek-online.spec.ts`.
 */

type Card = { uid: string; cardId: string; faceUp: boolean };
type Dev = Omit<DevGame, 'getState'> & {
  getState: () => ReturnType<DevGame['getState']> & {
    eggDeck: Card[];
    trash: Card[];
    breedingArea: { cards: Card[] } | null;
  };
};

const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.getState());

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.sendAction(a),
    action,
  );

async function pileEntry(page: Page, pile: 'deck' | 'egg-deck', name: string) {
  await page.getByTestId(pile).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: pile === 'deck' ? 'Deck' : 'Egg deck' });
  await menu.getByRole('menuitem', { name, exact: true }).click();
}

/** A mouse drag from `from`'s centre to `to`'s centre (dnd-kit pointer sensor). */
async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 - 10, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}

/** The peeked card's box once its slide has finished. */
async function settledBox(page: Page, testId: string) {
  const el = page.getByTestId(testId);
  await expect(el).toBeVisible();
  await expect.poll(() => el.evaluate((e) => e.getAnimations().length)).toBe(0);
  return (await el.boundingBox())!;
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('deck: look at the top card above the pile, stop looking, closes after a draw', async ({
    page,
  }) => {
    const top = (await state(page)).deck[0]!;
    await pileEntry(page, 'deck', 'Look at top card');
    const peek = page.getByTestId('deck-peek');
    await expect(peek).toHaveAttribute('data-uid', top.uid);
    await expect(peek).toHaveAttribute('data-card-id', top.cardId);
    await expect(peek.locator('img')).toHaveAttribute('data-face-up', 'true');
    // right above the deck: same column, bottom edge 5 px above the pile card's top edge
    const deck = (await page.getByTestId('deck').boundingBox())!;
    const box = await settledBox(page, 'deck-peek');
    expect(Math.abs(box.x - deck.x)).toBeLessThan(2);
    expect(Math.abs(box.height - deck.height)).toBeLessThan(2);
    expect(Math.abs(deck.y - (box.y + box.height) - 5)).toBeLessThan(2);
    // a board card: draggable (divergence #125)
    await expect(peek.locator('[aria-roledescription="draggable"]')).toHaveCount(1);

    // the entry toggles
    await pileEntry(page, 'deck', 'Stop looking');
    await expect(peek).toHaveCount(0);

    // a draw changes the top card: closed
    await pileEntry(page, 'deck', 'Look at top card');
    await expect(peek).toBeVisible();
    await send(page, { type: 'draw', seat: 0 });
    await expect(page.getByTestId('deck-count')).toHaveText(
      String((await state(page)).deck.length),
    );
    await expect(peek).toHaveCount(0);
    await page.getByTestId('deck').click({ button: 'right' });
    await expect(
      page.getByRole('menu', { name: 'Deck' }).getByRole('menuitem', { name: 'Look at top card' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    // a shuffle closes it as well; a card put under the deck does not
    await pileEntry(page, 'deck', 'Look at top card');
    const hand = (await state(page)).hand[0]!;
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: hand.uid,
      to: { kind: 'pile', zone: 'deck', position: 'bottom' },
    });
    await expect.poll(async () => (await state(page)).deck.at(-1)?.uid).toBe(hand.uid);
    await expect(peek).toBeVisible();
    await send(page, { type: 'shuffle', seat: 0, zone: 'deck' });
    await expect(peek).toHaveCount(0);
  });

  test('egg deck: independent of the deck, closes on hatch; no entry on opponent piles', async ({
    page,
  }) => {
    const s = await state(page);
    await pileEntry(page, 'deck', 'Look at top card');
    await pileEntry(page, 'egg-deck', 'Look at top card');
    await expect(page.getByTestId('deck-peek')).toHaveAttribute('data-uid', s.deck[0]!.uid);
    const egg = page.getByTestId('eggDeck-peek');
    await expect(egg).toHaveAttribute('data-uid', s.eggDeck[0]!.uid);
    await expect(egg).toHaveAttribute('data-card-id', s.eggDeck[0]!.cardId);
    const pile = (await page.getByTestId('egg-deck').boundingBox())!;
    const box = await settledBox(page, 'eggDeck-peek');
    expect(Math.abs(box.x - pile.x)).toBeLessThan(2);
    expect(Math.abs(pile.y - (box.y + box.height) - 5)).toBeLessThan(2);

    // the egg deck's own menu has only this entry
    await page.getByTestId('egg-deck').click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Egg deck' }).getByRole('menuitem')).toHaveText([
      'Stop looking',
    ]);
    await page.keyboard.press('Escape');

    // hatching takes the top egg: the egg look closes, the deck look stays
    await page.getByTestId('egg-deck').click();
    await expect(egg).toHaveCount(0);
    await expect(page.getByTestId('deck-peek')).toBeVisible();

    // opponent piles: no look entry
    await page.getByTestId('opp-deck').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Look at top card' })).toHaveCount(0);
  });
});

test.describe('drag from the look (divergence #125)', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('the raised deck card drags like a board card: into the trash, the look ends', async ({
    page,
  }) => {
    const top = (await state(page)).deck[0]!;
    await pileEntry(page, 'deck', 'Look at top card');
    const peek = page.getByTestId('deck-peek');
    await settledBox(page, 'deck-peek');
    await drag(page, peek, page.getByTestId('trash'));
    await expect.poll(async () => (await state(page)).trash.at(-1)?.uid).toBe(top.uid);
    expect((await state(page)).deck[0]?.uid).not.toBe(top.uid);
    await expect(peek).toHaveCount(0);
    // the deck menu offers a new look again
    await page.getByTestId('deck').click({ button: 'right' });
    await expect(
      page.getByRole('menu', { name: 'Deck' }).getByRole('menuitem', { name: 'Look at top card' }),
    ).toBeVisible();
  });

  test('the raised egg card drags into the breeding area; a drop back on its pile stops looking', async ({
    page,
  }) => {
    const egg = (await state(page)).eggDeck[0]!;
    await pileEntry(page, 'egg-deck', 'Look at top card');
    const peek = page.getByTestId('eggDeck-peek');
    await settledBox(page, 'eggDeck-peek');
    // released over its own pile (human 2026-11-12): the same as "Stop looking" — the look ends,
    // the card stays on top, the menu offers a new look
    await drag(page, peek, page.getByTestId('egg-deck'));
    await expect(peek).toHaveCount(0);
    expect((await state(page)).eggDeck[0]!.uid).toBe(egg.uid);
    await pileEntry(page, 'egg-deck', 'Look at top card');
    await settledBox(page, 'eggDeck-peek');
    await drag(page, peek, page.getByTestId('breeding-area'));
    await expect.poll(async () => (await state(page)).breedingArea?.cards[0]?.uid).toBe(egg.uid);
    await expect(peek).toHaveCount(0);
  });
});

test('compact 667×375: both peeked cards flat in the battle area bottom-right corner (#135)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await loggedIn(page);
  await startGame(page, 'own');
  const s = await state(page);
  await pileEntry(page, 'egg-deck', 'Look at top card');
  await pileEntry(page, 'deck', 'Look at top card');
  await expect(page.getByTestId('deck-peek')).toHaveAttribute('data-uid', s.deck[0]!.uid);
  await expect(page.getByTestId('eggDeck-peek')).toHaveAttribute('data-uid', s.eggDeck[0]!.uid);
  const egg = await settledBox(page, 'eggDeck-peek');
  const deck = await settledBox(page, 'deck-peek');
  // the battle area's projected box: its bottom edge lies on the pivot line, the widest edge
  const battle = (await page.locator('[data-cell="battle"]').boundingBox())!;
  // its bottom-right corner, next to the piles (the columns swapped, human 2026-11-15, #135)
  const battleRight = battle.x + battle.width;
  expect(battleRight - (egg.x + egg.width)).toBeGreaterThanOrEqual(0);
  expect(battleRight - (egg.x + egg.width)).toBeLessThan(12);
  const bottom = battle.y + battle.height;
  expect(bottom - (egg.y + egg.height)).toBeGreaterThanOrEqual(0);
  expect(bottom - (egg.y + egg.height)).toBeLessThan(12);
  // side by side: deck left, egg deck right like the piles (#135), same baseline, flat (an
  // upright 5:7 card)
  expect(egg.x).toBeGreaterThan(deck.x + deck.width - 1);
  expect(Math.abs(deck.y + deck.height - (egg.y + egg.height))).toBeLessThan(2);
  expect(Math.abs(egg.height / egg.width - 1.4)).toBeLessThan(0.05);
});
