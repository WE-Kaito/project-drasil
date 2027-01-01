import { expect, test, type Page } from '@playwright/test';
import { dealSoloSecurity, loggedIn, SHOTS, startGame, type DevGame } from './gameFixtures';

/**
 * Compact landscape memory control (human 2026-12-25): a column of 21 small numbers (the opponent's
 * 10 at the top, 0 in the middle, the own 10 at the bottom) and a draggable pointer right of it
 * that snaps to the numbers and sends one `setMemory` on release.
 * Page-side code goes in as strings (the e2e tsconfig has no DOM lib).
 */

type Hook = DevGame & {
  relay: { sendAction: (a: Record<string, unknown>) => void };
  /** Set by `spy`. */
  sent?: Record<string, unknown>[];
  delay?: number;
};
const BLUE = 'rgb(0, 160, 255)';
const PURPLE = 'rgb(161, 74, 255)';
const RED = 'rgb(255, 94, 112)';

const handle = (page: Page) => page.getByRole('slider', { name: 'Memory' });
const label = (page: Page, v: number) => page.locator(`[data-memory-value="${v}"]`);
const memory = (page: Page) =>
  page.evaluate(
    () => (globalThis as unknown as { __drasilGame: Hook }).__drasilGame.getState().memory,
  );
const setMemory = (page: Page, value: number) =>
  page.evaluate(
    (v) =>
      (globalThis as unknown as { __drasilGame: Hook }).__drasilGame.sendAction({
        type: 'setMemory',
        seat: 0,
        value: v,
      }),
    value,
  );

/** Records every action the board sends to the relay; `delay` holds the relay's answer back. */
const spy = (page: Page, delay = 0) =>
  page.evaluate((ms) => {
    const hook = (globalThis as unknown as { __drasilGame: Hook }).__drasilGame;
    const forward = hook.relay.sendAction.bind(hook.relay);
    hook.sent = [];
    hook.relay.sendAction = (action) => {
      hook.sent!.push(action);
      if (ms) setTimeout(() => forward(action), ms);
      else forward(action);
    };
  }, delay);
const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Hook }).__drasilGame.sent);

const middle = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const labelY = async (page: Page, v: number) =>
  (await middle(page, `[data-memory-value="${v}"]`)).y;
/** The y the drawn pointer's tip stands at. */
const tipY = async (page: Page) => (await middle(page, '[data-testid="memory-pointer"]')).y;
const expectTipAt = (page: Page, v: number) =>
  expect
    .poll(async () => Math.abs((await tipY(page)) - (await labelY(page, v))))
    .toBeLessThanOrEqual(1);

const cardCommits = (page: Page) =>
  page.evaluate<number>(
    `[...document.querySelectorAll('[data-render-count]')].reduce((n, el) => n + Number(el.dataset.renderCount), 0)`,
  );

type Input = {
  down: (x: number, y: number) => Promise<unknown>;
  move: (x: number, y: number) => Promise<unknown>;
  up: () => Promise<unknown>;
};
const mouse = (page: Page): Input => ({
  down: async (x, y) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
  },
  move: (x, y) => page.mouse.move(x, y),
  up: () => page.mouse.up(),
});
const touchscreen = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    touchPoints: { x: number; y: number }[],
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    down: (x: number, y: number) => touch('touchStart', [{ x, y }]),
    move: (x: number, y: number) => touch('touchMove', [{ x, y }]),
    up: () => touch('touchEnd', []),
    cancel: () => touch('touchCancel', []),
  };
};

for (const [width, height] of [
  [667, 375],
  [844, 390],
] as const)
  test.describe(`compact memory ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, deviceScaleFactor: 3 });

    test.beforeEach(async ({ page }) => {
      await loggedIn(page);
      await startGame(page, 'own');
      await expect(handle(page)).toBeVisible();
    });

    test('21 numbers: the opponent 10 … 1, 0 in the middle, own 1 … 10', async ({ page }) => {
      const labels = page.locator('[data-memory-value]');
      await expect(labels).toHaveText(
        Array.from({ length: 21 }, (_, i) => String(Math.abs(i - 10))),
      );
      await expect(page.getByRole('button', { name: /^Memory/ })).toHaveCount(0);
      const boxes = await Promise.all((await labels.all()).map((l) => l.boundingBox()));
      for (const [i, b] of boxes.entries()) {
        expect(b!.x).toBeGreaterThanOrEqual(0);
        expect(b!.y).toBeGreaterThanOrEqual(0);
        expect(b!.y + b!.height).toBeLessThanOrEqual(height);
        if (i) expect(b!.y).toBeGreaterThan(boxes[i - 1]!.y);
      }
      const board = await middle(page, '[data-testid="game-board"]');
      expect(Math.abs((await labelY(page, 0)) - board.y)).toBeLessThanOrEqual(1);
      await expect(label(page, 5)).toHaveCSS('font-family', /^"?League Spartan"?/);
      await expect(label(page, 5).locator('xpath=..')).toHaveCSS(
        'background-image',
        /linear-gradient\(to right, rgba\(0, 0, 0, 0\) 0%, rgba\(0, 0, 0, 0\.6\) 15%, rgba\(0, 0, 0, 0\.6\) 85%, rgba\(0, 0, 0, 0\) 100%\)/,
      );
    });

    test('the lit numbers and the pointer follow the memory in the side colour', async ({
      page,
    }) => {
      // see-through blue-grey glass without a backdrop blur
      const glass = page.getByTestId('memory-knob-glass');
      await expect(glass).toHaveCSS('background-color', 'rgba(30, 80, 140, 0.4)');
      // `none`: the light mode's shade layer (`--glass-shade`), empty in dark mode
      await expect(glass).toHaveCSS(
        'background-image',
        /^none, linear-gradient\(135deg, rgba\(87, 171/,
      );
      await expect(glass).toHaveCSS('backdrop-filter', 'none');
      // a card in the trash: at the own 9 the knob lies over its art (screenshot)
      await page.evaluate(() => {
        const game = (globalThis as unknown as { __drasilGame: Hook }).__drasilGame;
        const uid = game.getState().hand[0]!.uid;
        const to = { kind: 'pile', zone: 'trash', position: 'top' };
        game.sendAction({ type: 'moveCard', seat: 0, uid, to });
      });
      let look: string | undefined;
      for (const [value, color, lit, tag] of [
        [0, PURPLE, [0], '0'],
        [-5, RED, [-5, -4, -3, -2, -1], 'opp5'],
        [3, BLUE, [1, 2, 3], 'own3'],
        [9, BLUE, [1, 2, 3, 4, 5, 6, 7, 8, 9], 'own9'],
        [10, BLUE, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'own10'],
        [-10, RED, [-10, -9, -8, -7, -6, -5, -4, -3, -2, -1], 'opp10'],
      ] as const) {
        await setMemory(page, value);
        await expect(page.locator('[data-memory-value][data-current="true"]')).toHaveCount(1);
        await expect(label(page, value)).toHaveAttribute('data-current', 'true');
        await expect(label(page, value)).toHaveCSS('color', color);
        await expect(label(page, value)).not.toHaveCSS('text-shadow', 'none');
        expect(
          await page.evaluate<number[]>(
            `[...document.querySelectorAll('[data-memory-value][data-lit="true"]')].map((el) => Number(el.dataset.memoryValue))`,
          ),
        ).toEqual(lit);
        await expect(handle(page)).toHaveAttribute('aria-valuenow', String(value));
        await expectTipAt(page, value);
        // a small knob, its tip right of the numbers, in no side colour
        const knob = (await page.getByTestId('memory-pointer').boundingBox())!;
        expect(knob.width).toBeCloseTo(22, 0);
        expect(knob.height).toBeCloseTo(18, 0);
        const row = (await label(page, value).boundingBox())!;
        expect(Math.abs(knob.x - (row.x + row.width))).toBeLessThanOrEqual(2);
        const html = await page.getByTestId('memory-pointer').innerHTML();
        look ??= html;
        expect(html).toBe(look);
        // its thumb-sized grip, wholly on the screen at both ends too
        const b = (await handle(page).boundingBox())!;
        expect(b.width).toBeGreaterThanOrEqual(40);
        expect(b.height).toBeGreaterThanOrEqual(40);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height).toBeLessThanOrEqual(height);
        await page.waitForTimeout(200);
        await page.screenshot({
          path: `${SHOTS}/compact-memory-${width}x${height}-${tag}.png`,
        });
        await page.screenshot({
          path: `${SHOTS}/compact-memory-${width}x${height}-${tag}-column.png`,
          clip: { x: 0, y: 0, width: 120, height },
        });
        await page.screenshot({
          path: `${SHOTS}/compact-memory-${width}x${height}-${tag}-knob.png`,
          clip: {
            x: 0,
            y: Math.min(height - 50, Math.max(0, knob.y - 16)),
            width: 80,
            height: 50,
          },
        });
      }
    });

    for (const kind of ['mouse', 'touch'] as const)
      test(`${kind} drag: smooth, nothing sent before the release, then one setMemory`, async ({
        page,
      }) => {
        await dealSoloSecurity(page);
        await spy(page);
        const input = kind === 'mouse' ? mouse(page) : await touchscreen(page);
        const at = await middle(page, '[role="slider"]');
        const step = (await labelY(page, 1)) - (await labelY(page, 0));
        const start = await tipY(page);
        await page.waitForTimeout(300);
        const commits = await cardCommits(page);
        // grabbed off its middle: the pointer keeps that offset instead of jumping to the finger
        await input.down(at.x + 5, at.y + 6);
        await expect(handle(page)).toHaveAttribute('data-dragging', 'true');
        for (let dy = 3; dy <= step * 4; dy += 3) {
          await input.move(at.x + 5 + dy / 4, at.y + 6 + dy);
          await expect.poll(() => tipY(page)).toBeCloseTo(start + dy, 0);
          const aim = Math.round(dy / step);
          await expect(handle(page)).toHaveAttribute('aria-valuenow', String(aim));
          await expect(label(page, aim)).toHaveAttribute('data-aim', 'true');
          // the numbers keep showing the store's memory
          await expect(label(page, 0)).toHaveAttribute('data-current', 'true');
        }
        // a third of a row past 4: snaps back to 4 on release
        await input.move(at.x + 5, at.y + 6 + step * 4.33);
        await expect(label(page, 4)).toHaveAttribute('data-aim', 'true');
        await page.screenshot({
          path: `${SHOTS}/compact-memory-${width}x${height}-drag-${kind}.png`,
        });
        expect(await sent(page)).toEqual([]);
        expect(await memory(page)).toBe(0);
        await input.up();
        await expect.poll(() => memory(page)).toBe(4);
        await expect(label(page, 4)).toHaveAttribute('data-current', 'true');
        await expect(handle(page)).toHaveAttribute('data-dragging', 'false');
        await expectTipAt(page, 4);
        // far beyond the top end: stops at the opponent's 10
        const next = await middle(page, '[role="slider"]');
        await input.down(next.x, next.y);
        await input.move(next.x, next.y - 100);
        await input.move(next.x, 1);
        await input.move(next.x, -40);
        await expect(handle(page)).toHaveAttribute('aria-valuenow', '-10');
        await input.up();
        await expect.poll(() => memory(page)).toBe(-10);
        expect(await sent(page)).toEqual([
          { type: 'setMemory', seat: 0, value: 4 },
          { type: 'setMemory', seat: 0, value: -10 },
        ]);
        expect(await cardCommits(page)).toBe(commits);
      });

    test('the column frames the target number in its side colour, own, zero and opponent', async ({
      page,
    }) => {
      await setMemory(page, 2);
      await expectTipAt(page, 2);
      await spy(page);
      const touch = await touchscreen(page);
      const at = await middle(page, '[role="slider"]');
      const step = (await labelY(page, 1)) - (await labelY(page, 0));
      await touch.down(at.x, at.y);
      for (const [target, color, tag] of [
        [5, BLUE, 'own'],
        [0, PURPLE, 'zero'],
        [-4, RED, 'opp'],
      ] as const) {
        await touch.move(at.x, at.y + (target - 2) * step);
        // the only framed number
        await expect(page.locator('[data-memory-value][data-aim="true"]')).toHaveCount(1);
        await expect(label(page, target)).toHaveAttribute('data-aim', 'true');
        await expect(label(page, target)).toHaveCSS('color', color);
        expect(
          await page.evaluate<string>(
            `getComputedStyle(document.querySelector('[data-memory-value="${target}"]')).boxShadow`,
          ),
        ).toContain(`${color} 0px 0px 0px 1.5px inset`);
        // the frame lies left of the knob, not under it
        const frame = (await label(page, target).boundingBox())!;
        const knob = (await page.getByTestId('memory-pointer').boundingBox())!;
        expect(frame.x + frame.width).toBeLessThanOrEqual(knob.x + 2);
        // no preview bubble: the pointer draws nothing but the knob, no text
        await expect(handle(page)).toHaveText('');
        await expect(page.getByTestId('memory-pointer').locator(':scope > *')).toHaveCount(2);
        // the lit numbers keep showing the store's memory, unframed
        await expect(label(page, 2)).toHaveAttribute('data-current', 'true');
        await expect(label(page, 2)).toHaveCSS('color', BLUE);
        await expect(label(page, 2)).toHaveCSS('box-shadow', 'none');
        await expect(page.locator('[data-memory-value][data-lit="true"]')).toHaveCount(2);
        const y = await tipY(page);
        await page.screenshot({
          path: `${SHOTS}/compact-memory-${width}x${height}-preview-${tag}.png`,
        });
        await page.screenshot({
          path: `${SHOTS}/compact-memory-${width}x${height}-preview-${tag}-close.png`,
          clip: { x: 0, y: y - 45, width: 130, height: 90 },
        });
      }
      await touch.cancel();
      await expect(page.locator('[data-memory-value][data-aim="true"]')).toHaveCount(0);
      expect(await sent(page)).toEqual([]);
    });

    test('a tap, a return to the same number and a cancelled drag send nothing', async ({
      page,
    }) => {
      await setMemory(page, 2);
      await expectTipAt(page, 2);
      await spy(page);
      const touch = await touchscreen(page);
      const at = await middle(page, '[role="slider"]');
      await touch.down(at.x, at.y);
      await touch.up();
      await touch.down(at.x, at.y);
      await touch.move(at.x, at.y + 60);
      await expect(handle(page)).not.toHaveAttribute('aria-valuenow', '2');
      await touch.move(at.x, at.y + 4);
      await expect(handle(page)).toHaveAttribute('aria-valuenow', '2');
      await touch.up();
      await expect(handle(page)).toHaveAttribute('data-dragging', 'false');
      await touch.down(at.x, at.y);
      await touch.move(at.x, at.y + 60);
      await expect(handle(page)).not.toHaveAttribute('aria-valuenow', '2');
      await touch.cancel();
      await expect(handle(page)).toHaveAttribute('data-dragging', 'false');
      await expect(handle(page)).toHaveAttribute('aria-valuenow', '2');
      await expectTipAt(page, 2);
      expect(await sent(page)).toEqual([]);
      expect(await memory(page)).toBe(2);
    });

    test('taps beside the pointer reach the security and the trash under the overlay', async ({
      page,
    }) => {
      // at 0 the grip ends beside the own top security card
      const card = (await page.locator('[data-security-top] [data-uid]').boundingBox())!;
      const grip = (await handle(page).boundingBox())!;
      expect(grip.x + grip.width).toBeLessThanOrEqual(card.x);
      await setMemory(page, -10);
      await expectTipAt(page, -10);
      // the whole strip the pointer can cover, away from its present place
      const hits = await page.evaluate<number>(
        `(() => { let n = 0; for (let y = 60; y < ${height}; y += 4) for (let x = 2; x < 70; x += 4) if (document.elementFromPoint(x, y)?.closest('[aria-label="Memory"]')) n++; return n; })()`,
      );
      expect(hits).toBe(0);
      const inColumn = (cell: string) =>
        page.evaluate<{ x: number; y: number } | null>(
          `(() => { const c = document.querySelector('[data-cell="${cell}"]'); const b = c.getBoundingClientRect(); const y = b.y + Math.min(b.height, ${height} - b.y) / 2; for (let x = 23; x < 66; x++) if (c.contains(document.elementFromPoint(x, y)) && c.contains(document.elementFromPoint(x + 6, y))) return { x: x + 6, y }; return null; })()`,
        );
      const security = (await inColumn('security'))!;
      expect(security.x).toBeLessThan(66);
      await page.mouse.click(security.x, security.y, { button: 'right' });
      await expect(page.getByRole('menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      const trash = (await inColumn('trash'))!;
      expect(trash.x).toBeLessThan(66);
      await page.touchscreen.tap(trash.x, trash.y);
      await expect(page.getByRole('dialog', { name: /trash/i })).toBeVisible();
    });
  });

test.describe('compact memory, slow server 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  const dragBy = async (page: Page, rows: number) => {
    const at = await middle(page, '[role="slider"]');
    const step = (await labelY(page, 1)) - (await labelY(page, 0));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y + rows * step, { steps: 5 });
    await page.mouse.up();
  };

  test('the released pointer stays until the echo; the lit number waits for it', async ({
    page,
  }) => {
    await spy(page, 700);
    await dragBy(page, 3);
    await page.waitForTimeout(300);
    expect(await memory(page)).toBe(0);
    await expectTipAt(page, 3);
    await expect(label(page, 0)).toHaveAttribute('data-current', 'true');
    await expect(label(page, 3)).toHaveAttribute('data-current', 'true');
    await expectTipAt(page, 3);
  });

  test('without an echo the pointer goes back to the memory', async ({ page }) => {
    await spy(page, 60_000);
    await dragBy(page, 3);
    await expect(handle(page)).toHaveAttribute('aria-valuenow', '3');
    await expect(handle(page)).toHaveAttribute('aria-valuenow', '0');
    await expectTipAt(page, 0);
  });

  test('arrow keys move the pointer the way they point and send at once', async ({ page }) => {
    await spy(page);
    await handle(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(handle(page)).toHaveAttribute('aria-valuetext', '1, your side');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(handle(page)).toHaveAttribute('aria-valuetext', "1, opponent's side");
    expect((await sent(page))!.map((a) => a.value)).toEqual([1, 0, -1]);
  });
});
