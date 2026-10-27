import { expect, test, type Page } from '@playwright/test';
import { loggedIn, SHOTS, startGame, type DevGame } from './gameFixtures';

/**
 * Effect highlight = a light-blue border beam on the card (human 2026-10-26): `effectBeams.ts`
 * sets `data-effect-beam` on the card's wrapper for the highlight's 2.6 s, `game.css` draws it.
 * Page-side code goes in as strings or untyped callbacks (the e2e tsconfig has no DOM lib).
 */

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );
const own = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

const beams = (page: Page) => page.locator('[data-effect-beam]');
/** The beam host holding the registered image of `uid`. */
const hostOf = (page: Page, uid: string) =>
  page.locator(`[data-effect-beam]:has(> img[data-card-uid="${uid}"])`);
const afterAnimation = (page: Page, uid: string) =>
  hostOf(page, uid).evaluate(
    (el) =>
      (
        globalThis as unknown as {
          getComputedStyle: (e: unknown, p: string) => { animationName: string };
        }
      ).getComputedStyle(el, '::after').animationName,
  );
const renderCounts = (page: Page) =>
  page.evaluate<Record<string, number>>(
    `Object.fromEntries([...document.querySelectorAll('[data-render-count]')].map((el) => [el.dataset.cardUid, Number(el.dataset.renderCount)]))`,
  );

/** Three own stacks: [0] two cards, [1] suspended, [2] one card. */
async function setupField(page: Page) {
  const s = await own(page);
  const [a, b, c, d] = s.hand;
  for (const card of [a, b, c])
    await send(page, { type: 'moveCard', seat: 0, uid: card!.uid, to: { kind: 'newStack' } });
  await expect(page.getByTestId('board-stack')).toHaveCount(3);
  const stacks = (await own(page)).battleArea;
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: d!.uid,
    to: { kind: 'stack', stackId: stacks[0]!.id, position: 'top' },
  });
  await send(page, { type: 'toggleSuspend', seat: 0, stackId: stacks[1]!.id });
  await expect(page.getByTestId('board-stack').nth(1)).toHaveAttribute('data-suspended', 'true');
  return { bottom: a!.uid, top: d!.uid, suspended: b!.uid, single: c!.uid };
}

test.describe('effect beam 1920×1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('Activate Effect beams the card for the highlight duration, no card commits', async ({
    page,
  }) => {
    const { suspended } = await setupField(page);
    await page.waitForTimeout(300);
    const before = await renderCounts(page);
    await page
      .locator(`[data-testid="battle-area"] [data-uid="${suspended}"]`)
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Activate Effect' }).click();
    const shown = Date.now();
    await expect(hostOf(page, suspended)).toHaveCount(1);
    await expect(beams(page)).toHaveCount(1);
    expect(await afterAnimation(page, suspended)).toBe('effect-beam');
    // the target glow is untouched: no stack highlight for an effect
    await expect(page.locator('[data-highlight]')).toHaveCount(0);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/e-desktop-suspended.png` });
    // zero GameCard renders from the highlight appearing (perf budget)
    const after = await renderCounts(page);
    for (const uid of Object.keys(before)) expect(after[uid], uid).toBe(before[uid]);
    // gone when the relay clears the highlight (2.6 s)
    await expect(beams(page)).toHaveCount(0, { timeout: 4000 });
    const lasted = Date.now() - shown;
    expect(lasted).toBeGreaterThan(2000);
    expect(lasted).toBeLessThan(3600);
  });

  test('a lower stack card beams on the top card; hand, security, opponent cards on themselves', async ({
    page,
  }) => {
    const { bottom, top } = await setupField(page);
    await send(page, { type: 'addHighlight', seat: 0, cardId: bottom, kind: 'effect' });
    await expect(hostOf(page, top)).toHaveCount(1);
    await expect(beams(page)).toHaveCount(1);

    // a new effect replaces the old one (legacy: one cardIdWithEffect)
    const sec = (await own(page)).security[0]!.uid;
    await send(page, { type: 'addHighlight', seat: 0, cardId: sec, kind: 'effect' });
    await expect(hostOf(page, sec)).toHaveCount(1);
    await expect(beams(page)).toHaveCount(1);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/e-desktop-security.png` });

    const hand = (await own(page)).hand[0]!.uid;
    await send(page, { type: 'addHighlight', seat: 0, cardId: hand, kind: 'effect' });
    await expect(hostOf(page, hand)).toHaveCount(1);

    // the opponent's token (its battle area) and a sideways opponent security card
    const oppToken = await page
      .getByTestId('opp-stack')
      .locator('img[data-card-uid]')
      .first()
      .getAttribute('data-card-uid');
    await send(page, { type: 'addHighlight', seat: 0, cardId: oppToken, kind: 'effect' });
    await expect(hostOf(page, oppToken!)).toHaveCount(1);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/e-desktop-opponent.png` });
    const oppSec = await page
      .getByTestId('opp-security')
      .locator('img[data-card-uid]')
      .first()
      .getAttribute('data-card-uid');
    await send(page, { type: 'addHighlight', seat: 0, cardId: oppSec, kind: 'effect' });
    await expect(hostOf(page, oppSec!)).toHaveCount(1);
    await expect(beams(page)).toHaveCount(1);
  });

  test('reduced motion: a static bright border instead of the running beam', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { single } = await setupField(page);
    await send(page, { type: 'addHighlight', seat: 0, cardId: single, kind: 'effect' });
    await expect(hostOf(page, single)).toHaveCount(1);
    expect(await afterAnimation(page, single)).toBe('none');
  });
});

test('effect beam on the tilted compact table 667×375', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await loggedIn(page);
  await startGame(page, 'own');
  const { single } = await setupField(page);
  await page
    .locator(`[data-testid="battle-area"] [data-uid="${single}"]`)
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Activate Effect' }).click();
  await expect(hostOf(page, single)).toHaveCount(1);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/e-compact.png` });
  await expect(beams(page)).toHaveCount(0, { timeout: 4000 });
});

/**
 * Re-triggers (human 2026-10-27): a second highlight restarts the relay's clear timer (full
 * duration from the second) and the CSS animation from its first frame; the first timer never
 * cuts the second highlight short.
 */
test.describe('highlight re-trigger 1920×1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  /** Milliseconds since the named CSS animation (on `el` or its pseudo-elements) started. */
  const ages = (page: Page, selector: string, name: string) =>
    page.evaluate(
      ([sel, n]) => {
        const d = globalThis as unknown as {
          document: {
            querySelector: (s: string) => {
              getAnimations: (o: unknown) => {
                animationName?: string;
                startTime: number | null;
                playState: string;
              }[];
            } | null;
            timeline: { currentTime: number };
          };
        };
        const el = d.document.querySelector(sel);
        if (!el) return [];
        return el
          .getAnimations({ subtree: true })
          .filter((a) => a.animationName === n && a.playState === 'running')
          .map((a) => d.document.timeline.currentTime - (a.startTime ?? 0));
      },
      [selector, name] as const,
    );

  test('effect twice 1 s apart: the beam lasts 2.6 s from the second and restarts', async ({
    page,
  }) => {
    const { single } = await setupField(page);
    const add = { type: 'addHighlight', seat: 0, cardId: single, kind: 'effect' };
    const host = `[data-effect-beam]:has(> img[data-card-uid="${single}"])`;
    await send(page, add);
    const first = Date.now();
    await expect(hostOf(page, single)).toHaveCount(1);
    await page.waitForTimeout(1000 - (Date.now() - first));
    const before = await ages(page, host, 'effect-beam');
    expect(before.length).toBe(2); // ::before + ::after
    for (const a of before) expect(a).toBeGreaterThan(700);
    await send(page, add);
    const second = Date.now();
    await page.waitForTimeout(100);
    const after = await ages(page, host, 'effect-beam');
    expect(after.length).toBe(2);
    for (const a of after) expect(a).toBeLessThan(400);
    // past the first highlight's 2.6 s: still beaming
    await page.waitForTimeout(2800 - (Date.now() - first));
    await expect(hostOf(page, single)).toHaveCount(1);
    await expect(beams(page)).toHaveCount(0, { timeout: 4000 });
    const lasted = Date.now() - second;
    expect(lasted).toBeGreaterThan(2300);
    expect(lasted).toBeLessThan(3300);
  });

  test('target twice: the glow lasts 3.5 s from the second and restarts, also after its pulses ended', async ({
    page,
  }) => {
    const { single } = await setupField(page);
    const add = { type: 'addHighlight', seat: 0, cardId: single, kind: 'target' };
    const stack = `[data-testid="board-stack"]:has(img[data-card-uid="${single}"])`;
    const lit = page.locator(`${stack}[data-highlight="target"]`);
    await send(page, add);
    const first = Date.now();
    await expect(lit).toHaveCount(1);
    await page.waitForTimeout(1000 - (Date.now() - first));
    expect((await ages(page, stack, 'board-highlight'))[0]).toBeGreaterThan(700);
    await send(page, add);
    await page.waitForTimeout(100);
    const restarted = await ages(page, stack, 'board-highlight');
    expect(restarted).toHaveLength(1);
    expect(restarted[0]).toBeLessThan(400);
    // its three pulses (1.95 s) end before the highlight; a re-trigger then plays them again
    await page.waitForTimeout(2300);
    expect(await ages(page, stack, 'board-highlight')).toHaveLength(0);
    await expect(lit).toHaveCount(1);
    await send(page, add);
    const third = Date.now();
    await page.waitForTimeout(100);
    const again = await ages(page, stack, 'board-highlight');
    expect(again).toHaveLength(1);
    expect(again[0]).toBeLessThan(400);
    await page.waitForTimeout(3300 - (Date.now() - third));
    await expect(lit).toHaveCount(1);
    await expect(lit).toHaveCount(0, { timeout: 2000 });
    expect(Date.now() - third).toBeLessThan(4300);
  });

  test("an effect's clear never cuts the card's later target highlight", async ({ page }) => {
    const { single } = await setupField(page);
    const stack = `[data-testid="board-stack"]:has(img[data-card-uid="${single}"])`;
    await send(page, { type: 'addHighlight', seat: 0, cardId: single, kind: 'effect' });
    const first = Date.now();
    await page.waitForTimeout(1000);
    await send(page, { type: 'addHighlight', seat: 0, cardId: single, kind: 'target' });
    await page.waitForTimeout(2800 - (Date.now() - first));
    await expect(beams(page)).toHaveCount(0);
    await expect(page.locator(`${stack}[data-highlight="target"]`)).toHaveCount(1);
  });
});
