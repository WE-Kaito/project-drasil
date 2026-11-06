import { expect, test, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Choose mode of the card-list dialogs (human 2026-10-29, ADR-052, divergence #77): "Move cards…"
 * turns taps into selection toggles with numbered badges; the footer bar applies one batch action
 * to every selected card (one log line) and closes the dialog; Escape leaves choose mode before
 * closing. The bar buttons show the target word before the icon; the per-card menu in these
 * dialogs keeps only the non-move actions.
 */

type Uid = { uid: string; faceUp: boolean };
type Dev = Omit<DevGame, 'getState'> & {
  getState: () => Omit<ReturnType<DevGame['getState']>, 'battleArea' | 'deck'> & {
    trash: Uid[];
    battleArea: { id: string; cards: Uid[] }[];
    deck: Uid[];
  };
};

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => {
    (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.sendAction(a);
  }, action);
const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.getState());

const trashList = (page: Page) => page.getByTestId('trash-list').locator('li button');
const toolbar = (page: Page) =>
  page.getByRole('toolbar', { name: 'Actions for the selected cards' });
const selectButton = (page: Page) => page.getByRole('button', { name: 'Move cards…' });
const count = (page: Page) => page.getByTestId('card-list-count');
async function reopenStack(page: Page, stackId: string, uid: string) {
  await page.locator(`[data-stack-id="${stackId}"] [data-uid="${uid}"]`).click({ button: 'right' });
  await page.getByRole('menu', { name: 'Field card' }).getByText('Show Stack').click();
}

/** The first three hand cards into the trash (one by one): trash [a, b, c], the dialog shows c, b, a. */
async function seedTrash(page: Page) {
  const [a, b, c] = (await state(page)).hand;
  for (const card of [a!, b!, c!])
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: card.uid,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
  await expect(page.getByTestId('trash-count')).toHaveText('3');
  return [a!.uid, b!.uid, c!.uid] as const;
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('trash: select two, To Deck Top → first selected on top, one log line, dialog closed', async ({
    page,
  }) => {
    const [a, , c] = await seedTrash(page);
    await page.getByTestId('trash').click();
    await expect(trashList(page)).toHaveCount(3);
    await selectButton(page).click();
    await expect(count(page)).toHaveText('(0 selected)');
    await expect(toolbar(page).getByRole('button', { name: 'To Deck Top' })).toBeDisabled();
    // display order is c, b, a: select a first, then c
    await trashList(page).nth(2).click();
    await trashList(page).nth(0).click();
    await expect(count(page)).toHaveText('(2 selected)');
    await expect(trashList(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(trashList(page).nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('choose-badge').nth(2)).toHaveText('1');
    await expect(page.getByTestId('choose-badge').nth(0)).toHaveText('2');
    await page.screenshot({ path: `${SHOTS}/choose-desktop.png` });
    await expect(page.getByRole('menu')).toHaveCount(0);

    const logBefore = (await state(page)).log.length;
    await toolbar(page).getByRole('button', { name: 'To Deck Top' }).click();
    await expect(page.getByTestId('trash-count')).toHaveText('1');
    const s = await state(page);
    expect(s.deck.slice(0, 2).map((x) => x.uid)).toEqual([a, c]);
    expect(s.log.length).toBe(logBefore + 1);
    expect(s.log.at(-1)!.entry.kind).toBe('moveMany');
    await expect(page.locator('[data-testid="log-entry"][data-kind="moveMany"]')).toContainText(
      'Trash ➟ Deck',
    );
    // the dialog closed; reopened it is out of choose mode: a click selects the card for the
    // details column (no menu), a right-click opens the card menu (as on the board)
    await expect(page.getByTestId('trash-list')).toHaveCount(0);
    await page.getByTestId('trash').click();
    await expect(trashList(page)).toHaveCount(1);
    await expect(selectButton(page)).toBeVisible();
    await expect(page.getByTestId('choose-badge')).toHaveCount(0);
    const name = (await trashList(page).first().getAttribute('aria-label'))!;
    await trashList(page).first().click();
    await expect(page.getByRole('menu', { name: 'Card actions' })).toHaveCount(0);
    await expect(
      page.getByRole('complementary', { name: 'Card details' }).getByRole('img', { name }),
    ).toBeVisible();
    await trashList(page).first().click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Card actions' }).getByRole('menuitem')).toHaveText(
      ['Activate Effect', 'Target Card'],
    );
  });

  test('Escape leaves choose mode first, then closes; Select All / To Hand', async ({ page }) => {
    const ids = await seedTrash(page);
    const hand = (await state(page)).hand.length;
    await page.getByTestId('trash').click();
    await selectButton(page).click();
    await trashList(page).first().click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('trash-list')).toBeVisible();
    await expect(selectButton(page)).toBeVisible();
    await expect(page.getByTestId('choose-badge')).toHaveCount(0);

    await selectButton(page).click();
    await page.getByRole('button', { name: 'Select All' }).click();
    await expect(count(page)).toHaveText('(3 selected)');
    await page.getByRole('button', { name: 'Select None' }).click();
    await expect(count(page)).toHaveText('(0 selected)');
    await page.getByRole('button', { name: 'Select All' }).click();
    await toolbar(page).getByRole('button', { name: 'To Hand' }).click();
    await expect(page.getByTestId('trash-count')).toHaveText('0');
    const s = await state(page);
    expect(s.hand).toHaveLength(hand + 3);
    // Select All keeps display order: c, b, a
    expect(s.hand.slice(-3).map((x) => x.uid)).toEqual([ids[2], ids[1], ids[0]]);
    await expect(page.getByTestId('trash-list')).toHaveCount(0);
  });

  test('stack dialog: no batch Flip; To Deck Bottom empties the stack and closes', async ({
    page,
  }) => {
    const [a, b] = (await state(page)).hand;
    await send(page, { type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } });
    const stackId = (await state(page)).battleArea[0]!.id;
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: b!.uid,
      to: { kind: 'stack', stackId, position: 'top' },
    });
    await page.locator(`[data-stack-id="${stackId}"] [data-uid="${b!.uid}"]`).click({
      button: 'right',
    });
    // the board menu has Target Card again (human 2026-11-05, divergence #92)
    await expect(page.getByRole('menu', { name: 'Field card' })).toContainText('Target Card');
    await page.getByRole('menu', { name: 'Field card' }).getByText('Show Stack').click();
    const list = page.getByTestId('stack-list').locator('li button');
    await expect(list).toHaveCount(2);

    // every card in the dialog (top and under): Activate Effect, Target Card, Flip Card
    const dialogMenu = page.getByRole('menu', { name: 'Card actions' }).getByRole('menuitem');
    await list.nth(1).click({ button: 'right' });
    await expect(dialogMenu).toHaveText(['Activate Effect', 'Target Card', 'Flip Card']);
    await page.keyboard.press('Escape');
    if ((await page.getByTestId('stack-list').count()) === 0)
      await reopenStack(page, stackId, b!.uid);
    await list.first().click({ button: 'right' });
    await expect(dialogMenu).toHaveText(['Activate Effect', 'Target Card', 'Flip Card']);
    // Target Card: the stack glows red (3.5 s target highlight), the log says TARGETED
    await dialogMenu.filter({ hasText: 'Target Card' }).click();
    await expect(page.locator(`[data-stack-id="${stackId}"]`)).toHaveAttribute(
      'data-highlight',
      'target',
    );
    expect((await state(page)).log.at(-1)!.entry.kind).toBe('highlight');
    await expect(
      page.locator('[data-testid="log-entry"][data-kind="highlight"]').last(),
    ).toContainText('TARGETED');
    await expect(page.locator(`[data-stack-id="${stackId}"]`)).not.toHaveAttribute(
      'data-highlight',
      /.*/,
      { timeout: 6000 },
    );
    // Human 2026-11-03: flipping is a single-card action only (the per-card menu above)
    await selectButton(page).click();
    await page.getByRole('button', { name: 'Select All' }).click();
    await expect(toolbar(page).getByRole('button')).toHaveText([
      'Hand',
      'Deck',
      'Deck',
      'Egg',
      'Egg',
      'SS',
      'SS',
      'Trash',
    ]);
    await expect(toolbar(page).getByRole('button', { name: 'Flip Card' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Select None' }).click();

    const deck = (await state(page)).deck.length;
    await list.nth(1).click();
    await list.nth(0).click();
    await toolbar(page).getByRole('button', { name: 'To Deck Bottom' }).click();
    await expect(page.getByTestId('stack-list')).toHaveCount(0);
    const s = await state(page);
    expect(s.battleArea).toHaveLength(0);
    expect(s.deck).toHaveLength(deck + 2);
    // bottom block in selection order: a (list index 1) above b
    expect(s.deck.slice(-2).map((x) => x.uid)).toEqual([a!.uid, b!.uid]);
  });

  test('trash → security top: face down, first selected on top, one line', async ({ page }) => {
    const [a, , c] = await seedTrash(page);
    const before = (await state(page)).security.length;
    await page.getByTestId('trash').click();
    await selectButton(page).click();
    await trashList(page).nth(2).click();
    await trashList(page).nth(0).click();
    await toolbar(page).getByRole('button', { name: 'To Security Top' }).click();
    await expect(page.getByTestId('trash-list')).toHaveCount(0);
    const s = (await state(page)) as unknown as { security: Uid[] };
    expect(s.security).toHaveLength(before + 2);
    expect(s.security.slice(0, 2).map((x) => x.uid)).toEqual([a, c]);
    expect(s.security.slice(0, 2).every((x) => !x.faceUp)).toBe(true);
  });
});

test.describe('compact touch 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('"Move cards…", taps toggle, the bar applies and closes', async ({ page }) => {
    await seedTrash(page);
    const hand = (await state(page)).hand.length;
    await page.getByTestId('trash').tap();
    await expect(trashList(page)).toHaveCount(3);
    await selectButton(page).tap();
    await trashList(page).nth(1).tap();
    await trashList(page).nth(0).tap();
    await expect(count(page)).toHaveText('(2 selected)');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/choose-compact.png` });
    const toHand = toolbar(page).getByRole('button', { name: 'To Hand' });
    await expect(toHand).toHaveText('Hand');
    await toHand.tap();
    await expect(page.getByTestId('trash-count')).toHaveText('1');
    await expect(page.getByTestId('trash-list')).toHaveCount(0);
    expect((await state(page)).hand).toHaveLength(hand + 2);
  });

  test('a tap outside choose mode shows the details; a long press opens the reduced card menu', async ({
    page,
  }) => {
    await seedTrash(page);
    await page.getByTestId('trash').tap();
    // a tap selects the card: the board's card details dialog opens, no card menu
    await trashList(page).first().tap();
    await expect(page.getByTestId('dialog-details-box')).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByTestId('dialog-details-box').press('Escape');
    await expect(page.getByTestId('dialog-details-box')).toHaveCount(0);
    await expect(trashList(page)).toHaveCount(3);
    // a long press (500 ms, finger still) opens the card menu
    const b = (await trashList(page).first().boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('menu', { name: 'Card actions' }).getByRole('menuitem')).toHaveText(
      ['Activate Effect', 'Target Card'],
    );
    await expect(page.getByTestId('choose-badge')).toHaveCount(0);
    // Target Card on a trash card: the trash pile glows (the card has no board element of its own)
    await page.getByRole('menu', { name: 'Card actions' }).getByText('Target Card').tap();
    await expect(page.locator('.trash-pile')).toHaveAttribute('data-highlight', 'target');
  });
});

/** Target word before the icon on every viewport; the bar stays one row without page scroll. */
for (const [w, h] of [
  [600, 960],
  [667, 375],
  [1366, 768],
] as const)
  test.describe(`action bar ${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test.beforeEach(async ({ page }) => {
      await loggedIn(page);
      await startGame(page, 'own');
    });

    const fitsOneRow = async (page: Page, labels: string[]) => {
      const buttons = toolbar(page).getByRole('button');
      await expect(buttons).toHaveText(labels);
      const boxes = await Promise.all(
        (await buttons.all()).map(async (b) => (await b.boundingBox())!),
      );
      for (const b of boxes) {
        expect(Math.round(b.y)).toBe(Math.round(boxes[0]!.y));
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(w);
      }
      expect(
        await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth'),
      ).toBe(true);
    };

    test('trash and stack bars', async ({ page }) => {
      await seedTrash(page);
      await page.getByTestId('trash').click();
      await selectButton(page).click();
      await fitsOneRow(page, ['Hand', 'BA', 'Deck', 'Deck', 'Egg', 'Egg', 'SS', 'SS']);
      await expect(toolbar(page).getByRole('button', { name: 'To Deck Top' })).toHaveText('Deck');
      await expect(toolbar(page).getByRole('button', { name: 'To Deck Bottom' })).toHaveText(
        'Deck',
      );
      await expect(toolbar(page).getByRole('button', { name: 'To Battle Area' })).toHaveText('BA');
      await expect(toolbar(page).getByRole('button', { name: 'To Security Top' })).toHaveText('SS');
      await expect(toolbar(page).getByRole('button', { name: 'To Security Bottom' })).toHaveText(
        'SS',
      );
      await page.screenshot({ path: `${SHOTS}/choose-bar-trash-${w}x${h}.png` });
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');

      const [a] = (await state(page)).hand;
      await send(page, { type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } });
      const stackId = (await state(page)).battleArea[0]!.id;
      await page.locator(`[data-stack-id="${stackId}"] [data-uid="${a!.uid}"]`).click({
        button: 'right',
      });
      await page.getByRole('menu', { name: 'Field card' }).getByText('Show Stack').click();
      await selectButton(page).click();
      await fitsOneRow(page, ['Hand', 'Deck', 'Deck', 'Egg', 'Egg', 'SS', 'SS', 'Trash']);
      await expect(toolbar(page).getByRole('button', { name: 'Flip Card' })).toHaveCount(0);
      await page.screenshot({ path: `${SHOTS}/choose-bar-stack-${w}x${h}.png` });
    });
  });
