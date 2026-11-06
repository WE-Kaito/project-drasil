import { expect, test, type Locator, type Page } from '@playwright/test';
import { loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Pile type guard (human 2026-11-06, divergence #95): Digi-Eggs never go into the deck, every
 * other card never into the egg deck. Drag & drop: the wrong pile shows no drop hint and a drop
 * there does nothing. Card menus: an egg's "Move to…" has Egg Deck Top / Bottom in the place of
 * Deck Top / Bottom, every other card only the deck pair. Choose mode: a pile move takes only the
 * selected cards that fit, a pile none of them fits is disabled. A UI rule: the reducer accepts
 * every move. Fixture deck: Guilmon / appmon main deck, Gigimon (ST7-01) eggs.
 */

type C = { uid: string; cardId: string; faceUp: boolean };
type Dev = Omit<DevGame, 'getState'> & {
  getState: () => Omit<ReturnType<DevGame['getState']>, 'deck'> & {
    deck: C[];
    eggDeck: C[];
    trash: C[];
    breedingArea: { id: string; cards: C[] } | null;
  };
};

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => {
    (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.sendAction(a);
  }, action);
const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.getState());

const EGG = 'ST7-01';
const handCards = (page: Page) => page.getByTestId('hand').locator(':scope > [data-uid]');
const handCard = (page: Page, uid: string) =>
  page.locator(`[data-testid="hand"] > [data-uid="${uid}"]`);
/** The drop zones: the pile buttons sit inside their top zones; the bottom zones carry the id. */
const zones = (page: Page) => ({
  deckTop: page.getByTestId('deck').locator('xpath=..'),
  deckBottom: page.getByTestId('deck-bottom'),
  eggTop: page.getByTestId('egg-deck').locator('xpath=..'),
  eggBottom: page.getByTestId('eggDeck-bottom'),
});

const toPile = (zone: string) => ({ kind: 'pile', zone, position: 'top' });

/** Moves `uid` to the hand (dev hook). */
const intoHand = (page: Page, uid: string) =>
  send(page, { type: 'moveCard', seat: 0, uid, to: toPile('hand') });

/**
 * Drags `from` over `zone` (at `at`, relative to the zone box), reads the zone's `data-drop`
 * while the pointer is there, then drops. Returns the hint state seen during the drag.
 */
async function dragOver(page: Page, from: Locator, zone: Locator, at?: { x: number; y: number }) {
  const a = (await from.boundingBox())!;
  const b = (await zone.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 - 10, { steps: 4 });
  await page.mouse.move(b.x + (at?.x ?? b.width / 2), b.y + (at?.y ?? b.height / 2), {
    steps: 12,
  });
  const hint = await zone.getAttribute('data-drop');
  await page.mouse.up();
  await page.waitForTimeout(80);
  return hint;
}

async function moveToItems(page: Page, card: Locator, menuName: string) {
  await card.click({ button: 'right' });
  await page
    .getByRole('menu', { name: menuName })
    .getByRole('menuitem', { name: 'Move to…' })
    .click();
  const items = page.getByRole('menu', { name: 'Move to…' }).getByRole('menuitem');
  await expect(items.first()).toBeVisible();
  return items.allTextContents();
}

test.describe('pile type guard', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('drag: a non-egg is not accepted by the egg deck, an egg not by the deck; valid drops still work', async ({
    page,
  }) => {
    const z = zones(page);
    const s0 = await state(page);
    const card = s0.hand[0]!;
    expect(card.cardId).not.toBe(EGG);
    const eggs = s0.eggDeck.length;
    const deck = s0.deck.length;

    // non-egg → egg deck top and bottom: no hint, nothing happens
    expect(await dragOver(page, handCard(page, card.uid), z.eggTop, { x: 15, y: 10 })).toBe('idle');
    expect(await dragOver(page, handCard(page, card.uid), z.eggBottom)).toBe('idle');
    await expect(page.getByTestId('eggDeck-count')).toHaveText(String(eggs));
    expect((await state(page)).hand.map((c) => c.uid)).toContain(card.uid);

    // egg (hatched into the breeding area) → deck top and bottom: no hint, nothing happens
    await page.getByTestId('egg-deck').click();
    await expect.poll(async () => (await state(page)).breedingArea?.cards.length ?? 0).toBe(1);
    const egg = (await state(page)).breedingArea!.cards[0]!;
    expect(egg.cardId).toBe(EGG);
    const bred = () => page.getByTestId('breeding-area').locator(`[data-uid="${egg.uid}"]`);
    expect(await dragOver(page, bred(), z.deckTop, { x: 15, y: 10 })).toBe('idle');
    expect(await dragOver(page, bred(), z.deckBottom)).toBe('idle');
    await expect(page.getByTestId('deck-count')).toHaveText(String(deck));
    expect((await state(page)).breedingArea?.cards[0]?.uid).toBe(egg.uid);

    // valid: the egg back onto the egg deck (hint "over"), the non-egg onto the deck bottom
    expect(await dragOver(page, bred(), z.eggTop, { x: 15, y: 10 })).toBe('over');
    await expect(page.getByTestId('eggDeck-count')).toHaveText(String(eggs));
    expect((await state(page)).eggDeck[0]!.uid).toBe(egg.uid);
    expect(await dragOver(page, handCard(page, card.uid), z.deckBottom)).toBe('over');
    await expect(page.getByTestId('deck-count')).toHaveText(String(deck + 1));
    expect((await state(page)).deck.at(-1)!.uid).toBe(card.uid);

    // an egg from the hand: the egg deck bottom takes it, the deck still does not
    const egg2 = (await state(page)).eggDeck[1]!;
    await intoHand(page, egg2.uid);
    await expect(handCard(page, egg2.uid)).toBeVisible();
    expect(await dragOver(page, handCard(page, egg2.uid), z.deckTop, { x: 15, y: 10 })).toBe(
      'idle',
    );
    expect((await state(page)).hand.map((c) => c.uid)).toContain(egg2.uid);
    expect(await dragOver(page, handCard(page, egg2.uid), z.eggBottom)).toBe('over');
    expect((await state(page)).eggDeck.at(-1)!.uid).toBe(egg2.uid);
  });

  test('menus: eggs get Egg Deck Top / Bottom in the place of Deck Top / Bottom, other cards only the deck pair', async ({
    page,
  }) => {
    const deckPair = ['To Deck Top', 'To Deck Bottom'];
    const eggPair = ['To Egg Deck Top', 'To Egg Deck Bottom'];
    const s0 = await state(page);
    // non-egg hand card
    expect(await moveToItems(page, handCard(page, s0.hand[0]!.uid), 'Hand card')).toEqual([
      'To Battle Area',
      ...deckPair,
      'To Security Top',
      'To Security Bottom',
      'To Trash',
    ]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // egg in the hand
    const handEgg = s0.eggDeck[0]!;
    await intoHand(page, handEgg.uid);
    expect(await moveToItems(page, handCard(page, handEgg.uid), 'Hand card')).toEqual([
      'To Battle Area',
      ...eggPair,
      'To Security Top',
      'To Security Bottom',
      'To Trash',
    ]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // egg in the breeding area (field card menu): moving it to the egg deck bottom works
    await page.getByTestId('egg-deck').click();
    await expect.poll(async () => (await state(page)).breedingArea?.cards.length ?? 0).toBe(1);
    const bred = (await state(page)).breedingArea!.cards[0]!;
    const items = await moveToItems(
      page,
      page.getByTestId('breeding-area').locator(`[data-uid="${bred.uid}"]`),
      'Field card',
    );
    expect(items).toEqual(expect.arrayContaining(eggPair));
    expect(items).not.toEqual(expect.arrayContaining(['To Deck Top']));
    expect(items).not.toContain('To Deck Bottom');
    await page.getByRole('menu', { name: 'Move to…' }).getByText('To Egg Deck Bottom').click();
    await expect.poll(async () => (await state(page)).eggDeck.at(-1)?.uid).toBe(bred.uid);

    // egg revealed / in security: the same egg pair, no deck pair
    const secEgg = (await state(page)).eggDeck[0]!;
    await send(page, { type: 'moveCard', seat: 0, uid: secEgg.uid, to: toPile('security') });
    await page.locator(`[data-security-top] [data-uid="${secEgg.uid}"]`).click({ button: 'right' });
    await page
      .getByRole('menu', { name: 'Security card' })
      .getByRole('menuitem', { name: 'Move to…' })
      .click();
    const secItems = await page
      .getByRole('menu', { name: 'Move to…' })
      .getByRole('menuitem')
      .allTextContents();
    expect(secItems).toEqual(expect.arrayContaining(eggPair));
    expect(secItems).not.toContain('To Deck Top');
    expect(secItems).not.toContain('To Deck Bottom');
  });

  test('choose mode: a pile move takes only the fitting cards; a pile no selected card fits is disabled', async ({
    page,
  }) => {
    const s0 = await state(page);
    const [a, b] = s0.hand;
    const egg = s0.eggDeck[0]!;
    // trash [a, egg, b]
    for (const uid of [a!.uid, egg.uid, b!.uid])
      await send(page, { type: 'moveCard', seat: 0, uid, to: toPile('trash') });
    await expect(page.getByTestId('trash-count')).toHaveText('3');
    const deck = s0.deck.length;
    const eggs = s0.eggDeck.length - 1;

    await page.getByTestId('trash').click();
    await page.getByRole('button', { name: 'Move cards…' }).click();
    await page.getByRole('button', { name: 'Select All' }).click();
    const bar = page.getByRole('toolbar', { name: 'Actions for the selected cards' });
    // mixed selection: every pile button enabled
    for (const name of ['To Deck Top', 'To Deck Bottom', 'To Egg Deck Top', 'To Egg Deck Bottom'])
      await expect(bar.getByRole('button', { name })).toBeEnabled();
    // To Deck Top moves only the two non-eggs; the egg stays in the trash
    await bar.getByRole('button', { name: 'To Deck Top' }).click();
    await expect(page.getByTestId('deck-count')).toHaveText(String(deck + 2));
    const s1 = await state(page);
    expect(s1.trash.map((c) => c.uid)).toEqual([egg.uid]);
    expect(
      s1.deck
        .slice(0, 2)
        .map((c) => c.uid)
        .sort(),
    ).toEqual([a!.uid, b!.uid].sort());

    // only the egg selected: the deck buttons are disabled with a reason, the egg deck works
    await page.getByTestId('trash').click();
    await page.getByRole('button', { name: 'Move cards…' }).click();
    await page.getByRole('button', { name: 'Select All' }).click();
    for (const name of ['To Deck Top', 'To Deck Bottom']) {
      const button = bar.getByRole('button', { name });
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute('title', 'Digi-Eggs cannot go into the deck');
    }
    await bar.getByRole('button', { name: 'To Egg Deck Bottom' }).click();
    await expect(page.getByTestId('eggDeck-count')).toHaveText(String(eggs + 1));
    expect((await state(page)).eggDeck.at(-1)!.uid).toBe(egg.uid);

    // only non-eggs selected (Show Stack of the hand): the egg deck buttons are disabled
    await handCards(page).first().click({ button: 'right' });
    await page.getByRole('menu', { name: 'Hand card' }).getByText('Show Stack').click();
    await page.getByRole('button', { name: 'Move cards…' }).click();
    await page.getByRole('button', { name: 'Select All' }).click();
    for (const name of ['To Egg Deck Top', 'To Egg Deck Bottom']) {
      const button = bar.getByRole('button', { name });
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute('title', 'Only Digi-Eggs can go into the egg deck');
    }
    await expect(bar.getByRole('button', { name: 'To Deck Top' })).toBeEnabled();
  });
});
