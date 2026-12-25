import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  dealSoloSecurity,
  extendHand,
  loggedIn,
  SHOTS,
  startGame,
  type DevGame,
} from './gameFixtures';

/**
 * Attack / effect targeting (human 2026-10-27, ADR-048–050): "Attack…" / "Use effect on…" on an
 * own battle-area top card enter a targeting mode (crosshair cursor via `html[data-targeting]`,
 * valid targets marked with `data-target-id`); a click on a target adds an indicator that both
 * seats see (meteor link ≤ 1.2 s, then static; cleared after 3.5 s), the source beams red / blue.
 * Page-side code goes in as strings or untyped callbacks (the e2e tsconfig has no DOM lib).
 */

type Game = Omit<DevGame, 'getState'> & {
  getState: () => Omit<ReturnType<DevGame['getState']>, 'indicators'> & {
    indicators: { id: string; fromCardId: string; toCardId: string; kind: string }[];
    deck: { uid: string }[];
  };
};

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: Game }).__drasilGame.sendAction(a),
    action,
  );
const own = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Game }).__drasilGame.getState());

const renderCounts = (page: Page) =>
  page.evaluate<Record<string, number>>(
    `Object.fromEntries([...document.querySelectorAll('[data-render-count]')].map((el) => [el.dataset.cardUid, Number(el.dataset.renderCount)]))`,
  );
const commitDelta = (before: Record<string, number>, after: Record<string, number>) =>
  Object.keys(before).reduce((sum, uid) => sum + ((after[uid] ?? before[uid]!) - before[uid]!), 0);

const targeting = (page: Page) =>
  page.evaluate(`document.documentElement.dataset.targeting ?? null`);
const cursor = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate(
      (el) =>
        (
          globalThis as unknown as { getComputedStyle: (e: unknown) => { cursor: string } }
        ).getComputedStyle(el).cursor,
    );
/** Ids of every element currently marked as a valid target. */
const markedIds = (page: Page) =>
  page.evaluate<string[]>(
    `[...document.querySelectorAll('[data-target-id]')].map((el) => el.dataset.targetId)`,
  );

/** Wrapper of a registered card image (what a card target / beam is set on). */
const wrapper = (page: Page, uid: string) => page.locator(`:has(> img[data-card-uid="${uid}"])`);
const oppTokenUid = (page: Page) =>
  page
    .locator('[data-testid="opp-stack"] img[data-card-uid]')
    .first()
    .getAttribute('data-card-uid');

interface Field {
  /** Top card of stack 0 (two cards). */
  top: string;
  /** The card under it. */
  under: string;
  /** Lone card of stack 1. */
  single: string;
}

/** Two own stacks: [0] two cards, [1] one card; one card in the breeding area via hatch. */
async function setupField(page: Page): Promise<Field> {
  const s = await own(page);
  const [a, b, c] = s.hand;
  for (const card of [a, b])
    await send(page, { type: 'moveCard', seat: 0, uid: card!.uid, to: { kind: 'newStack' } });
  await expect(page.getByTestId('board-stack')).toHaveCount(2);
  const stacks = (await own(page)).battleArea;
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: c!.uid,
    to: { kind: 'stack', stackId: stacks[0]!.id, position: 'top' },
  });
  await send(page, { type: 'hatch', seat: 0 });
  await expect(page.getByTestId('breeding-area').locator('[data-uid]')).toHaveCount(1);
  return { top: c!.uid, under: a!.uid, single: b!.uid };
}

async function openMenu(page: Page, uid: string) {
  await page.locator(`[data-uid="${uid}"]`).first().click({ button: 'right' });
}

async function enter(page: Page, uid: string, kind: 'attack' | 'effect') {
  await openMenu(page, uid);
  await page
    .getByRole('menuitem', { name: kind === 'attack' ? 'Attack…' : 'Use effect on…' })
    .click();
  await expect.poll(() => targeting(page)).toBe(kind);
}

/** Start / end of the indicator path, relative to the board, and a target rect's centre. */
async function pathEnds(page: Page) {
  const d = (await page.getByTestId('indicator-path').first().getAttribute('d')) ?? '';
  const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  return { from: { x: nums[0]!, y: nums[1]! }, to: { x: nums.at(-2)!, y: nums.at(-1)! } };
}
async function centerIn(page: Page, target: Locator) {
  const board = (await page.getByTestId('game-board').boundingBox())!;
  const r = (await target.boundingBox())!;
  return { x: r.x + r.width / 2 - board.x, y: r.y + r.height / 2 - board.y };
}
/**
 * Clicks a zone in the middle of its top edge. Not in a corner of its bounding box: on the tilted
 * compact table the zone is a trapezoid (the left column's far corner lies ≈ 12 px inside that
 * box, divergence #135), so the box's corner is empty board and cancels the targeting.
 */
async function clickNearTop(zone: Locator) {
  const { width } = (await zone.boundingBox())!;
  await zone.click({ position: { x: width / 2, y: 4 }, force: true });
}
const near = (a: { x: number; y: number }, b: { x: number; y: number }, tol = 2) =>
  Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

for (const size of [
  { width: 1920, height: 1080, tag: '1920x1080' },
  { width: 667, height: 375, tag: '667x375' },
]) {
  test.describe(`indicator targeting ${size.tag}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test.beforeEach(async ({ page }) => {
      await loggedIn(page);
      await startGame(page, 'own');
    });

    test('menu entries only on own battle-area top cards', async ({ page }) => {
      const f = await setupField(page);
      for (const uid of [f.top, f.single]) {
        await openMenu(page, uid);
        await expect(page.getByRole('menuitem', { name: 'Attack…' })).toBeVisible();
        await expect(page.getByRole('menuitem', { name: 'Use effect on…' })).toBeVisible();
        await page.keyboard.press('Escape');
      }
      const breeding = await page
        .getByTestId('breeding-area')
        .locator('[data-uid]')
        .first()
        .getAttribute('data-uid');
      const hand = (await own(page)).hand[0]!.uid;
      for (const uid of [f.under, breeding!, hand]) {
        // The under card shows only its lowest strip below the top card; the compact hand,
        // extended, only its top part (the page never scrolls, divergence #72).
        if (uid === hand && page.viewportSize()!.height < 600) await extendHand(page);
        const el = page.locator(`[data-uid="${uid}"]`).first();
        const box = (await el.boundingBox())!;
        await el.click({
          button: 'right',
          force: true,
          position: { x: box.width / 2, y: uid === hand ? 8 : box.height - 4 },
        });
        await expect(page.getByRole('menu')).toBeVisible();
        await expect(page.getByRole('menuitem', { name: 'Attack…' })).toHaveCount(0);
        await expect(page.getByRole('menuitem', { name: 'Use effect on…' })).toHaveCount(0);
        await page.keyboard.press('Escape');
      }
    });

    test('attack on a Digimon: cursor, targets, link, red beam, auto-clear, no card commits', async ({
      page,
    }) => {
      const f = await setupField(page);
      const token = (await oppTokenUid(page))!;
      await page.waitForTimeout(300);
      const before = await renderCounts(page);
      await enter(page, f.top, 'attack');
      expect(await cursor(page, 'body')).toContain('crosshair-red.cur');
      expect(await cursor(page, `[data-uid="${f.single}"]`)).toContain('crosshair-red.cur');
      // Valid: the opponent token (top card) and the opponent security as a whole; nothing own.
      expect((await markedIds(page)).sort()).toEqual([token, 'zone:1:security'].sort());
      await expect(page.locator('[data-opp-cell="security"]')).toHaveAttribute(
        'data-target-id',
        'zone:1:security',
      );
      await expect(wrapper(page, token)).toHaveAttribute('data-target-id', token);
      await expect(page.getByTestId('targeting-chip')).toBeVisible();
      await wrapper(page, token).hover({ force: true });
      const hovered = await wrapper(page, token).evaluate(
        (el) =>
          (
            globalThis as unknown as { getComputedStyle: (e: unknown) => { boxShadow: string } }
          ).getComputedStyle(el).boxShadow,
      );
      expect(hovered).not.toBe('none');
      await page.screenshot({ path: `${SHOTS}/i-targeting-attack-${size.tag}.png` });
      // Entering the mode committed no card.
      expect(commitDelta(before, await renderCounts(page))).toBe(0);

      await wrapper(page, token).click({ force: true });
      const added = Date.now();
      await expect.poll(() => targeting(page)).toBeNull();
      await expect(page.locator('[data-target-id]')).toHaveCount(0);
      const s = await own(page);
      expect(s.indicators).toHaveLength(1);
      expect(s.indicators[0]).toMatchObject({ fromCardId: f.top, toCardId: token, kind: 'attack' });
      await expect(page.getByTestId('indicator-path')).toHaveCount(1);
      await expect(page.locator('g[data-indicator][data-kind="attack"]')).toHaveCount(1);
      // Meteor: one run of at most 1.2 s.
      const meteor = await page
        .locator('.indicator-meteor')
        .first()
        .evaluate((el) =>
          (
            el as unknown as {
              getAnimations: () => {
                effect: { getTiming: () => { duration: number; iterations: number } };
              }[];
            }
          )
            .getAnimations()
            .map((a) => a.effect.getTiming()),
        );
      expect(meteor).toHaveLength(1);
      expect(meteor[0]!.duration).toBeLessThanOrEqual(1200);
      expect(meteor[0]!.iterations).toBe(1);
      await page.waitForTimeout(Math.max(0, 400 - (Date.now() - added)));
      await page.mouse.move(2, 2);
      await page.screenshot({ path: `${SHOTS}/i-attack-digimon-meteor-${size.tag}.png` });
      // Link between the two rendered rects.
      const ends = await pathEnds(page);
      expect(
        near(ends.from, await centerIn(page, page.locator(`img[data-card-uid="${f.top}"]`))),
      ).toBe(true);
      expect(
        near(ends.to, await centerIn(page, page.locator(`img[data-card-uid="${token}"]`))),
      ).toBe(true);
      // Source beams red, target ring.
      await expect(wrapper(page, f.top)).toHaveAttribute('data-beam-kind', 'attack');
      await expect(wrapper(page, f.top)).toHaveAttribute('data-effect-beam');
      await expect(wrapper(page, token)).toHaveAttribute('data-aimed', 'attack');
      await page.waitForTimeout(Math.max(0, 1500 - (Date.now() - added)));
      expect(
        await page
          .locator('.indicator-meteor')
          .first()
          .evaluate(
            (el) =>
              (el as unknown as { getAnimations: () => { playState: string }[] })
                .getAnimations()
                .filter((a) => a.playState === 'running').length,
          ),
      ).toBe(0);
      await page.screenshot({ path: `${SHOTS}/i-attack-digimon-static-${size.tag}.png` });
      // Adding the indicator committed no card.
      expect(commitDelta(before, await renderCounts(page))).toBe(0);
      // Auto-clear after 3.5 s: link, beam and ring go.
      await expect(page.getByTestId('indicator-path')).toHaveCount(0, { timeout: 4000 });
      expect(Date.now() - added).toBeGreaterThan(3300);
      await expect(page.locator('[data-effect-beam]')).toHaveCount(0);
      await expect(page.locator('[data-aimed]')).toHaveCount(0);
    });

    test('attack on the security stack as a whole', async ({ page }) => {
      const f = await setupField(page);
      await enter(page, f.top, 'attack');
      const sec = page.locator('[data-opp-cell="security"]');
      await clickNearTop(sec);
      await expect
        .poll(async () => (await own(page)).indicators[0]?.toCardId)
        .toBe('zone:1:security');
      await expect(page.getByTestId('indicator-path')).toHaveCount(1);
      await expect(sec).toHaveAttribute('data-aimed', 'attack');
      const ends = await pathEnds(page);
      expect(near(ends.to, await centerIn(page, sec))).toBe(true);
      await page.mouse.move(2, 2);
      await page.waitForTimeout(1300);
      await page.screenshot({ path: `${SHOTS}/i-attack-security-${size.tag}.png` });
    });

    test('effect: cursor, targets, trash and battle area as a whole, blue beam', async ({
      page,
    }) => {
      const f = await setupField(page);
      const token = (await oppTokenUid(page))!;
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: (await own(page)).hand[0]!.uid,
        to: { kind: 'pile', zone: 'trash', position: 'top' },
      });
      await enter(page, f.top, 'effect');
      expect(await cursor(page, 'body')).toContain('crosshair-blue.cur');
      const ids = await markedIds(page);
      const s = await own(page);
      for (const id of [
        f.under,
        f.single,
        token,
        ...s.hand.map((c) => c.uid),
        ...s.security.map((c) => c.uid),
        'zone:0:trash',
        'zone:1:trash',
        'zone:0:battleArea',
        'zone:1:battleArea',
      ])
        expect(ids).toContain(id);
      expect(ids).not.toContain(f.top);
      expect(ids).not.toContain('zone:1:security');
      for (const c of s.deck.slice(0, 3)) expect(ids).not.toContain(c.uid);
      // Opponent hand cards are targets but stay face down.
      const oppHand = page.locator('[data-testid="opp-hand"] img[data-card-uid]');
      expect(await oppHand.count()).toBeGreaterThan(0);
      const oppHandUid = (await oppHand.first().getAttribute('data-card-uid'))!;
      expect(ids).toContain(oppHandUid);
      await expect(oppHand.first()).toHaveAttribute('data-face-up', 'false');
      await page.screenshot({ path: `${SHOTS}/i-targeting-effect-${size.tag}.png` });

      // Effect on the opponent's trash.
      await clickNearTop(page.locator('[data-opp-cell="trash"]'));
      await expect.poll(async () => (await own(page)).indicators[0]?.toCardId).toBe('zone:1:trash');
      await expect(page.locator('g[data-indicator][data-kind="effect"]')).toHaveCount(1);
      await expect(wrapper(page, f.top)).toHaveAttribute('data-effect-beam');
      await expect(wrapper(page, f.top)).not.toHaveAttribute('data-beam-kind');
      await page.mouse.move(2, 2);
      await page.waitForTimeout(1300);
      await page.screenshot({ path: `${SHOTS}/i-effect-trash-${size.tag}.png` });

      // Effect on the opponent's battle area as a whole (empty space beside the token).
      await enter(page, f.top, 'effect');
      const area = page.locator('[data-opp-cell="battle"]');
      const ab = (await area.boundingBox())!;
      await area.click({ position: { x: ab.width * 0.12, y: ab.height * 0.5 }, force: true });
      await expect
        .poll(async () => (await own(page)).indicators.map((i) => i.toCardId))
        .toContain('zone:1:battleArea');
      await page.mouse.move(2, 2);
      await page.waitForTimeout(1300);
      await page.screenshot({ path: `${SHOTS}/i-effect-opp-battle-${size.tag}.png` });

      // Effect on a single card of the opponent's hand (never revealed).
      await enter(page, f.top, 'effect');
      await wrapper(page, oppHandUid).click({ force: true });
      await expect
        .poll(async () => (await own(page)).indicators.map((i) => i.toCardId))
        .toContain(oppHandUid);
      await expect(oppHand.first()).toHaveAttribute('data-face-up', 'false');
    });

    test('cancel paths: Escape, right-click, empty space, chip ×, source; drag and menus suspended', async ({
      page,
    }) => {
      const f = await setupField(page);
      const cancelled = async () => {
        await expect.poll(() => targeting(page)).toBeNull();
        await expect(page.locator('[data-target-id]')).toHaveCount(0);
        await expect(page.getByTestId('targeting-chip')).toHaveCount(0);
        expect((await own(page)).indicators).toHaveLength(0);
      };
      await enter(page, f.top, 'attack');
      await page.keyboard.press('Escape');
      await cancelled();

      await enter(page, f.top, 'effect');
      await page.locator(`[data-uid="${f.single}"]`).click({ button: 'right' });
      await cancelled();
      await expect(page.getByRole('menu')).toHaveCount(0);

      // Empty space (the own deck is no target): cancels, and the click does not draw.
      const deckCount = (await own(page)).deck.length;
      await enter(page, f.top, 'attack');
      await page.getByTestId('deck').click({ force: true });
      await cancelled();
      expect((await own(page)).deck.length).toBe(deckCount);

      await enter(page, f.top, 'attack');
      await page.getByTestId('targeting-cancel').click();
      await cancelled();

      await enter(page, f.top, 'effect');
      await page.locator(`[data-uid="${f.top}"]`).click({ force: true });
      await cancelled();

      // Drag suspended while targeting: a mouse drag of a hand card moves nothing.
      await enter(page, f.top, 'effect');
      const hand = (await own(page)).hand;
      const card = page.locator(`[data-uid="${hand[0]!.uid}"]`);
      const box = (await card.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y - 120, { steps: 8 });
      expect(await page.evaluate(`document.documentElement.dataset.dragging ?? null`)).toBeNull();
      await page.mouse.up();
      expect((await own(page)).hand.length).toBe(hand.length);
    });
  });
}

test.describe('indicator log 1920×1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('attacks and effects are logged with hoverable card refs; hidden targets stay ❔', async ({
    page,
  }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    // With security left the attack stays a plain attack (no finishing blow, #60 revision).
    await dealSoloSecurity(page);
    const f = await setupField(page);
    const token = (await oppTokenUid(page))!;
    const rows = page.locator('[data-testid="log-entry"][data-kind="indicator"]');

    await enter(page, f.top, 'attack');
    await page
      .locator('[data-opp-cell="security"]')
      .click({ position: { x: 4, y: 4 }, force: true });
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('⚔');
    await expect(rows.first()).toContainText('➟ Opp Security');

    await enter(page, f.top, 'attack');
    await wrapper(page, token).click({ force: true });
    await expect(rows).toHaveCount(2);
    const tokenRef = rows.nth(1).locator('[data-log-card]').nth(1);
    await expect(tokenRef).toBeVisible();

    // The source reference works like any log card: hover shows the floating preview.
    const sourceRef = rows.nth(1).locator('[data-log-card]').first();
    const preview = page.getByTestId('log-card-preview');
    await sourceRef.hover();
    await expect(preview).toHaveAttribute('data-visible', 'true');
    await page.mouse.move(2, 2);

    await enter(page, f.top, 'effect');
    const oppHand = (await page
      .locator('[data-testid="opp-hand"] img[data-card-uid]')
      .first()
      .getAttribute('data-card-uid'))!;
    await wrapper(page, oppHand).click({ force: true });
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(2)).toContainText('✨');
    await expect(rows.nth(2).getByTestId('log-card-hidden')).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/i-log-1920x1080.png` });
    // Timed clears write no line.
    await expect(page.getByTestId('indicator-path')).toHaveCount(0, { timeout: 5000 });
    await expect(rows).toHaveCount(3);
  });
});
