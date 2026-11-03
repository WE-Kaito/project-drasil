import { expect, test, type Locator, type Page } from '@playwright/test';
import { loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Card menus: the move destinations sit under one "Move to…" row (human 2026-11-03). Desktop: a
 * side flyout beside the pane (hover / click / ArrowRight, ArrowLeft / Escape back); touch and
 * compact: the pane drills down into the destinations under a "Back" row.
 */

const handCards = (page: Page) => page.getByTestId('hand').locator(':scope > [data-uid]');
const stacks = (page: Page) => page.getByTestId('battle-row').locator(':scope > [data-stack-id]');
const HAND_MOVES = ['To Deck Top', 'To Deck Bottom', 'To Trash', 'To Security Top (face down)'];

const dev = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

/** The first-level rows (the flyout's rows are excluded). */
const firstLevel = (menu: Locator) => menu.locator('[data-menu-panel] [role="menuitem"]');

async function longPress(page: Page, target: Locator) {
  const b = (await target.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('desktop flyout', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page);
    await expect(handCards(page)).toHaveCount(5);
  });

  test('hand menu: one "Move to…" row; hover opens the destinations beside the pane', async ({
    page,
  }) => {
    await handCards(page).first().click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Hand card' });
    await expect(firstLevel(menu)).toHaveText(['Activate Effect', 'Show Card', 'Move to…']);
    const moveTo = menu.getByRole('menuitem', { name: 'Move to…' });
    await expect(moveTo).toHaveAttribute('aria-haspopup', 'menu');
    await moveTo.hover();
    const sub = page.getByRole('menu', { name: 'Move to…' });
    await expect(sub).toBeVisible();
    await expect(moveTo).toHaveAttribute('aria-expanded', 'true');
    await expect(sub.getByRole('menuitem')).toHaveText(HAND_MOVES);
    await expect(sub).toHaveAttribute('data-placed', 'true');
    // one glass layer per pixel: the flyout never overlaps the parent pane
    const p = (await menu.locator('[data-menu-panel]').boundingBox())!;
    const f = (await sub.boundingBox())!;
    expect(f.x >= p.x + p.width || f.x + f.width <= p.x).toBe(true);
    // inside the viewport
    expect(f.y).toBeGreaterThanOrEqual(0);
    expect(f.y + f.height).toBeLessThanOrEqual(800);
    // hovering another first-level row closes the flyout
    await menu.getByRole('menuitem', { name: 'Activate Effect' }).hover();
    await expect(sub).toBeHidden();
    // click opens it too; choosing a destination closes the whole menu
    await moveTo.click();
    await sub.getByRole('menuitem', { name: 'To Trash' }).click();
    await expect(menu).toBeHidden();
    await expect(page.getByTestId('trash-count')).toHaveText('1');
    await expect(handCards(page)).toHaveCount(4);
  });

  test('keyboard: ArrowRight enters, ArrowLeft / Escape leave, Enter chooses', async ({ page }) => {
    await handCards(page).first().click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Hand card' });
    const moveTo = menu.getByRole('menuitem', { name: 'Move to…' });
    const sub = page.getByRole('menu', { name: 'Move to…' });
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: 'Activate Effect' })).toBeFocused();
    await page.keyboard.press('ArrowUp'); // loops to the last row
    await expect(moveTo).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(sub.getByRole('menuitem', { name: 'To Deck Top' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(sub.getByRole('menuitem', { name: 'To Deck Bottom' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(sub).toBeHidden();
    await expect(moveTo).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(sub).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sub).toBeHidden();
    await expect(menu).toBeVisible();
    await expect(moveTo).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sub.getByRole('menuitem', { name: 'To Deck Top' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(sub.getByRole('menuitem', { name: 'To Trash' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
    await expect(page.getByTestId('trash-count')).toHaveText('1');
  });

  test('near the right edge the flyout opens to the left of the pane', async ({ page }) => {
    // a real MouseEvent: Playwright's dispatchEvent does not build one for `contextmenu`
    await page.evaluate(
      `document.querySelector('[data-testid="hand"] > [data-uid] img').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 1270, clientY: 300 }))`,
    );
    const menu = page.getByRole('menu', { name: 'Hand card' });
    await menu.getByRole('menuitem', { name: 'Move to…' }).hover();
    const sub = page.getByRole('menu', { name: 'Move to…' });
    await expect(sub).toHaveAttribute('data-placed', 'true');
    const p = (await menu.locator('[data-menu-panel]').boundingBox())!;
    const f = (await sub.boundingBox())!;
    expect(f.x + f.width).toBeLessThanOrEqual(p.x);
    expect(f.x).toBeGreaterThanOrEqual(0);
  });

  test('field and security card menus: destinations moved one level down, in order', async ({
    page,
  }) => {
    const s = await dev(page);
    await page.evaluate(
      (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
      { type: 'moveCard', seat: 0, uid: s.hand[0]!.uid, to: { kind: 'newStack' } },
    );
    await stacks(page).first().locator('[data-uid]').first().click({ button: 'right' });
    let menu = page.getByRole('menu', { name: 'Field card' });
    const rows = await firstLevel(menu).allTextContents();
    expect(rows.at(-1)).toBe('Move to…');
    expect(rows.filter((r) => r.startsWith('To '))).toEqual([]);
    await menu.getByRole('menuitem', { name: 'Move to…' }).click();
    await expect(page.getByRole('menu', { name: 'Move to…' }).getByRole('menuitem')).toHaveText([
      'To Hand',
      'To Deck Top',
      'To Deck Bottom',
      'To Trash',
    ]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await page.locator('[data-security-top] [data-uid]').click({ button: 'right' });
    menu = page.getByRole('menu', { name: 'Security card' });
    await expect(firstLevel(menu)).toHaveText(['Reveal', 'Move to…', 'Flip Card']);
    await menu.getByRole('menuitem', { name: 'Move to…' }).click();
    await expect(page.getByRole('menu', { name: 'Move to…' }).getByRole('menuitem')).toHaveText([
      'To Hand',
      'To Battle Area',
      'To Trash',
      'To Security Top',
      'To Security Bottom',
      'To Deck Top',
      'To Deck Bottom',
    ]);
  });
});

test.describe('compact touch drill-down', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    await expect(handCards(page)).toHaveCount(5);
  });

  test('long press → tap "Move to…" replaces the pane; Back returns; a destination closes all', async ({
    page,
  }) => {
    await longPress(page, handCards(page).first());
    const menu = page.getByRole('menu', { name: 'Hand card' });
    await expect(menu).toBeVisible();
    await expect(firstLevel(menu)).toHaveText(['Activate Effect', 'Show Card', 'Move to…']);
    await menu.getByRole('menuitem', { name: 'Move to…' }).tap();
    // same pane, no side flyout
    await expect(page.getByRole('menu', { name: 'Move to…' })).toHaveCount(0);
    await expect(firstLevel(menu)).toHaveText(['Back', ...HAND_MOVES]);
    await menu.getByRole('menuitem', { name: 'Back' }).tap();
    await expect(firstLevel(menu)).toHaveText(['Activate Effect', 'Show Card', 'Move to…']);
    await menu.getByRole('menuitem', { name: 'Move to…' }).tap();
    await menu.getByRole('menuitem', { name: 'To Trash' }).tap();
    await expect(menu).toBeHidden();
    await expect(page.getByTestId('trash-count')).toHaveText('1');
    await expect(handCards(page)).toHaveCount(4);
  });
});
