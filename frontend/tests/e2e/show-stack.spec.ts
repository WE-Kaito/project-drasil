import { applyAction, indexCards, resolveCard, type Action, type GameState } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import { CARDS, FIXTURE_DECK, loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * "Show Stack" on own hand and security cards (and the security pile), human 2026-11-05,
 * divergence #90: the zone in the card-list dialog, board order, the stack dialog's card menu and
 * choose mode. Hand faces shown to the owner; security face down unless face up / "Look at stack".
 * No Show Stack on the opponent's cards (their menu is Target Card only, #92), no menus for
 * spectators (as before).
 */

type Uid = { uid: string; cardId: string; faceUp: boolean };
type Dev = Omit<DevGame, 'getState'> & {
  getState: () => Omit<ReturnType<DevGame['getState']>, 'security'> & {
    security: Uid[];
    trash: Uid[];
  };
};

const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.getState());

const handCards = (page: Page) => page.getByTestId('hand').locator(':scope > [data-uid]');
const firstLevel = (page: Page, name: string) =>
  page.getByRole('menu', { name }).locator('[data-menu-panel] [role="menuitem"]');
const listButtons = (page: Page, testId: string) => page.getByTestId(testId).locator('li button');
const listUids = (page: Page, testId: string) =>
  listButtons(page, testId).evaluateAll((els) => els.map((e) => e.getAttribute('data-list-uid')));
/** Right-click the security pile's own area (below the pile and its under zone). */
async function pileMenu(page: Page) {
  const box = (await page.getByTestId('security').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8, { button: 'right' });
}
const toolbar = (page: Page) =>
  page.getByRole('toolbar', { name: 'Actions for the selected cards' });

test.describe('/test', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('hand card: Show Stack opens the hand, newest first, faces shown; Move to trash', async ({
    page,
  }) => {
    const hand = (await state(page)).hand;
    await handCards(page).first().click({ button: 'right' });
    await expect(firstLevel(page, 'Hand card')).toHaveText([
      'Activate Effect',
      'Target Card',
      'Show Card',
      'Show Stack',
      'Move to…',
    ]);
    await page.getByRole('menu', { name: 'Hand card' }).getByText('Show Stack').click();
    await expect(page.getByTestId('card-list-count')).toHaveText(`(${hand.length})`);
    expect(await listUids(page, 'hand-list')).toEqual([...hand].reverse().map((c) => c.uid));
    for (const b of await listButtons(page, 'hand-list').all())
      await expect(b).not.toHaveAttribute('aria-label', 'Face-down card');

    // per-card menu: like the trash (no Flip in the hand)
    await listButtons(page, 'hand-list').first().click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Card actions' }).getByRole('menuitem')).toHaveText(
      ['Activate Effect', 'Target Card'],
    );
    await page.keyboard.press('Escape');
    if ((await page.getByTestId('hand-list').count()) === 0) {
      await handCards(page).first().click({ button: 'right' });
      await page.getByRole('menu', { name: 'Hand card' }).getByText('Show Stack').click();
    }

    await page.getByRole('button', { name: 'Move cards…' }).click();
    await expect(toolbar(page).getByRole('button', { name: 'To Hand' })).toHaveCount(0);
    await listButtons(page, 'hand-list').nth(0).click();
    await listButtons(page, 'hand-list').nth(1).click();
    await toolbar(page).getByRole('button', { name: 'To Trash' }).click();
    await expect(page.getByTestId('hand-list')).toHaveCount(0);
    await expect(page.getByTestId('trash-count')).toHaveText('2');
    const s = await state(page);
    expect(s.hand).toHaveLength(hand.length - 2);
    // first selected ends on top (the trash's last card), as in every choose-mode move
    expect(s.trash.map((c) => c.uid)).toEqual([hand.at(-2)!.uid, hand.at(-1)!.uid]);
  });

  test('security card and pile: Show Stack, top first, face down unless face up / looked at', async ({
    page,
  }) => {
    const security = (await state(page)).security;
    expect(security.length).toBeGreaterThan(1);
    await page.locator('[data-security-top] [data-uid]').click({ button: 'right' });
    await expect(firstLevel(page, 'Security card')).toHaveText([
      'Reveal',
      'Move to…',
      'Flip Card',
      'Show Stack',
    ]);
    await page.getByRole('menu', { name: 'Security card' }).getByText('Show Stack').click();
    expect(await listUids(page, 'security-list')).toEqual(security.map((c) => c.uid));
    for (const b of await listButtons(page, 'security-list').all())
      await expect(b).toHaveAttribute('aria-label', 'Face-down card');
    await listButtons(page, 'security-list').nth(1).click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Card actions' }).getByRole('menuitem')).toHaveText(
      ['Activate Effect', 'Target Card', 'Flip Card'],
    );
    // Flip Card from the dialog: only that card turns face up
    await page.getByRole('menu', { name: 'Card actions' }).getByText('Flip Card').click();
    await expect.poll(async () => (await state(page)).security[1]!.faceUp).toBe(true);
    if ((await page.getByTestId('security-list').count()) === 0) {
      await pileMenu(page);
      await page.getByRole('menu', { name: 'Security stack' }).getByText('Show Stack').click();
    }
    await expect(listButtons(page, 'security-list').nth(1)).not.toHaveAttribute(
      'aria-label',
      'Face-down card',
    );
    await expect(listButtons(page, 'security-list').nth(0)).toHaveAttribute(
      'aria-label',
      'Face-down card',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('security-list')).toHaveCount(0);

    // the pile menu: Look at stack → the view shows every face
    await pileMenu(page);
    await expect(firstLevel(page, 'Security stack')).toHaveText([
      'Shuffle',
      'Look at stack',
      'Show Stack',
    ]);
    await page.getByRole('menu', { name: 'Security stack' }).getByText('Look at stack').click();
    await pileMenu(page);
    await page.getByRole('menu', { name: 'Security stack' }).getByText('Show Stack').click();
    for (const b of await listButtons(page, 'security-list').all())
      await expect(b).not.toHaveAttribute('aria-label', 'Face-down card');

    // batch: security keeps Security Top / Bottom (reorder); To Trash moves the top card
    await page.getByRole('button', { name: 'Move cards…' }).click();
    await expect(toolbar(page).getByRole('button')).toHaveText([
      'Hand',
      'BA',
      'Deck',
      'Deck',
      'Egg',
      'Egg',
      'SS',
      'SS',
      'Trash',
    ]);
    await listButtons(page, 'security-list').first().click();
    await toolbar(page).getByRole('button', { name: 'To Trash' }).click();
    await expect(page.getByTestId('security-list')).toHaveCount(0);
    const s = await state(page);
    expect(s.security.map((c) => c.uid)).toEqual(security.slice(1).map((c) => c.uid));
    expect(s.trash.map((c) => c.uid)).toEqual([security[0]!.uid]);
  });
});

/* Online (DEV colyseus mock): a running game, security dealt, boot stage 3. */
const GAME_ID = 'g-show-stack';
function runningGame(): GameState {
  const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };
  const main = [...FIXTURE_DECK.main];
  const egg = [...FIXTURE_DECK.egg];
  const actions: Action[] = [
    { type: 'dealSecurity', seat: 0 },
    { type: 'dealSecurity', seat: 1 },
    { type: 'setBootStage', seat: 0, stage: 3 },
  ];
  return actions.reduce((s, a) => applyAction(s, a, ctx).state, startedGame(main, egg, main, egg));
}
function scenario(me: 'seat' | 'spectator'): GameScenario {
  const seat = (id: string, name: string) => ({
    ...seatInfo(id, name, 'pteromon', 'Fixture Deck'),
    mulliganDecided: true,
  });
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: { seq: 9, state: runningGame() },
    info: {
      gameId: GAME_ID,
      format: 'standard',
      spectators: me === 'spectator' ? 1 : 0,
      seats: [seat('u-amy', 'Amy'), me === 'seat' ? seat('u1', 'Tamer') : seat('u-bob', 'Bob')],
    },
  };
}
const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

test.describe('online', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('seated: hand Show Stack → To Trash goes to the room as one moveCards', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(handCards(page)).toHaveCount(5);
    await handCards(page).first().click({ button: 'right' });
    await page.getByRole('menu', { name: 'Hand card' }).getByText('Show Stack').click();
    await expect(listButtons(page, 'hand-list')).toHaveCount(5);
    for (const b of await listButtons(page, 'hand-list').all())
      await expect(b).not.toHaveAttribute('aria-label', 'Face-down card');
    const first = (await listUids(page, 'hand-list'))[0]!;
    await page.getByRole('button', { name: 'Move cards…' }).click();
    await listButtons(page, 'hand-list').first().click();
    await toolbar(page).getByRole('button', { name: 'To Trash' }).click();
    await expect
      .poll(() => sent(page))
      .toContainEqual({
        action: expect.objectContaining({ type: 'moveCards', seat: 1, uids: [first] }),
      });

    // security of the seat: face down in the view
    await page.locator('[data-security-top] [data-uid]').click({ button: 'right' });
    await page.getByRole('menu', { name: 'Security card' }).getByText('Show Stack').click();
    await expect(listButtons(page, 'security-list')).toHaveCount(5);
    for (const b of await listButtons(page, 'security-list').all())
      await expect(b).toHaveAttribute('aria-label', 'Face-down card');
  });

  test("opponent's security and hand: only Target Card, no Show Stack (human 2026-11-05, #92)", async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('opp-security').getByRole('img')).toHaveCount(5);
    await page.getByTestId('opp-security').getByRole('img').last().click({ button: 'right' });
    await expect(firstLevel(page, 'Opponent card')).toHaveText(['Target Card']);
    await page.keyboard.press('Escape');
    await page.getByTestId('opp-hand').getByRole('img').last().click({ button: 'right' });
    await expect(firstLevel(page, 'Opponent card')).toHaveText(['Target Card']);
  });

  test('spectator: no menu on hand or security cards, no stack view', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('spectator'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    // both halves are read-only opponent-style zones (ADR-081)
    await page.getByTestId('spec-hand').locator('img[data-uid]').first().click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page
      .getByTestId('spec-security')
      .locator('img[data-uid]')
      .last()
      .click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByTestId('hand-list')).toHaveCount(0);
    await expect(page.getByTestId('security-list')).toHaveCount(0);
  });
});
