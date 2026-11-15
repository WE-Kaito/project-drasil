import { expect, test, type Locator, type Page } from '@playwright/test';
import { dealSoloSecurity, loggedIn, SHOTS, startGame, type DevGame } from './gameFixtures';

/**
 * Field card shadow + under edge (human 2026-10-27): every field card casts a short dark shadow
 * toward the screen bottom; a card with cards under it (`data-has-under`) shows a 1 px black line
 * flush on the outermost pixel row of its screen-bottom side (`.under-edge`, game.css): the
 * bottom when upright, bottom + right (corner-weighted) when suspended, the card's right side on
 * the own sideways security, and on the opponent's (−90°) also its right side: the screen top,
 * where its under cards peek out. Page-side code goes in as strings or untyped callbacks.
 */

type Win = { __drasilGame: DevGame & { relay: { commit: (a: unknown) => boolean } } };
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.sendAction(a), action);
/** The solo opponent (seat 1) only acts on the relay itself; dev hook. */
const commitOpp = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.relay.commit(a), action);
const own = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as Win).__drasilGame.getState());
const opp = (page: Page) =>
  page.evaluate(() => {
    const s = (globalThis as unknown as Win).__drasilGame.getState() as unknown as {
      game: {
        players: {
          hand: { uid: string }[];
          battleArea: { id: string; cards: { uid: string }[] }[];
        }[];
      };
    };
    return s.game.players[1]!;
  });

type Style = Record<string, string>;
const style = (loc: Locator, props: string[]) =>
  loc.evaluate((el, ps) => {
    const cs = (
      globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
    ).getComputedStyle(el);
    return Object.fromEntries(ps.map((p) => [p, cs[p]!]));
  }, props) as Promise<Style>;
const edgeStyle = (loc: Locator) =>
  style(loc.locator(':scope > .under-edge'), [
    'backgroundSize',
    'backgroundPosition',
    'backgroundImage',
    'borderBottomWidth',
    'borderRightWidth',
    'maskImage',
  ]);
const wrapperOf = (page: Page, uid: string) => page.locator(`:has(> img[data-card-uid="${uid}"])`);
const shadowOf = async (page: Page, uid: string) =>
  (await style(page.locator(`img[data-card-uid="${uid}"]`), ['boxShadow'])).boxShadow!;

/**
 * Own: stack 0 = two cards, stack 1 = two cards suspended, stack 2 = one card; two cards in the
 * trash. Opponent: a card on its token, a suspended two-card stack, two cards in its trash.
 */
async function setup(page: Page) {
  const s = await own(page);
  const [a, b, c, d, e] = s.hand;
  for (const card of [a, b, c])
    await send(page, { type: 'moveCard', seat: 0, uid: card!.uid, to: { kind: 'newStack' } });
  await expect(page.getByTestId('board-stack')).toHaveCount(3);
  const stacks = (await own(page)).battleArea;
  for (const [card, stack] of [
    [d, stacks[0]],
    [e, stacks[1]],
  ] as const)
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: card!.uid,
      to: { kind: 'stack', stackId: stack!.id, position: 'top' },
    });
  await send(page, { type: 'toggleSuspend', seat: 0, stackId: stacks[1]!.id });
  for (const card of s.deck.slice(0, 2))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: card.uid,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });

  const o = await opp(page);
  const [oa, ob, oc, od, oe] = o.hand;
  const token = o.battleArea[0]!;
  const top = (uid: string, stackId: string) => ({
    type: 'moveCard',
    seat: 1,
    uid,
    to: { kind: 'stack', stackId, position: 'top' },
  });
  await commitOpp(page, top(oa!.uid, token.id));
  await commitOpp(page, { type: 'moveCard', seat: 1, uid: ob!.uid, to: { kind: 'newStack' } });
  const oStack = (await opp(page)).battleArea[1]!;
  await commitOpp(page, top(oc!.uid, oStack.id));
  await commitOpp(page, { type: 'toggleSuspend', seat: 1, stackId: oStack.id });
  for (const card of [od, oe])
    await commitOpp(page, {
      type: 'moveCard',
      seat: 1,
      uid: card!.uid,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
  await expect(page.getByTestId('opp-stack')).toHaveCount(2);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  return {
    bottom: a!.uid,
    top: d!.uid,
    suspBottom: b!.uid,
    suspTop: e!.uid,
    single: c!.uid,
    oppTokenTop: oa!.uid,
    oppSuspTop: oc!.uid,
  };
}

const NORMAL = { backgroundSize: '100% 1px', backgroundPosition: '50% 100%' };

test.describe('field card edges 1920×1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('data-has-under only on cards with cards under them; edge side per rotation', async ({
    page,
  }) => {
    // The solo opponent starts without security (#60 revision): deal it for this check.
    await dealSoloSecurity(page);
    const ids = await setup(page);
    const battle = page.getByTestId('battle-area');
    const wrap = (uid: string) => battle.locator(`[data-uid="${uid}"]`);

    // stacks: only cards above the lowest
    await expect(wrap(ids.top)).toHaveAttribute('data-has-under', 'true');
    for (const uid of [ids.bottom, ids.suspBottom, ids.single]) {
      await expect(wrap(uid)).not.toHaveAttribute('data-has-under');
      await expect(wrap(uid).locator('.under-edge')).toHaveCount(0);
    }
    // flush with the card box (no inset), on the card's radius
    expect(
      await style(wrap(ids.top).locator('.under-edge'), ['top', 'left', 'borderTopLeftRadius']),
    ).toEqual({ top: '0px', left: '0px', borderTopLeftRadius: '5px' });
    const [card, edge] = await Promise.all([
      // the card image itself, not the SICK overlay (#128: auto-SICK on play makes it sick)
      wrap(ids.top).locator('img[data-card-uid]').boundingBox(),
      wrap(ids.top).locator('.under-edge').boundingBox(),
    ]);
    expect(edge).toEqual(card);
    expect(await edgeStyle(wrap(ids.top))).toMatchObject({
      ...NORMAL,
      borderBottomWidth: '0px',
      maskImage: 'none',
    });
    // suspended top card: bottom + right border, faded from the bottom-right corner
    await expect(wrap(ids.suspTop)).toHaveAttribute('data-has-under', 'true');
    expect(await edgeStyle(wrap(ids.suspTop))).toMatchObject({
      backgroundImage: 'none',
      borderBottomWidth: '1px',
      borderRightWidth: '1px',
    });
    expect((await edgeStyle(wrap(ids.suspTop))).maskImage).toContain('at 100% 100%');

    // hand cards: every card but the first lies over its predecessor
    // (human 2026-11-05; details in "hand card edges" below)
    const handN = await page.getByTestId('hand').locator(':scope > [data-uid]').count();
    await expect(page.getByTestId('hand').locator(':scope > [data-has-under]')).toHaveCount(
      Math.max(handN - 1, 0),
    );

    // piles: deck / egg deck / trash with more than one card
    await expect(page.getByTestId('deck')).toHaveAttribute('data-has-under', 'true');
    await expect(page.getByTestId('egg-deck')).toHaveAttribute('data-has-under', 'true');
    expect(await edgeStyle(page.getByTestId('deck'))).toMatchObject(NORMAL);
    const trashTop = page.getByTestId('trash').locator('[data-uid]');
    await expect(trashTop).toHaveAttribute('data-has-under', 'true');
    expect(await edgeStyle(trashTop)).toMatchObject(NORMAL);

    // own security (turned +90°): every card but the lowest, on the card's right side
    const slots = page.getByTestId('security-slot').locator('[data-uid]');
    await expect(slots).toHaveCount(5);
    await expect(page.getByTestId('security').locator('[data-has-under]')).toHaveCount(4);
    const secTop = page.locator('[data-security-top] [data-uid]');
    await expect(secTop).toHaveAttribute('data-has-under', 'true');
    expect(await edgeStyle(secTop)).toMatchObject({
      backgroundSize: '1px 100%',
      backgroundPosition: '100% 50%',
    });

    // opponent: stacks like the own, security (−90°) on the card's right side = the screen top,
    // where its under cards peek out (human 2026-10-27), piles
    const oppWrap = (uid: string) => wrapperOf(page, uid);
    await expect(oppWrap(ids.oppTokenTop)).toHaveAttribute('data-has-under', 'true');
    expect(await edgeStyle(oppWrap(ids.oppTokenTop))).toMatchObject(NORMAL);
    expect(await edgeStyle(oppWrap(ids.oppSuspTop))).toMatchObject({
      borderBottomWidth: '1px',
      borderRightWidth: '1px',
    });
    await expect(page.getByTestId('opp-stack').locator('[data-has-under]')).toHaveCount(2);
    await expect(page.getByTestId('opp-security').locator('[data-has-under]')).toHaveCount(4);
    const oppSec = page.getByTestId('opp-security').locator('[data-has-under]').last();
    expect(await edgeStyle(oppSec)).toMatchObject({
      backgroundSize: '1px 100%',
      backgroundPosition: '100% 50%',
    });
    for (const zone of ['deck', 'eggDeck', 'trash'])
      await expect(page.getByTestId(`opp-${zone}`)).toHaveAttribute('data-has-under', 'true');
    expect(await edgeStyle(page.getByTestId('opp-trash'))).toMatchObject(NORMAL);

    // the shadow points to the screen bottom
    expect(await shadowOf(page, ids.top)).toContain('rgba(0, 0, 0, 0.75) 0px 1px 2px');
    expect(await shadowOf(page, ids.suspTop)).toContain('rgba(0, 0, 0, 0.75) 0.5px 0.866px 2px');
    const secUid = await page
      .locator('[data-security-top] img[data-card-uid]')
      .getAttribute('data-card-uid');
    expect(await shadowOf(page, secUid!)).toContain('rgba(0, 0, 0, 0.75) 1px 0px 2px');
    const oppSecUid = await oppSec.locator('img').getAttribute('data-card-uid');
    expect(await shadowOf(page, oppSecUid!)).toContain('rgba(0, 0, 0, 0.75) -1px 0px 2px');
    expect(
      (await style(page.getByTestId('deck').locator('img'), ['boxShadow'])).boxShadow,
    ).toContain('0px 1px 2px');

    await page.screenshot({ path: `${SHOTS}/g-desktop-board.png` });
    await page.getByTestId('security').screenshot({ path: `${SHOTS}/g-desktop-security-own.png` });
    await page
      .getByTestId('opp-security')
      .screenshot({ path: `${SHOTS}/g-desktop-security-opp.png` });
  });
});

test.describe('field card edges close-ups ×3', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 3 });

  test('normal stack edge, suspended corner, security edge', async ({ page }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    const ids = await setup(page);
    const battle = page.getByTestId('battle-area');
    const clipAround = async (loc: Locator, path: string, pad = 14) => {
      const b = (await loc.boundingBox())!;
      await page.screenshot({
        path: `${SHOTS}/${path}`,
        clip: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad },
      });
    };
    await clipAround(
      battle.locator(`[data-uid="${ids.bottom}"]`).locator('..'),
      'g-zoom-stack.png',
    );
    await clipAround(battle.locator(`[data-uid="${ids.suspTop}"]`), 'g-zoom-suspended.png');
    await clipAround(page.locator('[data-security-top] [data-uid]'), 'g-zoom-security.png');
    await clipAround(page.getByTestId('opp-security'), 'g-zoom-security-opp.png', 2);
    await clipAround(page.getByTestId('deck'), 'g-zoom-deck.png');
  });
});

test('field card edges on the tilted compact table 667×375', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await loggedIn(page);
  await startGame(page, 'own');
  const ids = await setup(page);
  await expect(page.locator(`[data-testid="battle-area"] [data-uid="${ids.top}"]`)).toHaveAttribute(
    'data-has-under',
    'true',
  );
  await expect(page.getByTestId('security').locator('[data-has-under]')).toHaveCount(4);
  await page.screenshot({ path: `${SHOTS}/g-compact.png` });
});

/** Fills the own hand (from the own deck) and the opponent's (from theirs) up to `n` cards. */
async function fillHands(page: Page, n: number) {
  const s = (await own(page)) as unknown as { hand: unknown[]; deck: { uid: string }[] };
  for (const c of s.deck.slice(0, n - s.hand.length))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
  const o = (await opp(page)) as unknown as { hand: unknown[]; deck: { uid: string }[] };
  for (const c of o.deck.slice(0, n - o.hand.length))
    await commitOpp(page, {
      type: 'moveCard',
      seat: 1,
      uid: c.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
}

/**
 * Hand cards (human 2026-11-05): every card but the first lies over its predecessor, so its under
 * edge is on that (overlap) side, flush with the card: rows run left → right (the deck right of
 * the hand) — the LEFT side; the compact arch too since the columns swapped (#135; before, it ran
 * right → left with the edge on the RIGHT side). Own and opponent hand.
 */
test.describe('hand card edges on the overlap side (human 2026-11-05)', () => {
  test.use({ deviceScaleFactor: 3 });
  for (const [w, h, side] of [
    [1920, 1080, 'left'],
    [667, 375, 'left'],
  ] as const)
    test(`${w}×${h}: own and opponent hand, the edge on each upper card's ${side} side`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      await fillHands(page, 12);
      await page.mouse.move(1, 1);
      // (deck → hand moves fly in; the landed cards and their edges stay hidden until then)
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 5000 });
      await expect(page.locator('[data-flight-hidden]')).toHaveCount(0);
      for (const [rowId, cardSel] of [
        ['hand', ':scope > [data-uid]'],
        ['opp-hand', ':scope > div'],
      ] as const) {
        const cards = page.getByTestId(rowId).locator(cardSel);
        await expect(cards).toHaveCount(12);
        // DOM = hand order; the first card (at the far end from the deck) has nothing under it
        await expect(cards.first()).not.toHaveAttribute('data-has-under');
        await expect(cards.first().locator('.under-edge')).toHaveCount(0);
        for (let i = 1; i < 12; i++) {
          const card = cards.nth(i);
          await expect(card).toHaveAttribute('data-has-under', 'true');
          expect(await edgeStyle(card), `${rowId} ${i}`).toMatchObject({
            backgroundSize: '1px 100%',
            backgroundPosition: side === 'left' ? '0% 50%' : '100% 50%',
          });
          // flush with the card image (wherever the card sits in its slot)
          const [img, edge] = await Promise.all([
            card.locator('img').first().boundingBox(),
            card.locator(':scope > .under-edge').boundingBox(),
          ]);
          for (const k of ['x', 'y', 'width', 'height'] as const)
            expect(Math.abs(edge![k] - img![k]), `${rowId} ${i} ${k}`).toBeLessThanOrEqual(1);
        }
      }
      // zoomed crop of a few overlapping own hand cards
      const a = (await page
        .getByTestId('hand')
        .locator(':scope > [data-uid]')
        .nth(7)
        .boundingBox())!;
      const b = (await page
        .getByTestId('hand')
        .locator(':scope > [data-uid]')
        .nth(4)
        .boundingBox())!;
      const top = Math.max(0, Math.min(a.y, b.y) - 6);
      const [l, r] = [Math.min(a.x, b.x), Math.max(a.x + a.width, b.x + b.width)];
      await page.screenshot({
        path: `${SHOTS}/g-zoom-hand-${w}x${h}.png`,
        clip: {
          x: l - 6,
          y: top,
          width: r - l + 12,
          height: Math.min(h - top, Math.max(a.height, b.height) + 12),
        },
      });
    });
});
