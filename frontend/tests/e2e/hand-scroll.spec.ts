import { expect, test, type Page } from '@playwright/test';
import { extendHand, handAtRest, loggedIn, startGame, type DevGame } from './gameFixtures';

/**
 * Bug (human 2026-10-27): on compact touch screens, tapping hand cards (also while the card
 * details dialog opens and closes) shifted the whole screen up — focus on a hand card scrolled
 * its `overflow: hidden` ancestors / the document so the card came fully into view. The hand
 * must stay clipped at the bottom edge and nothing may scroll, by any route (the tap that extends
 * it, card taps, dialog focus return, keyboard Tab). Page-side code goes in as strings (the e2e tsconfig has no DOM lib).
 */

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );

/**
 * Every element (plus the document scroller) that is scrolled, and the visual viewport offset. The
 * details column of an open card details dialog is left out: on a phone held sideways it lies
 * beside the image (divergence #151) and scrolls to a focused keyword by design.
 */
const scrolls = (page: Page) =>
  page.evaluate<{ scrolled: string[]; vv: number[]; doc: number[] }>(`(() => {
    const scrolled = [...document.querySelectorAll('*')]
      .filter((el) => el.scrollTop !== 0 || el.scrollLeft !== 0)
      .filter((el) => !el.closest('[data-testid="dialog-details-box"]'))
      .map((el) => (el.dataset.testid || el.tagName) + ':' + el.scrollTop + ',' + el.scrollLeft);
    const vv = window.visualViewport;
    return {
      scrolled,
      vv: vv ? [vv.offsetTop, vv.offsetLeft, vv.pageTop] : [],
      doc: [window.scrollX, window.scrollY, document.scrollingElement.scrollTop],
    };
  })()`);

const handBox = async (page: Page) => (await page.getByTestId('hand').boundingBox())!;
const handCards = (page: Page) => page.locator('[data-testid="hand"] > [data-uid]');

for (const [w, h] of [
  [667, 375],
  [844, 390],
] as const) {
  test.describe(`hand never scrolls the screen ${w}×${h} touch`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test('details dialog, repeated taps incl. end cards, keyboard Tab: no scroll, hand unmoved', async ({
      page,
    }) => {
      await loggedIn(page);
      await startGame(page, 'own');
      await send(page, { type: 'draw', seat: 0, count: 5 });
      await expect(handCards(page)).toHaveCount(10);
      await page.waitForTimeout(300);
      const start = await scrolls(page);
      expect(start.scrolled).toEqual([]);
      expect(start.doc).toEqual([0, 0, 0]);
      const collapsed = await handBox(page);
      await extendHand(page);
      const box = await handBox(page);
      const cardBoxes = async () =>
        Promise.all((await handCards(page).all()).map(async (c) => (await c.boundingBox())!));
      const startCards = await cardBoxes();

      const check = async () => {
        const now = await scrolls(page);
        expect(now.scrolled).toEqual([]);
        expect(now.doc).toEqual([0, 0, 0]);
        expect(now.vv).toEqual(start.vv);
        expect(await handBox(page)).toEqual(box);
      };

      // Open the details from a hand card, close it (focus goes back to the card).
      const name = (await handCards(page).nth(4).getAttribute('aria-label'))!;
      await handCards(page).nth(4).tap();
      // the card details dialog is labelled by the card name
      const dialog = page.getByRole('dialog', { name, exact: true });
      await expect(dialog).toBeVisible();
      await check();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await check();

      // Tap every card, the end cards (mostly off-screen) included, several rounds.
      for (let round = 0; round < 3; round++) {
        for (const i of [0, 9, 1, 8, 5]) {
          const card = handCards(page).nth(i);
          const b = (await card.boundingBox())!;
          // the visible part of the card (its top edge region, inside the viewport)
          await page.touchscreen.tap(b.x + b.width / 2, Math.min(b.y + 8, h - 2));
          await page.waitForTimeout(80);
          // any card's details, not only the first one's
          if (await page.getByTestId('dialog-details-box').count())
            await page.keyboard.press('Escape');
          await check();
        }
      }

      // Keyboard: Tab through the board (hand cards are focusable draggables).
      await handCards(page).first().focus();
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        await check();
      }
      expect(await cardBoxes()).toEqual(startCards);

      // Collapsed again: back in its place, still nothing scrolled; focus extends it without a scroll.
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('hand')).toHaveAttribute('data-extended', 'false');
      await handAtRest(page);
      expect((await scrolls(page)).scrolled).toEqual([]);
      expect(await handBox(page)).toEqual(collapsed);
      await handCards(page).last().focus();
      await handAtRest(page);
      await check();
    });
  });
}
