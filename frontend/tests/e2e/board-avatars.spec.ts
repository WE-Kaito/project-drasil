import { expect, test, type Locator, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import { FIXTURE_DECK, SHOTS, loggedIn, startGame } from './gameFixtures';

/*
 * Board avatars with names (human 2026-11-07, divergence #102): the sprite at most 128×128 and
 * centred in its cell; the name out of the flow — opponent at the cell's top end, own at the
 * bottom end, truncated, never over the sprite. Compact: the name runs sideways in the right
 * side column next to the avatar along the trash (own downwards, opponent upwards).
 */

type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator) => (await l.boundingBox())! as Box;
const cx = (b: Box) => b.x + b.width / 2;
const cy = (b: Box) => b.y + b.height / 2;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function loadedSprite(page: Page, testId: string) {
  const sprite = page.getByTestId(testId).locator('img');
  await expect
    .poll(() => sprite.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
    .toBeGreaterThan(0);
  return sprite;
}

/** Desktop: sprite ≤ 128, centred (±1); the name inside the cell at its end, not over the sprite. */
async function expectDesktop(page: Page, side: 'own' | 'opp', name: string) {
  const cell = await box(
    page.locator(side === 'own' ? '[data-cell="avatar"]' : '[data-opp-cell="avatar"]'),
  );
  const sprite = await box(await loadedSprite(page, side === 'own' ? 'player-badge' : 'opp-badge'));
  const label = page.getByTestId(side === 'own' ? 'player-name' : 'opp-name');
  await expect(label).toHaveText(name);
  // in the flow, the page bar's matchup font (text-sm)
  await expect(label).toHaveCSS('position', 'static');
  await expect(label).toHaveCSS('font-size', '14px');
  const n = await box(label);
  expect(n.x).toBeGreaterThanOrEqual(cell.x - 0.5);
  expect(n.x + n.width).toBeLessThanOrEqual(cell.x + cell.width + 0.5);
  // the name at its end of the cell; the avatar area is the rest of the cell
  const area =
    side === 'own'
      ? { x: cell.x, y: cell.y, width: cell.width, height: n.y - cell.y }
      : {
          x: cell.x,
          y: n.y + n.height,
          width: cell.width,
          height: cell.y + cell.height - (n.y + n.height),
        };
  if (side === 'own')
    expect(Math.abs(n.y + n.height - (cell.y + cell.height))).toBeLessThanOrEqual(1);
  else expect(Math.abs(n.y - cell.y)).toBeLessThanOrEqual(1);
  // the sprite: square, ≤ 128, centred in the remaining area (±1)
  expect(sprite.width).toBeLessThanOrEqual(128);
  expect(Math.abs(sprite.width - sprite.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(sprite.height - Math.min(128, area.width, area.height))).toBeLessThanOrEqual(1);
  expect(Math.abs(cx(sprite) - cx(area))).toBeLessThanOrEqual(1);
  expect(Math.abs(cy(sprite) - cy(area))).toBeLessThanOrEqual(1);
  expect(overlaps(n, sprite)).toBe(false);
}

test.describe('board avatars, desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('/test: own name below, "Opponent" above, sprites ≤ 128 and centred', async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    await expectDesktop(page, 'own', 'Tamer');
    await expectDesktop(page, 'opp', 'Opponent');
    await page.screenshot({ path: `${SHOTS}/board-avatars-1440.png` });
  });

  test('online spectator: both seat names; long names are truncated', async ({ page }) => {
    await loggedIn(page);
    const long = 'Bob the Extraordinarily Long Named Tamer';
    await installColyseusMock(page, {
      gameId: 'g-avatars',
      rps: RPS_DECIDED,
      snapshot: {
        seq: 6,
        state: startedGame(
          FIXTURE_DECK.main,
          FIXTURE_DECK.egg,
          FIXTURE_DECK.main,
          FIXTURE_DECK.egg,
        ),
      },
      info: {
        gameId: 'g-avatars',
        format: 'standard',
        spectators: 1,
        seats: [
          seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"),
          seatInfo('u-bob', long, 'pteromon', "Bob's deck"),
        ],
      },
    });
    await page.goto('/game/g-avatars');
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    // the same font as the page bar's matchup ("Amy vs Bob…")
    const font = (testId: string) =>
      page.getByTestId(testId).evaluate((el) => {
        const cs = (
          globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
        ).getComputedStyle(el);
        return [cs.fontSize, cs.fontWeight, cs.fontFamily];
      });
    expect(await font('opp-name')).toEqual(await font('game-players'));
    expect(await font('player-name')).toEqual(await font('game-players'));
    await expectDesktop(page, 'own', 'Amy');
    await expectDesktop(page, 'opp', long);
    const truncated = await page
      .getByTestId('opp-name')
      .evaluate(
        (el) =>
          (el as unknown as { scrollWidth: number; clientWidth: number }).scrollWidth >
          (el as unknown as { clientWidth: number }).clientWidth,
      );
    expect(truncated).toBe(true);
    await expect(page.getByTestId('opp-name')).toHaveCSS('text-overflow', 'ellipsis');
  });
});

test.describe('board avatars, compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('the name runs sideways beside the trash, next to the avatar, which stays centred', async ({
    page,
  }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    for (const side of ['own', 'opp'] as const) {
      const cell = await box(
        page.locator(side === 'own' ? '[data-cell="avatar"]' : '[data-opp-cell="avatar"]'),
      );
      const sprite = await box(
        await loadedSprite(page, side === 'own' ? 'player-badge' : 'opp-badge'),
      );
      // the sprite still fills / centres in its (unchanged) cell
      expect(Math.abs(cx(sprite) - cx(cell))).toBeLessThanOrEqual(1);
      expect(Math.abs(cy(sprite) - cy(cell))).toBeLessThanOrEqual(1);
      const label = page.getByTestId(side === 'own' ? 'player-name' : 'opp-name');
      await expect(label).toHaveCSS('writing-mode', 'vertical-rl');
      await expect(label).toHaveCSS('font-size', '14px');
      const n = await box(label);
      // vertical: taller than wide, in the avatar's column
      expect(n.height).toBeGreaterThan(n.width);
      // (projected boxes on the tilted table: a few px of perspective skew)
      expect(Math.abs(cx(n) - cx(cell))).toBeLessThanOrEqual(8);
      expect(overlaps(n, sprite)).toBe(false);
      const trash = await box(
        page.locator(side === 'own' ? '[data-cell="trash"]' : '[data-opp-cell="trash"]'),
      );
      if (side === 'own') {
        // below the avatar, not beyond the trash's bottom
        expect(n.y).toBeGreaterThanOrEqual(cell.y + cell.height - 1);
        expect(n.y + n.height).toBeLessThanOrEqual(trash.y + trash.height + 2);
      } else {
        // above the avatar, not beyond the trash's top
        expect(n.y + n.height).toBeLessThanOrEqual(cell.y + 1);
        expect(n.y).toBeGreaterThanOrEqual(trash.y - 2);
      }
    }
    await page.screenshot({ path: `${SHOTS}/board-avatars-667.png` });
  });
});
