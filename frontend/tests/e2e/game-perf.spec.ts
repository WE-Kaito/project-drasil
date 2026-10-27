import { expect, test } from '@playwright/test';
import { loggedIn, startGame, type DevGame } from './gameFixtures';

/**
 * Perf smoke for the board (handbook D7 budget): 50 stacks on the battle area, CPU throttled 6×,
 * pointer swept over every stack. No long task over 50 ms, and no `GameCard` render at all
 * (`data-render-count` is a dev-only per-card render counter). Numbers go to the test output.
 */
test('hover sweep over 50 stacks at 6× CPU: no long task > 50 ms, zero card renders', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page, 'own');

  // Fixture: every main-deck card (hand, deck, security = 50) as its own battle-area stack.
  await page.evaluate(() => {
    const g = (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame;
    const s = g.getState();
    for (const c of [...s.hand, ...s.deck, ...s.security])
      g.sendAction({ type: 'moveCard', seat: 0, uid: c.uid, to: { kind: 'newStack' } });
  });
  const stacks = page.getByTestId('battle-row').locator(':scope > [data-stack-id]');
  await expect(stacks).toHaveCount(50);
  await page.waitForTimeout(500);

  // The e2e tsconfig has no DOM lib: page-side code goes in as strings. Only the own battle row's
  // cards count (the test-mode opponent's cards are on the board too).
  const renderCounts = () =>
    page.evaluate<Record<string, number>>(
      `Object.fromEntries([...document.querySelectorAll('[data-testid="battle-row"] [data-render-count]')].map((el) => [el.dataset.cardUid, Number(el.dataset.renderCount)]))`,
    );
  // Warm-up outside the measurement: the first hover mounts the details panel (and, on a cold dev
  // server, compiles its modules). The gate is about the steady-state sweep.
  await stacks.first().hover();
  await stacks.nth(1).hover();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);

  const before = await renderCounts();
  expect(Object.keys(before)).toHaveLength(50);

  await page.evaluate(`
    window.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__longTasks.push(e.duration);
    }).observe({ type: 'longtask' });
  `);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const area = page.getByTestId('battle-area');
  const box = (await area.boundingBox())!;
  const y = box.y + box.height * 0.55;
  // Sweep left → right; scroll the row in steps so every stack passes under the pointer.
  const scrollWidth = await area.evaluate((el) => el.scrollWidth);
  for (let scroll = 0; scroll < scrollWidth; scroll += Math.floor(box.width * 0.8)) {
    await area.evaluate((el, left) => el.scrollTo({ left }), scroll);
    for (let x = box.x + 10; x < box.x + box.width - 10; x += 20) await page.mouse.move(x, y);
  }
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  const longTasks = await page.evaluate<number[]>('window.__longTasks');
  const after = await renderCounts();
  const delta = Object.keys(before).reduce((sum, uid) => sum + (after[uid]! - before[uid]!), 0);
  const longest = longTasks.length ? Math.max(...longTasks) : 0;
  console.log(
    `[perf] long tasks: ${longTasks.length}, longest ${longest.toFixed(1)} ms; GameCard render delta ${delta}`,
  );
  expect(delta).toBe(0);
  expect(longest).toBeLessThanOrEqual(50);

  // Budget: adding an indicator commits no card either.
  await page.evaluate(() => {
    const g = (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame;
    const [a, b] = g.getState().battleArea;
    g.sendAction({
      type: 'addIndicator',
      seat: 0,
      fromCardId: a!.cards[0]!.uid,
      toCardId: b!.cards[0]!.uid,
      kind: 'effect',
    });
  });
  await expect(page.getByTestId('indicator-path')).toHaveCount(1);
  const afterIndicator = await renderCounts();
  const indicatorDelta = Object.keys(before).reduce(
    (sum, uid) => sum + (afterIndicator[uid]! - after[uid]!),
    0,
  );
  console.log(`[perf] GameCard render delta after addIndicator ${indicatorDelta}`);
  expect(indicatorDelta).toBe(0);

  // An effect highlight (the border beam, toggled outside React) commits no card either.
  await page.evaluate(() => {
    const g = (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame;
    const [, , c] = g.getState().battleArea;
    g.sendAction({ type: 'addHighlight', seat: 0, cardId: c!.cards[0]!.uid, kind: 'effect' });
  });
  await expect(page.locator('[data-effect-beam]')).toHaveCount(1);
  const afterBeam = await renderCounts();
  const beamDelta = Object.keys(before).reduce(
    (sum, uid) => sum + (afterBeam[uid]! - afterIndicator[uid]!),
    0,
  );
  console.log(`[perf] GameCard render delta after an effect highlight ${beamDelta}`);
  expect(beamDelta).toBe(0);

  // Log card references (divergence #67): hovering them (preview + details) at 6× CPU commits no
  // card and stays under the long-task budget. The 50 moves above are 50 log entries (deck and
  // security cards stay face down on the field: hidden, no reference).
  const log = page.getByRole('log', { name: 'Game log' });
  const refs = log.locator('[data-log-card]');
  expect(await refs.count()).toBeGreaterThanOrEqual(5);
  await refs.first().scrollIntoViewIfNeeded();
  const logBox = (await log.boundingBox())!;
  await page.evaluate('window.__longTasks = []');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  // Sweep down the visible part of the log over the start of every entry (names, hidden marks).
  const refBoxes = await log.getByTestId('log-entry').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x + 50, y: r.y + r.height / 2 };
    }),
  );
  for (const p of refBoxes.filter((p) => p.y > logBox.y && p.y < logBox.y + logBox.height))
    await page.mouse.move(p.x, p.y, { steps: 2 });
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const logTasks = await page.evaluate<number[]>('window.__longTasks');
  const afterLog = await renderCounts();
  const logDelta = Object.keys(before).reduce(
    (sum, uid) => sum + (afterLog[uid]! - afterBeam[uid]!),
    0,
  );
  const logLongest = logTasks.length ? Math.max(...logTasks) : 0;
  console.log(
    `[perf] log hover: long tasks ${logTasks.length}, longest ${logLongest.toFixed(1)} ms; GameCard render delta ${logDelta}`,
  );
  expect(logDelta).toBe(0);
  expect(logLongest).toBeLessThanOrEqual(50);
});

test('dragging pauses the background wave', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await loggedIn(page);
  await startGame(page);
  const wave = page.getByTestId('ascii-wave');
  await expect(wave).toHaveAttribute('data-paused', 'false');
  const card = page.getByTestId('hand').locator(':scope > [data-uid]').first();
  const b = (await card.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 30, b.y - 40, { steps: 6 });
  await expect(wave).toHaveAttribute('data-paused', 'true');
  await page.mouse.up();
  await expect(wave).toHaveAttribute('data-paused', 'false');
});
