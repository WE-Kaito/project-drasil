import { applyAction, indexCards, resolveCard, type Action, type GameState } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import {
  APPMON,
  CARDS,
  FIXTURE_DECK,
  dealSoloSecurity,
  extendHand,
  loggedIn,
  startGame,
} from './gameFixtures';

/*
 * Opponent cards (human 2026-11-05, divergence #92): every face-up opponent card is inspectable
 * (hover / click → details, through the hoverStore bridge), face-down ones never leak their face;
 * every opponent card (also face down) has a "Target Card" menu; a click on the opponent's trash
 * opens it read-only (only "Target Card" per card); every own field card has "Target Card".
 * Spectators inspect, but get no menus.
 */

type C = { uid: string; cardId: string; faceUp: boolean };
type Stack = { id: string; cards: C[]; linked: C[] };
type P = {
  hand: C[];
  deck: C[];
  security: C[];
  trash: C[];
  reveal: C[];
  battleArea: Stack[];
  breedingArea: Stack | null;
};
type Store = {
  seat: 0 | 1;
  game: { players: [P, P]; highlights: { cardId: string; kind: string }[] };
};
type Dev = { sendAction: (a: Record<string, unknown>) => void; getState: () => Store };

const store = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.getState());
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: Dev }).__drasilGame.sendAction(a),
    action,
  );

/** The details column's big image (absent while nothing is hovered or selected). */
const detailsImage = (page: Page) => page.getByTestId('details-image-box').locator('img');
const cardImg = (page: Page, uid: string) => page.locator(`img[data-card-uid="${uid}"]`);
const menuItems = (page: Page, name: string) =>
  page.getByRole('menu', { name }).locator('[data-menu-panel] [role="menuitem"]');
const nameOf = (cardId: string) => CARDS.find((c) => c.uniqueCardNumber === cardId)?.name;

test.describe('/playground (solo opponent)', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  /**
   * The solo opponent (seat 1; the local relay accepts no seat-1 actions): hand dealt face down,
   * a blank token face up on its battle area; its security (none at start since the #60 revision)
   * dealt through the DEV hook.
   */
  async function opponentBoard(page: Page) {
    await loggedIn(page);
    await startGame(page, 'own');
    await dealSoloSecurity(page);
    const opp = (await store(page)).game.players[1];
    const token = opp.battleArea[0]!.cards[0]!;
    await expect(cardImg(page, token.uid)).toHaveAttribute('data-face-up', 'true');
    return { field: token, hand: opp.hand[0]!, security: opp.security[0]! };
  }

  test('hover / click on a face-up opponent card fills the details; face-down never', async ({
    page,
  }) => {
    const o = await opponentBoard(page);
    await expect(detailsImage(page)).toHaveCount(0);

    // the face-down hand / security cards leak nothing (nothing selected yet)
    for (const testId of ['opp-hand', 'opp-security']) {
      const img = page.getByTestId(testId).locator('img[data-card-uid]').first();
      await expect(img).toHaveAttribute('data-face-up', 'false');
      // no card id in the DOM, the generic alt
      await expect(img).not.toHaveAttribute('data-card-id', /.+/);
      await expect(img).toHaveAttribute('alt', 'Card back');
      await img.hover({ force: true });
      await page.waitForTimeout(150);
      await expect(detailsImage(page)).toHaveCount(0);
      await img.click({ force: true });
      await page.mouse.move(5, 5);
      await page.waitForTimeout(300);
      await expect(detailsImage(page)).toHaveCount(0);
    }

    // the token: hover shows it, a click selects it (stays after the pointer leaves)
    const token = cardImg(page, o.field.uid);
    const alt = (await token.getAttribute('alt'))!;
    await token.hover();
    await expect(detailsImage(page)).toHaveAttribute('alt', alt);
    await page.mouse.move(5, 5);
    await expect(detailsImage(page)).toHaveCount(0);
    await token.click();
    await page.mouse.move(5, 5);
    await expect(detailsImage(page)).toHaveAttribute('alt', alt);
  });

  test('Target Card on the opponent token, a face-down hand and security card', async ({
    page,
  }) => {
    const o = await opponentBoard(page);
    await cardImg(page, o.field.uid).click({ button: 'right' });
    await expect(menuItems(page, 'Opponent card')).toHaveText(['Target Card']);
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect
      .poll(async () => (await store(page)).game.highlights)
      .toContainEqual({ cardId: o.field.uid, kind: 'target' });
    // the opponent stack glows like an own one
    await expect(page.getByTestId('opp-stack')).toHaveAttribute('data-highlight', 'target');

    const hand = cardImg(page, o.hand.uid);
    await hand.click({ button: 'right', force: true });
    await expect(menuItems(page, 'Opponent card')).toHaveText(['Target Card']);
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect
      .poll(async () => (await store(page)).game.highlights)
      .toContainEqual({ cardId: o.hand.uid, kind: 'target' });
    // targeting reveals nothing; the card back glows (#92)
    await expect(hand).toHaveAttribute('data-face-up', 'false');
    await expect(cardImg(page, o.hand.uid)).toHaveAttribute('data-card-target', '');
    // only one target at a time: the token's stack glow is gone
    await expect(page.getByTestId('opp-stack')).not.toHaveAttribute('data-highlight', /.*/);
    const line = page.getByTestId('log-entry').filter({ hasText: 'TARGETED' }).last();
    await expect(line).toBeAttached();
    await expect(line).not.toContainText(nameOf(o.hand.cardId)!);

    await cardImg(page, o.security.uid).click({ button: 'right', force: true });
    await expect(menuItems(page, 'Opponent card')).toHaveText(['Target Card']);
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect(cardImg(page, o.security.uid)).toHaveAttribute('data-card-target', '');
    await expect(cardImg(page, o.security.uid)).toHaveAttribute('data-face-up', 'false');
    await expect(cardImg(page, o.hand.uid)).not.toHaveAttribute('data-card-target', /.*/);
  });

  test('every own field card has Target Card (stack top + under, breeding, linked, reveal, visible security)', async ({
    page,
  }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    const s = (await store(page)).game.players[0];
    const [a, b] = s.hand;
    await send(page, { type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } });
    await expect(page.getByTestId('board-stack')).toHaveCount(1);
    const stackId = (await store(page)).game.players[0].battleArea[0]!.id;
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: b!.uid,
      to: { kind: 'stack', stackId, position: 'top' },
    });
    const app = s.deck.find((c) => c.cardId === APPMON)!.uid;
    await send(page, { type: 'attachLinked', seat: 0, uid: app, stackId });
    await send(page, { type: 'hatch', seat: 0 });
    await send(page, { type: 'revealFromDeck', seat: 0, position: 'top' });
    await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 4000 });
    const p = (await store(page)).game.players[0];

    const hasTarget = async (
      selector: string,
      menu: string,
      position?: { x: number; y: number },
    ) => {
      await page.locator(selector).first().click({ button: 'right', position, force: true });
      await expect(menuItems(page, menu)).toContainText(['Target Card']);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    };
    await hasTarget(`[data-uid="${b!.uid}"]`, 'Field card');
    await hasTarget(`[data-uid="${a!.uid}"]`, 'Field card', { x: 20, y: 8 });
    await hasTarget(`[data-uid="${p.breedingArea!.cards[0]!.uid}"]`, 'Field card');
    const slot = page.getByTestId('linked-card');
    const box = (await slot.boundingBox())!;
    await slot.click({ button: 'right', position: { x: box.width - 4, y: box.height / 2 } });
    await expect(menuItems(page, 'Linked card')).toContainText(['Target Card']);
    await page.keyboard.press('Escape');
    await hasTarget(`[data-uid="${p.reveal[0]!.uid}"]`, 'Revealed card');

    // security: only a card its owner can see
    await page.locator('[data-security-top] [data-uid]').click({ button: 'right' });
    await expect(menuItems(page, 'Security card')).not.toContainText(['Target Card']);
    await page.keyboard.press('Escape');
    await send(page, { type: 'flip', seat: 0, uid: p.security[0]!.uid });
    await page.locator('[data-security-top] [data-uid]').click({ button: 'right' });
    await expect(menuItems(page, 'Security card')).toContainText(['Target Card']);
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect
      .poll(async () => (await store(page)).game.highlights)
      .toContainEqual({ cardId: p.security[0]!.uid, kind: 'target' });
    await expect(cardImg(page, p.security[0]!.uid)).toHaveAttribute('data-card-target', '');

    // own hand card (#92): Target Card after Activate Effect; the card glows
    const handUid = p.hand[0]!.uid;
    await page.getByTestId('hand').locator(`[data-uid="${handUid}"]`).click({ button: 'right' });
    await expect(menuItems(page, 'Hand card')).toHaveText([
      'Activate Effect',
      'Target Card',
      'Show Card',
      'Show Stack',
      'Move to…',
    ]);
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect(cardImg(page, handUid)).toHaveAttribute('data-card-target', '');
    // and a revealed card
    await send(page, { type: 'addHighlight', seat: 0, cardId: p.reveal[0]!.uid, kind: 'target' });
    await expect(cardImg(page, p.reveal[0]!.uid)).toHaveAttribute('data-card-target', '');
    await expect(cardImg(page, handUid)).not.toHaveAttribute('data-card-target', /.*/);
  });
});

/**
 * The per-card target glow is actually painted (#92): a solid red frame inside the image box, the
 * image lifted over its neighbours, and the image not clipped away by its zone (its centre lies
 * inside every clipping ancestor and hit-tests to the image itself).
 */
async function expectVisibleGlow(img: ReturnType<Page['locator']>, what = '') {
  await expect(img).toHaveAttribute('data-card-target', '');
  const g = await img.evaluate((el) => {
    const w = globalThis as unknown as {
      getComputedStyle: (e: unknown) => Record<string, string>;
      document: { elementFromPoint: (x: number, y: number) => unknown };
      innerWidth: number;
      innerHeight: number;
    };
    const cs = w.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // hit-test the centre and four points halfway to the edges (inside the image also when the
    // compact table tilts it): the image is on top there, not a neighbour
    const at = (fx: number, fy: number) => [r.left + r.width * fx, r.top + r.height * fy];
    // (the compact hand reaches past the screen edge by design: only on-screen points count)
    const points = [
      at(0.5, 0.5),
      at(0.25, 0.5),
      at(0.75, 0.5),
      at(0.5, 0.25),
      at(0.5, 0.75),
    ].filter(([x, y]) => x! >= 0 && y! >= 0 && x! < w.innerWidth && y! < w.innerHeight);
    const hits = points.filter(([x, y]) => w.document.elementFromPoint(x!, y!) === el).length;
    let clipped = false;
    for (let a = el.parentElement; a; a = a.parentElement) {
      const o = w.getComputedStyle(a).overflow;
      if (o === 'visible') continue;
      const c = a.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cx < c.left || cx > c.right || cy < c.top || cy > c.bottom) clipped = true;
    }
    return {
      points: points.length,
      style: cs.outlineStyle,
      width: cs.outlineWidth,
      color: cs.outlineColor,
      z: cs.zIndex,
      hits,
      clipped,
    };
  });
  expect(g).toMatchObject({ style: 'solid', width: '3px', color: 'rgb(255, 23, 68)', z: '30' });
  expect(g.clipped).toBe(false);
  // lifted over its neighbours
  expect(g.points, what).toBeGreaterThanOrEqual(3);
  expect(g.hits, what).toBe(g.points);
}

for (const size of [
  { tag: 'desktop 1440', width: 1440, height: 900, touch: false },
  { tag: 'compact 667×375', width: 667, height: 375, touch: true },
]) {
  test.describe(`target glow on face-down cards, ${size.tag}`, () => {
    test.use({
      viewport: { width: size.width, height: size.height },
      hasTouch: size.touch,
      isMobile: size.touch,
    });

    test('own security, opponent hand and security: painted like a face-up card, face kept hidden', async ({
      page,
    }) => {
      await loggedIn(page);
      await startGame(page, 'own');
      await dealSoloSecurity(page);
      const s = (await store(page)).game;
      const cases = [
        s.players[0].security[0]!.uid,
        s.players[0].security[2]!.uid,
        s.players[1].hand[1]!.uid,
        s.players[1].security[0]!.uid,
        s.players[1].security[2]!.uid,
        // face up, for comparison
        s.players[0].hand[0]!.uid,
      ];
      for (const uid of cases) {
        // collapsed, the compact hand shows only the cards' tops
        if (size.touch && uid === cases.at(-1)) await extendHand(page);
        await send(page, { type: 'addHighlight', seat: 0, cardId: uid, kind: 'target' });
        await expectVisibleGlow(cardImg(page, uid), `case ${cases.indexOf(uid)}`);
      }
      for (const uid of cases.slice(0, 5))
        await expect(cardImg(page, uid)).toHaveAttribute('data-face-up', 'false');
    });

    test('a face-down card in the security Show Stack dialog glows too', async ({ page }) => {
      await loggedIn(page);
      await startGame(page, 'own');
      const sec = (await store(page)).game.players[0].security;
      await page.locator('[data-security-top] [data-uid]').click({ button: 'right' });
      await page.getByRole('menu', { name: 'Security card' }).getByText('Show Stack').click();
      const card = page.locator(`[data-list-uid="${sec[1]!.uid}"]`);
      await expect(card).toHaveAttribute('aria-label', 'Face-down card');
      await card.click({ button: 'right' });
      await page.getByRole('menu', { name: 'Card actions' }).getByText('Target Card').click();
      await expectVisibleGlow(card.locator('img'));
      await expect(card).toHaveAttribute('aria-label', 'Face-down card');
    });
  });
}

/* Online (DEV colyseus mock): the viewer is seat 1 ("Tamer"), Amy seat 0. */
const GAME_ID = 'g-opp-inspect';
const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };
function runningGame(): GameState {
  const main = [...FIXTURE_DECK.main];
  const egg = [...FIXTURE_DECK.egg];
  let s = startedGame(main, egg, main, egg);
  const apply = (a: Action) => (s = applyAction(s, a, ctx).state);
  apply({ type: 'setBootStage', seat: 0, stage: 3 });
  for (const seat of [0, 1] as const) {
    const [a, b] = s.players[seat].hand;
    apply({ type: 'moveCard', seat, uid: a!.uid, to: { kind: 'newStack' } });
    apply({
      type: 'moveCard',
      seat,
      uid: b!.uid,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
  }
  // only one seat can reveal at a time: Amy (seat 0, the viewer's opponent)
  const c = s.players[0].hand[0]!;
  apply({
    type: 'moveCard',
    seat: 0,
    uid: c.uid,
    to: { kind: 'pile', zone: 'reveal', position: 'top' },
  });
  return s;
}
const STATE = runningGame();
function scenario(me: 'seat' | 'spectator'): GameScenario {
  const seat = (id: string, name: string) => ({
    ...seatInfo(id, name, 'pteromon', 'Fixture Deck'),
    mulliganDecided: true,
  });
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: { seq: 9, state: STATE },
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
const actions = async (page: Page) =>
  ((await sent(page)) as { action?: Record<string, unknown> }[])
    .map((x) => x.action)
    .filter((a) => a !== undefined);

test.describe('online', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('seated: field, reveal and trash cards inspectable; face-down hand not', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    const amy = STATE.players[0];
    const field = amy.battleArea[0]!.cards[0]!;
    const reveal = amy.reveal[0]!;
    const trash = amy.trash[0]!;
    await expect(cardImg(page, field.uid)).toBeVisible();
    await expect(detailsImage(page)).toHaveCount(0);

    // face-down hand card: no id in the DOM, nothing in the details
    const hand = cardImg(page, amy.hand[0]!.uid);
    await expect(hand).toHaveAttribute('data-face-up', 'false');
    await expect(hand).not.toHaveAttribute('data-card-id', /.+/);
    await hand.hover({ force: true });
    await page.waitForTimeout(150);
    await expect(detailsImage(page)).toHaveCount(0);

    for (const c of [field, reveal, trash]) {
      await cardImg(page, c.uid).hover({ force: true });
      await expect(detailsImage(page), c.uid).toHaveAttribute('alt', nameOf(c.cardId)!);
    }

    // a click on the trash opens it read-only: no choose mode, hover inspects, Target Card only
    await page.getByTestId('opp-trash').click({ button: 'right' });
    await expect(menuItems(page, 'Opponent trash')).toHaveText(['Open Trash']);
    await page.keyboard.press('Escape');
    await page.mouse.move(5, 5);
    await page.getByTestId('opp-trash').click();
    const list = page.getByTestId('opp-trash-list').locator('li button');
    await expect(list).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Move cards…' })).toHaveCount(0);
    await page.mouse.move(5, 5);
    await list.first().hover();
    await expect(detailsImage(page)).toHaveAttribute('alt', nameOf(trash.cardId)!);
    await list.first().click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Card actions' }).getByRole('menuitem')).toHaveText(
      ['Target Card'],
    );
  });

  test('seated: Target Card on opponent field / hand / trash cards sends one action each', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('seat'));
    await page.goto(`/game/${GAME_ID}`);
    const amy = STATE.players[0];
    const field = amy.battleArea[0]!.cards[0]!;
    const hand = amy.hand[0]!;
    const trash = amy.trash[0]!;
    await expect(cardImg(page, field.uid)).toBeVisible();

    await cardImg(page, field.uid).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect
      .poll(() => actions(page))
      .toEqual([{ type: 'addHighlight', seat: 1, cardId: field.uid, kind: 'target' }]);

    await cardImg(page, hand.uid).click({ button: 'right', force: true });
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect.poll(async () => (await actions(page)).length).toBe(2);
    expect((await actions(page))[1]).toEqual({
      type: 'addHighlight',
      seat: 1,
      cardId: hand.uid,
      kind: 'target',
    });

    await page.getByTestId('opp-trash').click();
    await page
      .getByTestId('opp-trash-list')
      .locator('li button')
      .first()
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Target Card' }).click();
    await expect.poll(async () => (await actions(page)).length).toBe(3);
    expect((await actions(page))[2]).toEqual({
      type: 'addHighlight',
      seat: 1,
      cardId: trash.uid,
      kind: 'target',
    });
  });

  test('spectator: inspects face-up cards of both seats, no menus', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('spectator'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    const opp = page.getByTestId('opp-stack').locator('img[data-card-uid]').first();
    await opp.hover();
    const uid = (await opp.getAttribute('data-card-uid'))!;
    const card = [...STATE.players[0].battleArea, ...STATE.players[1].battleArea]
      .flatMap((x) => x.cards)
      .find((c) => c.uid === uid)!;
    await expect(detailsImage(page)).toHaveAttribute('alt', nameOf(card.cardId)!);
    await opp.click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByTestId('opp-hand').locator('img[data-card-uid]').first().click({
      button: 'right',
      force: true,
    });
    await expect(page.getByRole('menu')).toHaveCount(0);
    // the trash opens, its cards inspectable, no card menu
    await page.getByTestId('opp-trash').click();
    const list = page.getByTestId('opp-trash-list').locator('li button');
    await expect(list).toHaveCount(1);
    await list.first().click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
  });
});
