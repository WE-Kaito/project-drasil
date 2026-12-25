import { expect, test, type Locator, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Keyword tags on a battle-area top card (human 2026-11-15, divergence #134): one column; up to 4
 * all shown; more than 4: the first 3 and a "+X" button (the tag shape, 1.5× as tall, X = total −
 * 3) opening a portalled popover above it with every keyword. Escape / outside press close it; a
 * press on the button never starts a drag, opens the card menu or selects the card. Own and
 * opponent side (the /playground solo opponent acts through the relay). Fixture Guilmon shows no
 * keywords by itself, so the badges are exactly the modifier tags.
 */

type Inst = { uid: string; cardId: string; modifiers: { colors: string[] } };
type Player = { hand: Inst[]; battleArea: { id: string; cards: Inst[] }[] };
type Win = {
  __drasilGame: Pick<DevGame, 'sendAction'> & {
    relay: { commit: (a: unknown) => boolean };
    getState: () => { game: { players: [Player, Player] } };
  };
};
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.sendAction(a), action);
const commitOpp = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.relay.commit(a), action);
const players = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as Win).__drasilGame.getState().game.players);

const KW = [
  'Blocker',
  'Rush',
  'Piercing',
  'Jamming',
  'Reboot',
  'Retaliation',
  'Evade',
  'Alliance',
  'Decoy',
  'Raid',
];

/** A face-up Guilmon from the seat's hand onto a new stack, with `n` keyword tags. */
async function stackWith(page: Page, seat: 0 | 1, n: number) {
  const act = seat === 0 ? send : commitOpp;
  const before = (await players(page))[seat];
  const card = before.hand.find((c) => c.cardId === 'BT1-009')!;
  await act(page, {
    type: 'moveCard',
    seat,
    uid: card.uid,
    to: { kind: 'newStack' },
    faceUp: true,
  });
  await expect
    .poll(async () => (await players(page))[seat].battleArea.length)
    .toBe(before.battleArea.length + 1);
  const placed = (await players(page))[seat].battleArea.at(-1)!;
  await act(page, {
    type: 'setModifiers',
    seat,
    uid: card.uid,
    modifiers: {
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: KW.slice(0, n),
      colors: placed.cards[0]!.modifiers.colors,
    },
  });
  return placed.id;
}

async function setup(page: Page) {
  await loggedIn(page);
  await startGame(page, 'own');
  const four = await stackWith(page, 0, 4);
  const seven = await stackWith(page, 0, 7);
  const opp = await stackWith(page, 1, 6);
  await page.mouse.move(2, 2);
  return {
    four: page.locator(`[data-testid="board-stack"][data-stack-id="${four}"]`),
    seven: page.locator(`[data-testid="board-stack"][data-stack-id="${seven}"]`),
    opp: page.locator(`[data-testid="opp-stack"][data-stack-id="${opp}"]`),
  };
}

async function expectPopover(page: Page, button: Locator, from: number, total: number) {
  const pop = page.getByTestId('keyword-popover');
  await expect(pop).toBeVisible();
  await expect(pop.getByTestId('popover-keyword')).toHaveText(KW.slice(from, total));
  // Portalled out of the board (no stack ancestor) and above the button.
  expect(await pop.evaluate((el) => el.closest('[data-stack-id]') === null)).toBe(true);
  const p = (await pop.boundingBox())!;
  const b = (await button.boundingBox())!;
  expect(p.y + p.height).toBeLessThanOrEqual(b.y + 1);
  return pop;
}

for (const vp of [
  { name: 'desktop', width: 1440, height: 900, smallest: false },
  // small cards (61×85 and below, up to 752 px high): from 3 keywords on no tag at all, only the
  // button with the total (human 2026-12-25; before: 1 + "+X")
  { name: 'compact', width: 844, height: 390, smallest: true },
]) {
  // tags shown before the button (TopBadges `keywordsShown`, human 2026-11-15)
  const shown = (n: number) => (vp.smallest ? (n >= 3 ? 0 : n) : n > 4 ? 3 : n);
  // the button's text: "+X" for the rest, the bare total when no tag is shown
  const label = (n: number) => (shown(n) === 0 ? `${n}` : `+${n - shown(n)}`);
  test.describe(`keyword overflow ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('one column; >4 keywords: 3 tags + "+X" button with a popover of all', async ({
      page,
    }) => {
      const { four, seven, opp } = await setup(page);

      // Exactly 4: all shown, no button (small cards: no tag, the button reads "4").
      await expect(four.getByTestId('badge-keyword')).toHaveText(KW.slice(0, shown(4)));
      await expect(four.getByTestId('keyword-overflow')).toHaveCount(shown(4) < 4 ? 1 : 0);
      if (shown(4) < 4) await expect(four.getByTestId('keyword-overflow')).toHaveText(label(4));
      // One column: every tag at the same right edge, stacked downwards.
      const boxes = await Promise.all(
        (await four.getByTestId('badge-keyword').all()).map(async (t) => (await t.boundingBox())!),
      );
      for (let i = 1; i < boxes.length; i++) {
        expect(
          Math.abs(boxes[i]!.x + boxes[i]!.width - (boxes[0]!.x + boxes[0]!.width)),
        ).toBeLessThan(1);
        expect(boxes[i]!.y).toBeGreaterThan(boxes[i - 1]!.y);
      }

      // 7: the first 3 and "+4" (small cards: no tag and "7"), 1.5× a tag's height (16 px).
      await expect(seven.getByTestId('badge-keyword')).toHaveText(KW.slice(0, shown(7)));
      const button = seven.getByTestId('keyword-overflow');
      await expect(button).toHaveText(label(7));
      await expect(button).toHaveAttribute(
        'aria-label',
        shown(7) === 0 ? 'Show all 7 keywords' : `Show ${7 - shown(7)} more keywords`,
      );
      // Layout heights (the compact table is tilted, so rendered boxes are perspective-scaled);
      // without a tag on the card the tags' 16 px stand in.
      const layoutHeight = (loc: Locator) =>
        loc.evaluate((el) => (el as unknown as { offsetHeight: number }).offsetHeight);
      const tagHeight =
        shown(7) > 0 ? await layoutHeight(seven.getByTestId('badge-keyword').first()) : 16;
      const ratio = (await layoutHeight(button.locator('.keyword-tag'))) / tagHeight;
      expect(ratio).toBeGreaterThan(1.4);
      expect(ratio).toBeLessThan(1.6);
      await page.screenshot({ path: `${SHOTS}/keyword-overflow-${vp.name}-closed.png` });

      const before = await players(page);
      await button.click();
      const pop = await expectPopover(page, button, shown(7), 7);
      await page.screenshot({ path: `${SHOTS}/keyword-overflow-${vp.name}-open.png` });
      await page.keyboard.press('Escape');
      await expect(pop).toHaveCount(0);

      // Outside press closes it.
      await button.click();
      await expect(pop).toBeVisible();
      await page.mouse.click(4, vp.height - 4);
      await expect(pop).toHaveCount(0);

      // The click neither selected the card nor opened a menu; a right-click opens no menu.
      await page.waitForTimeout(400);
      await expect(page.locator('img[data-selected="true"]')).toHaveCount(0);
      await button.click({ button: 'right' });
      await expect(page.getByRole('menu')).toHaveCount(0);
      await page.keyboard.press('Escape');

      // A press-and-move on the button never starts a card drag.
      const b = (await button.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x - 60, b.y - 60, { steps: 6 });
      await expect(page.locator('[data-dragging="true"]')).toHaveCount(0);
      await page.mouse.up();
      expect((await players(page))[0].battleArea).toEqual(before[0].battleArea);

      // Opponent: 6 → 3 tags + "+3" (small cards: no tag + "6"), popover with the rest / all 6.
      await expect(opp.getByTestId('badge-keyword')).toHaveCount(shown(6));
      const oppButton = opp.getByTestId('keyword-overflow');
      await expect(oppButton).toHaveText(label(6));
      await oppButton.click();
      await expectPopover(page, oppButton, shown(6), 6);
      await page.screenshot({ path: `${SHOTS}/keyword-overflow-${vp.name}-opp-open.png` });
      // Opening the own one closes the opponent's (only one popover at a time).
      await button.click();
      await expect(page.getByTestId('keyword-popover')).toHaveCount(1);
      await expect(page.getByTestId('popover-keyword')).toHaveCount(7 - shown(7));
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    });
  });
}
