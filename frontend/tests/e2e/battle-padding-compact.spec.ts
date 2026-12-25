import { expect, test, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Compact (viewport lower than 600 px): the battle rows carry half the top and bottom padding of
 * the larger views (human 2026-12-25, divergence #150), so the low fields keep more height for
 * the stacks. There a suspended (turned) card's corners may reach a few pixels past the cell, so
 * the compact cell does not clip; in the larger views the turned card lies inside the cell.
 */
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );
const state = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

/** Padding and the card's layout size of a battle row (page-side: the specs have no DOM lib). */
const rowMetrics = (page: Page, row: string) =>
  page.evaluate<{ top: number; bottom: number; w: number; h: number }>(`(() => {
    const el = document.querySelector('[data-testid="${row}"]');
    const cs = getComputedStyle(el);
    const img = el.querySelector('img[data-card-uid]');
    return {
      top: parseFloat(cs.paddingTop),
      bottom: parseFloat(cs.paddingBottom),
      w: img.offsetWidth,
      h: img.offsetHeight,
    };
  })()`);

for (const [w, h, half] of [
  [667, 375, true],
  [844, 390, true],
  [1440, 900, false],
] as const) {
  test(`battle row padding ${w}×${h}: ${half ? 'half' : 'full'} tilt clearance top and bottom`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await startGame(page, 'own');
    const s = await state(page);
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: s.deck[0]!.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const row = page.getByTestId('battle-row');
    await expect(row.locator('[data-stack-id]')).toHaveCount(1);
    const m = await rowMetrics(page, 'battle-row');
    // the tilt clearance of a 30° turned card (game.css `--tilt-y`), plus the SICK swirl's room on top
    const tiltY = (m.w * 0.5 - m.h * 0.134) / 2 + 3;
    const k = half ? 0.5 : 1;
    expect(Math.abs(m.top - (tiltY + m.w * 0.125 + 4) * k)).toBeLessThanOrEqual(0.6);
    expect(Math.abs(m.bottom - tiltY * k)).toBeLessThanOrEqual(0.6);

    // suspended: nothing of the turned card is cut off
    const stackId = (await state(page)).battleArea[0]!.id;
    await send(page, { type: 'toggleSuspend', seat: 0, stackId });
    await expect(row.locator('.stack-tilted')).toHaveCount(1);
    await page.waitForTimeout(350); // rotate transition
    await page.screenshot({ path: `${SHOTS}/battle-padding-${w}x${h}.png` });
    if (half) {
      // compact: neither battle cell nor its grid cell clips (and none of them scrolls)
      const overflows = await page.evaluate<string[]>(`(() => {
        const cell = document.querySelector('[data-testid="battle-area"]');
        const opp = document.querySelector('[data-testid="opp-battle"]');
        return [cell, opp, cell.closest('[data-cell="battle"]')].map((el) => getComputedStyle(el).overflow);
      })()`);
      expect(overflows).toEqual(['visible', 'visible', 'visible']);
    } else {
      // larger views: the turned card's image lies inside the clipping cell
      const fits = await page.evaluate<boolean>(`(() => {
        const cell = document.querySelector('[data-testid="battle-area"]').getBoundingClientRect();
        const img = document.querySelector('[data-testid="battle-row"] .stack-tilted img').getBoundingClientRect();
        return img.top >= cell.top - 0.5 && img.bottom <= cell.bottom + 0.5 && img.left >= cell.left - 0.5 && img.right <= cell.right + 0.5;
      })()`);
      expect(fits).toBe(true);
    }
  });
}
