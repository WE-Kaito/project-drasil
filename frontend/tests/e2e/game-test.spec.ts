import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  APPMON,
  CARDS,
  FIRST_STARTER_DECK,
  FIXTURE_DECK,
  GALLANTMON_DECK,
  SHOTS,
  deckButton,
  deckChoice,
  deckDialog,
  expectPlaygroundRunning,
  extendHand,
  loggedIn,
  pickDeck,
  startGame,
  withCards,
  zoomShot,
  type DevGame,
} from './gameFixtures';

const handCards = (page: Page) => page.getByTestId('hand').locator(':scope > [data-uid]');
const stacks = (page: Page) => page.getByTestId('battle-row').locator(':scope > [data-stack-id]');

/** Mouse drag with small steps (dnd-kit needs > 6 px of movement to activate). */
async function drag(page: Page, from: Locator, to: Locator, target?: { x: number; y: number }) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  // Grab inside the viewport: the compact hand is clipped at the bottom edge and the page
  // never scrolls it into view (divergence #72).
  const vh = page.viewportSize()!.height;
  const ay = Math.min(a.y + a.height / 2, vh - 8);
  await page.mouse.move(a.x + a.width / 2, ay);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, ay - 10, { steps: 4 });
  const x = target ? b.x + target.x : b.x + b.width / 2;
  const y = target ? b.y + target.y : b.y + b.height / 2;
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
  // dnd-kit stops click propagation for 50 ms after a drop (document capture listener).
  await page.waitForTimeout(80);
}

/** Hold time of a stack pick-up (`STACK_PICKUP_MS` = 0.8 s) plus margin. */
const PICKUP_WAIT = 1800;

/**
 * Card drag that stays over its own stack for the pick-up time first (the stack comes along), then
 * moves to `to`. `during` runs after the pick-up, while the drag is still in progress.
 */
async function holdDrag(page: Page, from: Locator, to: Locator, during?: () => Promise<void>) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const x = a.x + a.width / 2;
  // Near the bottom edge: a lower stack card is covered by the cards above it except there.
  const y = a.y + a.height - 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y - 8, { steps: 4 });
  await page.waitForTimeout(PICKUP_WAIT);
  await during?.();
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(80);
}

type Box = { x: number; y: number; width: number; height: number };
const right = (b: Box) => b.x + b.width;
const bottom = (b: Box) => b.y + b.height;

/**
 * The human's sketch, revision 5 (+ 2026-10-24, 2026-10-25), sides swapped (human 2026-11-05,
 * divergence #86), own half: left column the security turned sideways at the normal card size
 * (one card height wide, human 2026-10-25), the battle area, right column breeding (as tall as
 * the battle area), and the bottom row (one card high) avatar | trash | hand | deck | egg deck
 * (the avatar below the security column, as wide as it); no deck tools
 * column (human 2026-10-27: the reveal button sits on the deck). No reveal cell (overlay).
 */
async function expectSketchLayout(page: Page) {
  const cell = async (name: string) => (await page.locator(`[data-cell="${name}"]`).boundingBox())!;
  const names = ['avatar', 'breeding', 'egg', 'battle', 'trash', 'deck', 'security', 'hand'];
  const [avatar, breeding, egg, battle, trash, deck, security, hand] = await Promise.all(
    names.map(cell),
  );
  const card = (await handCards(page).first().locator('img').boundingBox())!;
  // upper part: security | battle | breeding, all as tall as the battle area
  await expect(page.locator('[data-cell="reveal"]')).toHaveCount(0);
  expect(right(security)).toBeLessThanOrEqual(battle.x + 1);
  expect(right(battle)).toBeLessThanOrEqual(breeding.x + 1);
  for (const b of [breeding, security]) {
    expect(Math.abs(battle.y - b.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(bottom(battle) - bottom(b))).toBeLessThanOrEqual(1);
  }
  // the security column: as wide as a card is tall (+ padding), the cards turned sideways at the
  // normal card size (not shrunk), the top card at the top, the under zone below the pile
  expect(security.width - card.height).toBeGreaterThanOrEqual(0);
  expect(security.width - card.height).toBeLessThanOrEqual(16);
  await expectSecurityColumn(page, card);
  await expectPhaseInBreedingColumn(page);
  // bottom row: avatar | trash | hand | deck | egg (human 2026-11-05: sides swapped), one card
  // high, below the upper part
  for (const b of [egg, hand, trash, deck, avatar]) {
    expect(b.y).toBeGreaterThanOrEqual(bottom(battle));
    expect(b.height).toBeGreaterThanOrEqual(card.height);
    expect(b.height - card.height).toBeLessThanOrEqual(16);
  }
  expect(right(avatar)).toBeLessThanOrEqual(trash.x + 1);
  expect(right(trash)).toBeLessThanOrEqual(hand.x + 1);
  expect(right(hand)).toBeLessThanOrEqual(deck.x + 1);
  expect(right(deck)).toBeLessThanOrEqual(egg.x + 1);
  expect(Math.abs(deck.width - trash.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(egg.x - breeding.x)).toBeLessThanOrEqual(1);
  // the avatar right below the security column, exactly as wide
  expect(Math.abs(avatar.x - security.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(avatar.width - security.width)).toBeLessThanOrEqual(1);
  // no deck tools column (human 2026-10-27): the deck right next to the hand and the egg deck,
  // the trash right next to the hand, the same gap between all cells
  await expect(page.locator('[data-cell="deck-tools"]')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Deck tools' })).toHaveCount(0);
  const gap = deck.x - right(hand);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);
  expect(Math.abs(egg.x - right(deck) - gap)).toBeLessThanOrEqual(1);
  expect(Math.abs(hand.x - right(trash) - gap)).toBeLessThanOrEqual(1);
  expect(Math.abs(trash.x - right(avatar) - gap)).toBeLessThanOrEqual(1);
  // the hand fills the rest of the row: the battle area's span minus trash and deck, the trash
  // below the battle area's left end, the deck below its right end
  expect(Math.abs(trash.x - battle.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(right(deck) - right(battle))).toBeLessThanOrEqual(1);
  // no Mill button anywhere; the reveal button sits on the deck (own side only)
  await expect(page.getByRole('button', { name: 'Top card to trash' })).toHaveCount(0);
  await expect(page.getByTestId('deck-reveal')).toHaveCount(1);
  // the avatar has no tile: no border, no glass background; the own sprite is flipped
  // horizontally (human 2026-11-05, the image only), at most 128 px and centred in its cell with
  // the name below it (human 2026-11-07, #102; board-avatars.spec.ts)
  const avatarStyle = await page.locator('[data-cell="avatar"]').evaluate((el) => {
    const cs = (
      globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
    ).getComputedStyle(el);
    return [cs.borderTopWidth, cs.backgroundImage, cs.paddingTop];
  });
  expect(avatarStyle).toEqual(['0px', 'none', '0px']);
  const sprite = page.getByTestId('player-badge').locator('img');
  await expect(sprite).toHaveCSS('scale', '-1 1');
  await expect(page.getByTestId('player-name')).toHaveText('Tamer');
  const spriteBox = (await sprite.boundingBox())!;
  expect(spriteBox.height).toBeLessThanOrEqual(Math.min(128, avatar.height) + 1);
  expect(
    Math.abs(spriteBox.x + spriteBox.width / 2 - (avatar.x + avatar.width / 2)),
  ).toBeLessThanOrEqual(1);
  // the hand is the widest cell of the bottom row
  expect(hand.width).toBeGreaterThan(avatar.width);
  // side columns one card wide
  for (const b of [breeding, egg, trash, deck]) {
    expect(b.width).toBeGreaterThanOrEqual(card.width);
    expect(b.width - card.width).toBeLessThanOrEqual(14);
  }
  for (const [id, c] of [
    ['egg-deck', egg],
    ['deck', deck],
    ['trash', trash],
  ] as const) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(c.y - 1);
    expect(bottom(b)).toBeLessThanOrEqual(bottom(c) + 1);
  }
  // control row between the halves; no horizontal page scroll
  const opponent = (await page.locator('[data-half="opponent"]').boundingBox())!;
  const player = (await page.locator('[data-half="player"]').boundingBox())!;
  const memory = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
  expect(memory.y).toBeGreaterThanOrEqual(bottom(opponent));
  expect(bottom(memory)).toBeLessThanOrEqual(player.y + 1);
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(overflow).toBe(0);
}

/**
 * Outside compact the own security is a column (human 2026-10-25): every card turned sideways at
 * the normal card size (landscape: card height wide, card width high), the top card uppermost
 * and fully visible, the cards under it peeking out below inside the cell; the under zone below
 * the pile, as wide as a turned card.
 */
async function expectSecurityColumn(page: Page, card: Box) {
  const cell = (await page.locator('[data-cell="security"]').boundingBox())!;
  const imgs = await page
    .locator('[data-cell="security"] [data-testid="security-slot"] img')
    .evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
    );
  for (const r of imgs) {
    expect(Math.abs(r.w - card.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.h - card.width)).toBeLessThanOrEqual(1);
    expect(r.x).toBeGreaterThanOrEqual(cell.x - 1);
    expect(r.x + r.w).toBeLessThanOrEqual(right(cell) + 1);
    expect(r.y).toBeGreaterThanOrEqual(cell.y - 1);
    expect(r.y + r.h).toBeLessThanOrEqual(bottom(cell) + 1);
  }
  if (imgs.length === 0) return;
  // DOM order bottom → top: the top card is the last one and the uppermost
  const top = imgs.at(-1)!;
  for (const r of imgs.slice(0, -1)) expect(r.y).toBeGreaterThan(top.y);
  const pile = (await page.getByTestId('security-pile').boundingBox())!;
  const under = (await page.getByTestId('security-under').boundingBox())!;
  expect(under.y).toBeGreaterThanOrEqual(bottom(pile) - 1);
  expect(Math.abs(under.width - card.height)).toBeLessThanOrEqual(1);
}

/**
 * Outside compact (human 2026-11-06, divergence #96) the phase button sits at the bottom of the
 * opponent's breeding column (the middle line's side): as wide as the column, below their breeding
 * area, not in the control row; its labels fit inside. The own breeding column holds UNSUSPEND ALL
 * (or its invisible placeholder) on top, the same height as the phase button.
 */
async function expectPhaseInBreedingColumn(page: Page) {
  const phase = page.getByTestId('phase');
  await expect(page.locator('[data-opp-cell="breeding"]').getByTestId('phase')).toHaveCount(1);
  await expect(page.locator('[data-cell="breeding"]').getByTestId('phase')).toHaveCount(0);
  await expect(page.getByTestId('board-controls').getByTestId('phase')).toHaveCount(0);
  const p = (await phase.boundingBox())!;
  const col = (await page.locator('[data-opp-cell="breeding"]').boundingBox())!;
  const area = (await page.getByTestId('opp-breeding').boundingBox())!;
  expect(Math.abs(bottom(p) - bottom(col))).toBeLessThanOrEqual(1);
  expect(Math.abs(p.x - col.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(p.width - col.width)).toBeLessThanOrEqual(1);
  expect(bottom(area)).toBeLessThanOrEqual(p.y);
  expect(Math.abs(area.y - col.y)).toBeLessThanOrEqual(1);
  // the own column: the UNSUSPEND ALL / PASS TURN (#126) slot on top, as high and wide as the
  // phase button
  const ownCol = (await page.locator('[data-cell="breeding"]').boundingBox())!;
  const slot = page
    .locator('[data-cell="breeding"]')
    .locator(
      '[data-testid="unsuspend-all"], [data-testid="unsuspend-all-slot"], [data-testid="pass-turn"]',
    );
  await expect(slot).toHaveCount(1);
  const u = (await slot.boundingBox())!;
  expect(Math.abs(u.y - ownCol.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(u.height - p.height)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(u.width - p.width)).toBeLessThanOrEqual(0.5);
  expect((await page.getByTestId('breeding-area').boundingBox())!.y).toBeGreaterThanOrEqual(
    bottom(u),
  );
  const labels = await phase.locator('span').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { l: r.left, r: r.right, sw: e.scrollWidth, cw: e.clientWidth };
    }),
  );
  // only the phase name (human 2026-10-25: no turn line); sized by the longest name (UNSUSPEND)
  // to the column's inside, at most 17 px
  expect(labels).toHaveLength(1);
  const size = parseFloat(
    await page.evaluate<string>(
      `getComputedStyle(document.querySelector('[data-testid="phase"] span')).fontSize`,
    ),
  );
  expect(size).toBeGreaterThanOrEqual(10);
  expect(size).toBeLessThanOrEqual(17);
  expect(Math.abs(size - Math.min(17, (p.width - 8) / 6.6))).toBeLessThanOrEqual(0.5);
  for (const l of labels) {
    expect(l.l).toBeGreaterThanOrEqual(p.x);
    expect(l.r).toBeLessThanOrEqual(right(p));
    expect(l.sw).toBeLessThanOrEqual(l.cw + 1);
  }
}

/**
 * Compact (human 2026-11-15, #136): UNSUSPEND ALL / PASS TURN right of the phase button, centred
 * on the same line, 4 px apart, both in the right side column (layout boxes: the plane's own
 * coordinates; on screen the pair follows the slanted edge).
 */
async function expectBesidePhase(page: Page, button: Locator) {
  const layout = (l: Locator) =>
    l.evaluate((el) => {
      const r = el as unknown as {
        offsetParent: { offsetWidth: number };
        offsetLeft: number;
        offsetTop: number;
        offsetWidth: number;
        offsetHeight: number;
      };
      return {
        x: r.offsetLeft,
        y: r.offsetTop,
        width: r.offsetWidth,
        height: r.offsetHeight,
        parentW: r.offsetParent.offsetWidth,
      };
    });
  const [pl, bl] = [await layout(page.getByTestId('phase')), await layout(button)];
  // (offsets ignore its own `-translate-y-1/2`: its top offset is its centre); 0.5 px apart since
  // the side column lost half a card (#139; first 4 px)
  expect(Math.abs(bl.y - (pl.y + pl.height / 2))).toBeLessThanOrEqual(1);
  expect(bl.x - (pl.x + pl.width)).toBeGreaterThanOrEqual(0);
  expect(bl.x - (pl.x + pl.width)).toBeLessThanOrEqual(1);
  expect(bl.width).toBe(pl.width);
  expect(pl.x).toBeGreaterThanOrEqual(0);
  expect(bl.x + bl.width).toBeLessThanOrEqual(bl.parentW + 0.5);
  // on screen: right of the phase button (projected boxes of the slanted plane are a little wider
  // than the buttons: compare centres), inside the viewport
  const [p, b] = [(await page.getByTestId('phase').boundingBox())!, (await button.boundingBox())!];
  expect(centre(b).x - centre(p).x).toBeGreaterThan(24);
  expect(right(b)).toBeLessThanOrEqual(page.viewportSize()!.width);
  // the pair centred on the middle line between the two fields (projected: the own field's
  // top edge on screen)
  const ownTop = (await page.getByTestId('own-field').boundingBox())!.y;
  expect(Math.abs(centre(p).y - ownTop)).toBeLessThanOrEqual(3);
  expect(Math.abs(centre(b).y - ownTop)).toBeLessThanOrEqual(3);
  // clear of the page bar's tab and the avatars; where the log / chat tabs reach its outer edge
  // the button paints over them (#139): its points near both ends are the button itself
  for (const [fx, fy] of [
    [0.5, 0.1],
    [0.5, 0.9],
  ] as const)
    expect(
      await page.evaluate<boolean>(
        `!!document.elementFromPoint(${b.x + b.width * fx}, ${b.y + b.height * fy})?.closest('[data-testid="${await button.getAttribute('data-testid')}"]')`,
      ),
    ).toBe(true);
  for (const sel of [
    '[data-testid="page-bar-handle"]',
    '[data-cell="avatar"]',
    '[data-opp-cell="avatar"]',
  ]) {
    const h = (await page.locator(sel).boundingBox())!;
    for (const u of [p, b]) {
      const apart = right(u) <= h.x || right(h) <= u.x || bottom(u) <= h.y || bottom(h) <= u.y;
      expect(apart, sel).toBe(true);
    }
  }
}

/**
 * Compact: the phase button (and UNSUSPEND ALL / PASS TURN beside it when shown) lie in the table
 * plane at its right edge — the phase column carries the fields' transform about the same pivot — vertical, beside
 * the field (never over it), inside the viewport, and hit where they are drawn.
 */
async function expectPhaseOnPlane(page: Page) {
  const w = page.viewportSize()!.width;
  const column = page.getByTestId('phase-column');
  const own = page.getByTestId('own-field');
  const [colT, ownT] = await Promise.all(
    [column, own].map((l) =>
      l.evaluate((el) => {
        const cs = (
          globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
        ).getComputedStyle(el);
        return [cs.transform, cs.transformOrigin.split(' ')[1]];
      }),
    ),
  );
  expect(colT![0]).toMatch(/^matrix3d\(/);
  expect(colT![0]).toBe(ownT![0]);
  // same pivot line: both origins at their box bottom, both boxes end on it
  const [colBox, ownBox] = [(await column.boundingBox())!, (await own.boundingBox())!];
  expect(Math.abs(bottom(colBox) - bottom(ownBox))).toBeLessThanOrEqual(1);
  // (PASS is a small round button since 2027-01-01: its own checks in the PASS TURN case)
  for (const sel of ['[data-testid="phase"]', '[data-testid="unsuspend-all"]']) {
    const btn = page.locator(sel);
    if ((await btn.count()) === 0) continue;
    const b = (await btn.boundingBox())!;
    expect(b.height).toBeGreaterThan(b.width * 2);
    expect(right(b)).toBeLessThanOrEqual(w);
    expect(b.x).toBeGreaterThan(ownBox.x + ownBox.width * 0.8);
    // reliably tappable: the centre and points near both ends hit the button itself
    for (const f of [0.2, 0.5, 0.8]) {
      const x = b.x + b.width / 2;
      const y = b.y + b.height * f;
      expect(
        await page.evaluate<boolean>(`!!document.elementFromPoint(${x}, ${y})?.closest('${sel}')`),
        `${sel} hit at ${f}`,
      ).toBe(true);
    }
  }
}

/**
 * The opponent half: mirrored vertically only (human 2026-10-25): its bottom row on top, every
 * column on the same side as the own (breeding left, security and avatar right).
 */
async function expectMirroredLayout(page: Page) {
  const cell = async (name: string) =>
    (await page.locator(`[data-opp-cell="${name}"]`).boundingBox())!;
  const own = async (name: string) => (await page.locator(`[data-cell="${name}"]`).boundingBox())!;
  const names = ['avatar', 'breeding', 'egg', 'battle', 'trash', 'deck', 'security', 'hand'];
  const [avatar, breeding, egg, battle, trash, deck, security, hand] = await Promise.all(
    names.map(cell),
  );
  // top row, left → right: avatar | trash | hand | deck | egg (sides swapped, human 2026-11-05)
  expect(right(avatar)).toBeLessThanOrEqual(trash.x + 1);
  expect(right(trash)).toBeLessThanOrEqual(hand.x + 1);
  expect(right(hand)).toBeLessThanOrEqual(deck.x + 1);
  expect(right(deck)).toBeLessThanOrEqual(egg.x + 1);
  for (const b of [avatar, deck, trash, hand, egg])
    expect(bottom(b)).toBeLessThanOrEqual(battle.y + 1);
  // second row: security | battle | breeding, all as tall as their battle area
  expect(right(security)).toBeLessThanOrEqual(battle.x + 1);
  expect(right(battle)).toBeLessThanOrEqual(breeding.x + 1);
  for (const b of [security, breeding]) {
    expect(Math.abs(battle.y - b.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(bottom(battle) - bottom(b))).toBeLessThanOrEqual(1);
  }
  // every column on the same side as the own one (same x and width)
  for (const n of names) {
    const [o, m] = [await cell(n), await own(n)];
    expect(Math.abs(o.x - m.x), n).toBeLessThanOrEqual(1);
    expect(Math.abs(o.width - m.width), n).toBeLessThanOrEqual(1);
  }
  // their security turned sideways (−90°) at the normal card size, the top card lowest (centre)
  const card = (await handCards(page).first().locator('img').boundingBox())!;
  const imgs = await page.locator('[data-testid="opp-security"] img').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { y: r.y, w: r.width, h: r.height };
    }),
  );
  for (const r of imgs) {
    expect(Math.abs(r.w - card.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.h - card.width)).toBeLessThanOrEqual(1);
  }
  if (imgs.length > 1) for (const r of imgs.slice(0, -1)) expect(r.y).toBeLessThan(imgs.at(-1)!.y);
  // no deck tools column (human 2026-10-27): their trash left of their hand, the deck right of it
  // (sides swapped, human 2026-11-05), the same columns as ours
  await expect(page.locator('[data-opp-cell="deck-tools"]')).toHaveCount(0);
  const gap = deck.x - right(hand);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);
  expect(Math.abs(hand.x - right(trash) - gap)).toBeLessThanOrEqual(1);
  // their hand runs left → right like the own: their newest card on their deck's side (right)
  const oppLefts = await page
    .getByTestId('opp-hand')
    .locator('img')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  for (let i = 1; i < oppLefts.length; i++) expect(oppLefts[i]!).toBeGreaterThan(oppLefts[i - 1]!);
  // the opponent's avatar: flipped horizontally like the own (human 2026-11-05); the test-mode
  // opponent shows the "elizamon" sprite and the neutral name "Opponent" (#102)
  const oppSprite = page.getByTestId('opp-badge').locator('img');
  await expect(oppSprite).toHaveAttribute('src', /elizamon/);
  await expect(oppSprite).toHaveCSS('scale', '-1 1');
  await expect(page.getByTestId('opp-name')).toHaveText('Opponent');
  // the same size as the own half
  const mine = (await page.locator('[data-half="player"]').boundingBox())!;
  const theirs = (await page.locator('[data-half="opponent"]').boundingBox())!;
  expect(Math.abs(mine.height - theirs.height)).toBeLessThanOrEqual(1);
  expect(theirs.y).toBeLessThan(mine.y);
}

/** From md the board fills the viewport under the control row: no vertical page scroll. */
async function expectNoPageScroll(page: Page) {
  const extra = await page.evaluate<number>('document.documentElement.scrollHeight - innerHeight');
  expect(extra).toBeLessThanOrEqual(0);
}

const dev = (page: Page) =>
  page.evaluate(() => {
    const g = (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame;
    return g.getState();
  });

/** Reveals the top security card through its context menu (a plain click does nothing). */
async function revealSecurityTop(page: Page, position?: { x: number; y: number }) {
  await page
    .locator('[data-security-top] [data-uid]')
    .click({ button: 'right', ...(position ? { position } : {}) });
  await page
    .getByRole('menu', { name: 'Security card' })
    .getByRole('menuitem', { name: 'Reveal', exact: true })
    .click();
}

async function send(page: Page, action: Record<string, unknown>) {
  await page.evaluate((a) => {
    (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a);
  }, action);
}

/**
 * Fills the hand up to `n` cards from the deck, then checks the hand never scrolls: every card
 * inside the cell, the cards left → right (hand order; outside compact the deck is right of the
 * hand, human 2026-11-05), the newest (last) card rightmost and fully visible, every other card
 * under its right neighbour (its right edge covered, its left edge on top).
 */
async function expectHandFits(page: Page, n: number) {
  const s = await dev(page);
  for (const c of s.deck.slice(0, n - s.hand.length))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
  await expect(handCards(page)).toHaveCount(n);
  const hand = page.getByTestId('hand');
  expect(await hand.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const cell = (await hand.boundingBox())!;
  const imgs = await hand.locator(':scope > [data-uid] img').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }),
  );
  expect(imgs).toHaveLength(n);
  for (const r of imgs) {
    expect(r.left).toBeGreaterThanOrEqual(cell.x - 0.5);
    expect(r.right).toBeLessThanOrEqual(cell.x + cell.width + 0.5);
  }
  // DOM (= hand) order runs left → right on screen
  for (let i = 1; i < n; i++) expect(imgs[i]!.left).toBeGreaterThan(imgs[i - 1]!.left);
  const uidAt = (x: number, y: number) =>
    page.evaluate<string | null>(
      `document.elementFromPoint(${x}, ${y})?.closest('[data-uid]')?.getAttribute('data-uid') ?? null`,
    );
  const uids = await handCards(page).evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-uid')),
  );
  expect(uids.at(-1)).toBe((await dev(page)).hand.at(-1)!.uid);
  // the last (newest, rightmost) card is the topmost element at its corners: fully visible
  const last = imgs.at(-1)!;
  for (const [x, y] of [
    [last.left + 2, last.top + 2],
    [last.right - 2, last.top + 2],
    [last.left + 2, last.bottom - 2],
    [last.right - 2, last.bottom - 2],
  ])
    expect(await uidAt(x, y)).toBe(uids.at(-1));
  // every other card lies under its right neighbour: covered at its right edge, on top at its left
  for (let i = 0; i < n - 1; i++) {
    const y = (imgs[i]!.top + imgs[i]!.bottom) / 2;
    if (imgs[i]!.right > imgs[i + 1]!.left + 3) {
      // covered by a card further right (tight overlaps: not only the direct neighbour)
      const hit = uids.indexOf(await uidAt(imgs[i]!.right - 2, y));
      expect(hit, `card ${i} right edge`).toBeGreaterThan(i);
    }
    expect(await uidAt(imgs[i]!.left + 2, y), `card ${i} left edge`).toBe(uids[i]);
  }
}

test.describe('desktop', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await loggedIn(page);
  });

  test('own hand cards show their play / use cost in a circle top left (human 2026-12-25)', async ({
    page,
  }) => {
    // three Options by colour; the dual card takes its option colour requirement (human 2026-12-25)
    await withCards(page, {
      'ST1-16': { color: ['Red'] },
      'ST7-11': { color: ['Yellow'], playCost: 4 },
      'ST7-12': { cardType: 'Option', color: ['Red', 'Blue'], playCost: 5 },
      'BT1-009': {
        cardType: 'Digimon/Option',
        color: ['Yellow'],
        optionCardColorRequirement: 'Blue',
      },
    });
    const options: Record<string, { colors: string[]; digits: string }> = {
      'ST1-16': { colors: ['rgb(176, 38, 38)'], digits: 'rgb(248, 248, 255)' },
      'ST7-11': { colors: ['rgb(203, 188, 47)'], digits: 'rgb(0, 0, 0)' },
      'ST7-12': { colors: ['rgb(176, 38, 38)', 'rgb(1, 127, 194)'], digits: 'rgb(248, 248, 255)' },
      'BT1-009': { colors: ['rgb(1, 127, 194)'], digits: 'rgb(248, 248, 255)' },
    };
    const costs: Record<string, number> = { 'ST7-11': 4, 'ST7-12': 5 };
    await startGame(page);
    // one of each on hand for sure
    for (const id of Object.keys(options)) {
      const s = await dev(page);
      if (s.hand.some((c) => c.cardId === id)) continue;
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: s.deck.find((c) => c.cardId === id)!.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
    }
    // a full hand overlaps: every card slides under its right neighbour, the left corner stays free
    await fillHand(page, 14);
    interface Seen {
      uid: string;
      id: string;
      text: string | null;
      fontSize: string | null;
      radius: string | null;
      background: string | null;
      color: string | null;
      fill: { color: string; x: number }[];
      size: [number, number] | null;
      offset: [number, number] | null;
      onTop: string | null;
    }
    // a string script: the spec has no DOM lib
    const seen = await page.evaluate<Seen[]>(`
      [...document.querySelectorAll('[data-testid="hand"] > [data-uid]')].map((el) => {
        const cost = el.querySelector('[data-testid="hand-cost"]');
        const card = el.querySelector('img').getBoundingClientRect();
        const box = cost?.getBoundingClientRect();
        const style = cost ? getComputedStyle(cost) : null;
        return {
          uid: el.getAttribute('data-uid'),
          id: el.getAttribute('data-card-id'),
          text: cost?.textContent ?? null,
          fontSize: style?.fontSize ?? null,
          radius: style?.borderTopLeftRadius ?? null,
          background: style?.backgroundImage ?? null,
          color: style?.color ?? null,
          fill: [...(cost?.querySelectorAll('[data-color]') ?? [])].map((f) => ({
            color: getComputedStyle(f).backgroundColor,
            x: f.getBoundingClientRect().left,
          })),
          size: box ? [box.width, box.height] : null,
          offset: box ? [box.left - card.left, box.top - card.top] : null,
          // the card on top at the circle's centre is this very card
          onTop: box
            ? (document
                .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
                ?.closest('[data-uid]')
                ?.getAttribute('data-uid') ?? null)
            : null,
        };
      })
    `);
    expect(seen).toHaveLength(14);
    for (const card of seen) {
      const cost = costs[card.id] ?? CARDS.find((c) => c.uniqueCardNumber === card.id)!.playCost;
      expect(cost, card.id).not.toBeNull();
      expect(card.text, card.id).toBe(String(cost));
      expect(card.fontSize).toBe('16px');
      expect(card.size).toEqual([24, 24]);
      expect(Number.parseFloat(card.radius!)).toBeGreaterThanOrEqual(12);
      const option = options[card.id];
      expect(card.color, card.id).toBe(option?.digits ?? 'rgb(248, 248, 255)');
      expect(card.fill.map((f) => f.color)).toEqual(option?.colors ?? []);
      if (option) {
        expect(card.background).toBe('none');
        if (card.fill.length === 2) expect(card.fill[1]!.x - card.fill[0]!.x).toBeCloseTo(12, 0);
      } else expect(card.background).toContain('rgb(70, 84, 107)');
      expect(card.offset).toEqual([2, 2]);
      expect(card.onTop, card.id).toBe(card.uid);
    }
    await page.waitForTimeout(100);
    await expect(page.getByTestId('card-flight')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/game-hand-cost.png` });
    const row = (await page.getByTestId('hand').boundingBox())!;
    await zoomShot(page, { ...row, height: 45 }, `${SHOTS}/game-hand-cost-crop.png`);
    // the name banner is compact only
    await expect(page.getByTestId('hand-name').first()).toBeHidden();
  });

  test('start, draw, hatch, play cards, stack, suspend, phases, memory', async ({ page }) => {
    await startGame(page);
    await expect(handCards(page)).toHaveCount(5);
    await expect(page.getByTestId('deck-count')).toHaveText('40');
    await expect(page.getByTestId('security-count')).toHaveText('5');
    await expect(page.getByTestId('phase')).toContainText('BREEDING');

    await page.getByTestId('deck').click();
    await expect(handCards(page)).toHaveCount(6);
    await expect(page.getByTestId('deck-count')).toHaveText('39');

    await page.getByTestId('egg-deck').click();
    await expect(page.getByTestId('breeding-area').getByTestId('board-stack')).toHaveCount(1);
    // hatch in BREEDING on my turn → automatic next phase
    await expect(page.getByTestId('phase')).toContainText('MAIN');

    // Put a Guilmon and a Gallantmon into the hand deterministically, then play by drag.
    const s = await dev(page);
    // The shuffle is random: look in hand, deck and security.
    const pool = [...s.hand, ...s.deck, ...s.security];
    const guilmon = pool.find((c) => c.cardId === 'BT1-009')!;
    const gallant = pool.find((c) => c.cardId === 'ST7-09')!;
    for (const c of [guilmon, gallant])
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });

    await drag(page, page.locator(`[data-uid="${guilmon.uid}"]`), page.getByTestId('battle-area'));
    await expect(stacks(page)).toHaveCount(1);
    await expect(stacks(page).first().locator('[data-face-up="true"]')).toHaveCount(1);
    await expect(stacks(page).first().getByTestId('badge-dp')).toHaveText('3000');

    // modifiers on the Guilmon, then digivolve: the new top inherits +DP
    await send(page, {
      type: 'setModifiers',
      seat: 0,
      uid: guilmon.uid,
      modifiers: { plusDp: 1000, plusSecurityAttacks: 1, keywords: ['Blocker'], colors: ['Red'] },
    });
    await expect(stacks(page).first().getByTestId('badge-dp')).toHaveText('4000');
    await drag(page, page.locator(`[data-uid="${gallant.uid}"]`), stacks(page).first());
    await expect(stacks(page)).toHaveCount(1);
    await expect(stacks(page).first()).toHaveAttribute('data-count', '2');
    await expect(stacks(page).first().getByTestId('badge-dp')).toHaveText('13000');
    await expect(stacks(page).first().getByTestId('badge-secatk')).toHaveText('SA+1');
    await expect(stacks(page).first().getByTestId('badge-keyword')).toHaveText('Blocker');

    // appmon to the right edge → linked, rendered rotated
    const appmon = (await dev(page)).deck.find((c) => c.cardId === APPMON);
    expect(appmon).toBeUndefined(); // starter deck has none; covered in the fixture-deck test

    // double click → suspended
    await stacks(page).first().locator(`[data-uid="${gallant.uid}"]`).dblclick();
    await expect(stacks(page).first()).toHaveAttribute('data-suspended', 'true');
    await page.screenshot({ path: `${SHOTS}/game-desktop-mid.png` });

    // pass turn blocked while memory ≥ 0
    await expect(page.getByTestId('phase')).toHaveAttribute('data-blocked', 'true');
    await page.getByTestId('phase').click();
    await expect(page.getByTestId('phase')).toContainText('MAIN');
    await page.getByRole('button', { name: 'Memory -2' }).click();
    await expect(page.getByRole('button', { name: 'Memory -2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByTestId('phase').click();
    // solo opponent passes back with 3 memory; my UNSUSPEND waits because a stack is suspended
    await expect(page.getByTestId('phase')).toContainText('UNSUSPEND', { timeout: 5000 });
    // my turn again: no turn text (human 2026-10-25), the state drives the colour
    await expect(page.getByTestId('phase')).toHaveAttribute('data-state', 'mine');
    await expect(page.getByTestId('phase')).toHaveAccessibleName('Phase UNSUSPEND, your turn');
    await expect(page.getByRole('button', { name: 'Memory 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const unsuspend = page.getByRole('button', { name: 'UNSUSPEND ALL' });
    await expect(unsuspend).toBeVisible();
    await unsuspend.click();
    await expect(stacks(page).first()).toHaveAttribute('data-suspended', 'false');
    await expect(page.getByTestId('phase')).toContainText('DRAW');
    await page.getByTestId('deck').click();
    await expect(page.getByTestId('phase')).toContainText('BREEDING'); // 920 ms automation

    // log entries (the log column sits behind its pull tab at 1600 px; its text is in the DOM)
    const log = page.getByTestId('log');
    await expect(log).toContainText('Draw Card');
    await expect(log).toContainText('Memory 0 ➟ -2');
    await expect(log).toContainText('Hand ➟ Battle Area');
  });

  test('PASS TURN (#126): on my turn outside UNSUSPEND; passes; memory 0 → the opponent gets 3, negative stays', async ({
    page,
  }) => {
    await startGame(page);
    const phase = page.getByTestId('phase');
    const pass = page.getByTestId('pass-turn');
    const log = page.getByTestId('log');
    await expect(phase).toContainText('BREEDING');
    await expect(pass).toHaveAccessibleName('Pass turn');
    await expect(page.locator('[data-cell="breeding"]').getByTestId('pass-turn')).toBeVisible();
    await phase.click();
    await expect(phase).toContainText('MAIN');
    await expect(pass).toBeVisible();
    // memory 0: the click passes and hands the opponent 3; hidden during the opponent's turn
    await expect(page.getByRole('button', { name: 'Memory 0' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await pass.click();
    // memory left: confirm first (human 2026-11-12)
    await page.getByTestId('pass-turn-confirm').click();
    await expect(log).toContainText('Pass Turn (Memory 0 ➟ -3)');
    // the solo opponent plays its turn and passes back (with 3 for me); nothing suspended →
    // my UNSUSPEND moves on to DRAW, PASS TURN is back
    await expect(phase).toContainText('DRAW', { timeout: 5000 });
    await expect(phase).toHaveAttribute('data-state', 'mine');
    await expect(pass).toBeVisible();
    await expect(page.getByRole('button', { name: 'Memory 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // memory already on the opponent's side: kept
    await page.getByRole('button', { name: 'Memory -4' }).click();
    await expect(page.getByRole('button', { name: 'Memory -4' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await pass.click();
    await expect(phase).toHaveAttribute('data-state', 'theirs');
    await expect(pass).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Memory -4' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(phase).toHaveAttribute('data-state', 'mine', { timeout: 5000 });
  });

  test('fixture deck: appmon links sideways, under-stack, token, menus, indicator', async ({
    page,
  }) => {
    await startGame(page, 'own');
    const s = await dev(page);
    const guilmon =
      s.hand.find((c) => c.cardId === 'BT1-009') ?? s.deck.find((c) => c.cardId === 'BT1-009')!;
    const appmon =
      s.deck.find((c) => c.cardId === APPMON) ?? s.hand.find((c) => c.cardId === APPMON)!;
    const second = [...s.hand, ...s.deck].find(
      (c) => c.cardId === 'BT1-009' && c.uid !== guilmon.uid,
    )!;
    for (const c of [guilmon, appmon, second])
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
    await send(page, { type: 'moveCard', seat: 0, uid: guilmon.uid, to: { kind: 'newStack' } });
    await expect(stacks(page)).toHaveCount(1);

    const link = stacks(page).first().getByTestId('drop-link');
    // a non-appmon on the link edge is refused (stays in hand)
    const other = second;
    await drag(page, page.locator(`[data-uid="${other.uid}"]`), link);
    await expect(page.getByTestId('hand').locator(`[data-uid="${other.uid}"]`)).toHaveCount(1);
    await expect(stacks(page).first().getByTestId('linked-card')).toHaveCount(0);

    // under the stack → new bottom card
    await drag(
      page,
      page.locator(`[data-uid="${other.uid}"]`),
      stacks(page).first().getByTestId('drop-under'),
    );
    await expect(stacks(page).first()).toHaveAttribute('data-count', '2');
    const order = await stacks(page)
      .first()
      .locator(':scope > [data-uid]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-uid')));
    expect(order).toEqual([other.uid, guilmon.uid]);

    // holding the top card over its stack picks up the whole stack (slice 0..1)
    const top = stacks(page).first().locator(`:scope > [data-uid="${guilmon.uid}"]`);
    await holdDrag(page, top, page.getByTestId('trash'));
    await expect(stacks(page)).toHaveCount(0);
    await expect(page.getByTestId('trash-count')).toHaveText('2');
    await page.getByTestId('trash').click();
    await expect(page.getByTestId('trash-list').locator('li')).toHaveCount(2);
    await page.keyboard.press('Escape');

    // play the Guilmon back from the trash for the link checks
    await send(page, { type: 'moveCard', seat: 0, uid: guilmon.uid, to: { kind: 'newStack' } });
    await expect(stacks(page)).toHaveCount(1);

    // appmon on the right edge → linked
    await drag(page, page.locator(`[data-uid="${appmon.uid}"]`), link);
    await expect(stacks(page).first().getByTestId('linked-card')).toHaveCount(1);
    await expect(stacks(page).first()).toHaveAttribute('data-linked', 'true');
    // linkDP counts into the top card's DP
    await expect(stacks(page).first().getByTestId('badge-dp')).toHaveText('4000');
    const rotated = await stacks(page)
      .first()
      .getByTestId('linked-card')
      .locator('[data-uid]')
      .evaluate(
        (el) =>
          (
            globalThis as unknown as { getComputedStyle: (e: unknown) => { rotate: string } }
          ).getComputedStyle(el).rotate,
      );
    expect(rotated).toBe('-90deg');

    // context menu on the deck → reveal top
    await page.getByTestId('deck').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Reveal Top Deck Card' }).click();
    await expect(page.getByTestId('reveal').locator('[data-uid]')).toHaveCount(1);

    // token: no control-row button; right-click on empty battle-area space → Place Token → picker
    await expect(
      page.getByTestId('board-controls').getByRole('button', { name: 'Token' }),
    ).toHaveCount(0);
    const area = (await page.getByTestId('battle-area').boundingBox())!;
    await page.mouse.click(area.x + 12, area.y + 12, { button: 'right' });
    await page
      .getByRole('menu', { name: 'Battle area' })
      .getByRole('menuitem', { name: 'Place Token' })
      .click();
    await page.getByRole('dialog').getByRole('button').filter({ hasText: 'Amon' }).first().click();
    await expect(stacks(page)).toHaveCount(2);

    // activate effect on the Guilmon, then "Use effect on…" the token → effect arrow
    const guilmonCard = page.locator(`[data-testid="battle-area"] [data-uid="${guilmon.uid}"]`);
    await guilmonCard.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Activate Effect' }).click();
    // effect highlight = border beam on the card's wrapper (human 2026-10-26)
    await expect(guilmonCard).toHaveAttribute('data-effect-beam', '');
    await guilmonCard.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Use effect on…' }).click();
    await stacks(page).nth(1).locator('[data-uid]').first().click();
    const path = page.getByTestId('indicator-path');
    await expect(path).toHaveCount(1);
    await expect(path).toHaveAttribute('d', /^M[\d.]+,[\d.]+ C/);
    await page.screenshot({ path: `${SHOTS}/game-desktop-indicator.png` });
    // the relay clears the arrow after 3.5 s
    await expect(path).toHaveCount(0, { timeout: 5000 });
  });
});

// Below 600 px width the rotate screen replaces the board (human 2026-11-05); the
// narrow touch board below md is covered at 600×960 (small tablet / large phone portrait).
test.describe('narrow touch 600×960', () => {
  test.use({ viewport: { width: 600, height: 960 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await startGame(page);
    await expect(handCards(page)).toHaveCount(5);
  });

  test('document locked while the board is mounted; cards touch-action none; a held touch drag still works', async ({
    page,
  }) => {
    // the document never scrolls or overscrolls (no rubber-banding / pull-to-refresh)
    await expect(page.locator('html')).toHaveAttribute('data-game-lock', 'true');
    // body: `clip` (no scroll container at all, divergence #72); html: `hidden` (the viewport)
    for (const [sel, overflow] of [
      ['html', 'hidden'],
      ['body', 'clip'],
    ] as const) {
      await expect(page.locator(sel)).toHaveCSS('overflow', overflow);
      await expect(page.locator(sel)).toHaveCSS('overscroll-behavior', 'none');
    }
    // the main keeps scrolling, overscroll contained; the battle areas are no scroll containers
    // at all (human 2026-12-25, divergence #150)
    await expect(page.locator('main')).toHaveCSS('overscroll-behavior', 'contain');
    for (const id of ['battle-area', 'opp-battle'])
      await expect(page.getByTestId(id)).toHaveCSS('overflow', 'clip');
    const card = handCards(page).first();
    await expect(card).toHaveCSS('touch-action', 'none');
    // TouchSensor: 150 ms hold, then the drag (CDP touch events, real touch input)
    const cdp = await page.context().newCDPSession(page);
    const a = (await card.boundingBox())!;
    const b = (await page.getByTestId('battle-area').boundingBox())!;
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    await touch('touchStart', a.x + a.width / 2, a.y + a.height / 2);
    await page.waitForTimeout(300);
    for (let i = 1; i <= 10; i++)
      await touch(
        'touchMove',
        a.x + a.width / 2 + ((b.x + b.width / 2 - a.x - a.width / 2) * i) / 10,
        a.y + a.height / 2 + ((b.y + b.height / 2 - a.y - a.height / 2) * i) / 10,
      );
    await touch('touchEnd', 0, 0);
    await expect(stacks(page)).toHaveCount(1);
    expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
    // leaving the board unlocks the document (dnd-kit swallows clicks for 50 ms after a drop)
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).not.toHaveURL(/\/playground/);
    await expect(page.locator('html')).not.toHaveAttribute('data-game-lock');
  });

  test('layout follows the sketch at 600 px (both halves, no page scroll)', async ({ page }) => {
    await expectSketchLayout(page);
    await expectMirroredLayout(page);
    await expectNoPageScroll(page);
  });

  test('15 hand cards overlap inside the cell, no scrolling', async ({ page }) => {
    await expectHandFits(page, 15);
    const pageOverflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - document.documentElement.clientWidth',
    );
    expect(pageOverflow).toBe(0);
    await page.screenshot({ path: `${SHOTS}/game-mobile.png`, fullPage: true });
  });

  test('long-press opens the hand card menu', async ({ page }) => {
    const card = handCards(page).first();
    const b = (await card.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const menu = page.getByRole('menu', { name: 'Hand card' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Show Card' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/game-mobile-menu.png` });
    await menu.getByRole('menuitem', { name: 'Show Card' }).click();
    await expect(handCards(page).first().getByTestId('shown-eye')).toBeVisible();
  });

  test('no deck tools column; long-press on the deck offers the three deck actions', async ({
    page,
  }) => {
    await expect(page.getByRole('group', { name: 'Deck tools' })).toBeHidden();
    // the deck sits between egg deck and hand (human 2026-11-05); no tools gap beside it
    const hand = (await page.locator('[data-cell="hand"]').boundingBox())!;
    const deckCell = (await page.locator('[data-cell="deck"]').boundingBox())!;
    expect(hand.x - (deckCell.x + deckCell.width)).toBeLessThanOrEqual(8);
    const b = (await page.getByTestId('deck').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const menu = page.getByRole('menu', { name: 'Deck' });
    await expect(menu).toBeVisible();
    for (const name of [
      'Reveal Top Deck Card',
      'Top Card to Trash',
      'Top Card to Security (face down)',
    ])
      await expect(menu.getByRole('menuitem', { name, exact: true })).toBeEnabled();
    await menu.getByRole('menuitem', { name: 'Top Card to Trash', exact: true }).click();
    await expect(page.getByTestId('trash-count')).toHaveText('1');
  });

  test('tap opens the card details dialog', async ({ page }) => {
    await handCards(page).first().tap();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img').first()).toBeVisible();
  });
});

test('desktop 1920 screenshot of a running game', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page, 'own');
  const s = await dev(page);
  const guilmons = s.deck.filter((c) => c.cardId === 'BT1-009').slice(0, 6);
  const appmon = s.deck.find((c) => c.cardId === APPMON)!;
  for (const c of guilmons.slice(0, 4))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
  const first = (await dev(page)).battleArea[0]!.id;
  for (const c of guilmons.slice(4))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'stack', stackId: first, position: 'top' },
      faceUp: true,
    });
  await send(page, {
    type: 'setModifiers',
    seat: 0,
    uid: guilmons[5]!.uid,
    modifiers: {
      plusDp: 2000,
      plusSecurityAttacks: 1,
      keywords: ['Blocker', 'SICK'],
      colors: ['Red', 'Blue'],
    },
  });
  await send(page, { type: 'attachLinked', seat: 0, uid: appmon.uid, stackId: first });
  await send(page, {
    type: 'toggleSuspend',
    seat: 0,
    stackId: (await dev(page)).battleArea[2]!.id,
  });
  await send(page, { type: 'hatch', seat: 0 });
  await send(page, { type: 'revealFromDeck', seat: 0, position: 'top' });
  await send(page, { type: 'setMemory', seat: 0, value: 4 });
  await send(page, { type: 'toggleSuspend', seat: 0, stackId: first });
  await send(page, { type: 'deckTopToSecurity', seat: 0 });
  await expect(page.getByTestId('security-count')).toHaveText('6');
  await expect(stacks(page)).toHaveCount(4);
  await expectSketchLayout(page);
  await expectMirroredLayout(page);
  await expectNoPageScroll(page);
  await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 4000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/game-desktop-1920.png` });
});

test.describe('revision 2', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loggedIn(page);
  });

  test('game shell: no app header, the page bar is pinned full-bleed at the top; presence still connects', async ({
    page,
  }) => {
    const token = page.waitForRequest('**/api/auth/token');
    await startGame(page);
    await token; // the presence connector mounted (it asks for a session token)
    await expect(page.getByRole('button', { name: 'Logout' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);
    const bar = page.getByRole('navigation', { name: 'Page' });
    await expect(bar).toHaveAttribute('data-scrolled', 'true');
    await expect(bar).toHaveAttribute('data-pinned', 'true');
    expect(await bar.boundingBox()).toEqual({ x: 0, y: 0, width: 1920, height: 56 });
    await expect(bar.getByRole('heading', { level: 1, name: 'Playground' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Restart' })).toBeVisible();
    await bar.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible(); // default shell again
  });

  test('cursors: grab on draggable cards, grabbing on the whole page during a drag', async ({
    page,
  }) => {
    await startGame(page, 'own');
    // String expressions: the e2e tsconfig has no DOM lib.
    const bodyCursor = () => page.evaluate<string>('getComputedStyle(document.body).cursor');
    const source = handCards(page).first();
    await expect(source).toHaveCSS('cursor', /\/cursors\/grab\.cur/);
    expect(await bodyCursor()).not.toContain('grabbing.cur');
    const box = (await source.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y - 60, { steps: 6 });
    await expect(page.getByTestId('drag-preview')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-dragging', 'true');
    expect(await bodyCursor()).toContain('/cursors/grabbing.cur');
    await expect(page.getByTestId('drag-preview')).toHaveCSS('cursor', /\/cursors\/grabbing\.cur/);
    const area = (await page.getByTestId('battle-area').boundingBox())!;
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('html')).not.toHaveAttribute('data-dragging', 'true');
    expect(await bodyCursor()).not.toContain('grabbing.cur');
    // a non-draggable board control keeps its own cursor
    await expect(page.getByTestId('trash')).not.toHaveCSS('cursor', /grab/);
  });

  test('stack pick-up: an immediate drag moves one card, a held lower card takes its slice', async ({
    page,
  }) => {
    await startGame(page, 'own');
    const s = await dev(page);
    const cards = s.deck.slice(0, 4);
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: cards[0]!.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const stackId = (await dev(page)).battleArea[0]!.id;
    for (const x of cards.slice(1))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: x.uid,
        to: { kind: 'stack', stackId, position: 'top' },
        faceUp: true,
      });
    const stackEl = page.locator(`[data-stack-id="${stackId}"]`);
    await expect(stackEl).toHaveAttribute('data-count', '4');
    const card = (i: number) => stackEl.locator(`:scope > [data-uid="${cards[i]!.uid}"]`);

    // top card dragged away at once: only that card moves
    await drag(page, card(3), page.getByTestId('trash'));
    await expect(page.getByTestId('trash-count')).toHaveText('1');
    await expect(stackEl).toHaveAttribute('data-count', '3');

    // the second card (index 1) held over the stack: slice 0..1 goes, card 2 stays
    const preview = page.getByTestId('drag-preview');
    await holdDrag(page, card(1), page.getByTestId('trash'), async () => {
      await expect(preview.locator('img')).toHaveCount(2);
      await expect(stackEl.locator(':scope > [data-ghost="true"]')).toHaveCount(2);
    });
    await expect(page.getByTestId('trash-count')).toHaveText('3');
    await expect(stacks(page)).toHaveCount(1);
    await expect(stacks(page).first().locator(':scope > [data-uid]')).toHaveCount(1);
    await expect(stacks(page).first().locator(`[data-uid="${cards[2]!.uid}"]`)).toHaveCount(1);
    await expect(page.locator('[data-ghost], [data-picking]')).toHaveCount(0);
  });

  test('drag preview: exact card size; a stack drag previews the whole slice and leaves ghosts', async ({
    page,
  }) => {
    await startGame(page, 'own');
    // card drag: the overlay card has the source card's size
    const source = handCards(page).first();
    const srcImg = (await source.locator('img').boundingBox())!;
    await page.mouse.move(srcImg.x + srcImg.width / 2, srcImg.y + srcImg.height / 2);
    await page.mouse.down();
    await page.mouse.move(srcImg.x + srcImg.width / 2 + 40, srcImg.y - 60, { steps: 6 });
    const preview = page.getByTestId('drag-preview');
    const pImg = (await preview.locator('img').boundingBox())!;
    expect(Math.abs(pImg.width - srcImg.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(pImg.height - srcImg.height)).toBeLessThanOrEqual(1);
    await expect(source).toHaveAttribute('data-ghost', 'true');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(preview).toHaveCount(0);
    await expect(page.locator('[data-ghost]')).toHaveCount(0);

    // stack drag via the handle on the top card: slice 0..2 = the whole 3-card stack
    const s = await dev(page);
    const [a, b, c] = s.deck;
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: a!.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const stackId = (await dev(page)).battleArea[0]!.id;
    for (const x of [b!, c!])
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: x.uid,
        to: { kind: 'stack', stackId, position: 'top' },
        faceUp: true,
      });
    const stackEl = page.locator(`[data-stack-id="${stackId}"]`);
    await expect(stackEl).toHaveAttribute('data-count', '3');
    // a held top-card drag: one card at first, the whole 3-card stack after the pick-up time
    const top = stackEl.locator(`:scope > [data-uid="${c!.uid}"]`);
    const h = (await top.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + 20);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 + 8, h.y + 28, { steps: 4 });
    await expect(preview.locator('img')).toHaveCount(1);
    await expect(stackEl).toHaveAttribute('data-picking', 'true');
    await expect(preview.locator('img')).toHaveCount(3, { timeout: 3000 });
    await expect(stackEl).not.toHaveAttribute('data-picking');
    const stackImg = (await page.locator(`img[data-card-uid="${c!.uid}"]`).boundingBox())!;
    const pFirst = (await preview.locator('img').first().boundingBox())!;
    expect(Math.abs(pFirst.width - stackImg.width)).toBeLessThanOrEqual(1);
    await expect(stackEl).toHaveAttribute('data-dragging', 'true');
    await expect(stackEl.locator(':scope > [data-ghost="true"]')).toHaveCount(3);
    // drop on the trash: the whole stack moves, every ghost / dragging mark is gone
    const trash = (await page.getByTestId('trash').boundingBox())!;
    await page.mouse.move(trash.x + trash.width / 2, trash.y + trash.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByTestId('trash-count')).toHaveText('3');
    await expect(preview).toHaveCount(0);
    await expect(page.locator('[data-ghost]')).toHaveCount(0);
    await expect(page.locator('[data-stack-id][data-dragging]')).toHaveCount(0);
  });

  test('battle area: stacks start from the centre; too many for the width shrink the cards, nothing scrolls (human 2026-12-25)', async ({
    page,
  }) => {
    await startGame(page, 'own');
    const s = await dev(page);
    for (const c of s.deck.slice(0, 2))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'newStack' },
        faceUp: true,
      });
    await expect(stacks(page)).toHaveCount(2);
    const area = page.getByTestId('battle-area');
    const cell = (await area.boundingBox())!;
    const [a, b] = [
      (await stacks(page).nth(0).boundingBox())!,
      (await stacks(page).nth(1).boundingBox())!,
    ];
    const groupCentre = (a.x + right(b)) / 2;
    expect(Math.abs(groupCentre - (cell.x + cell.width / 2))).toBeLessThanOrEqual(2);
    // both halves centre their stacks
    expect(
      await page.evaluate<string[]>(
        `['[data-testid="battle-row"]', '[data-testid="opp-battle-row"]'].map((s) => getComputedStyle(document.querySelector(s)).justifyContent)`,
      ),
    ).toEqual(['center', 'center']);
    // two stacks fit: the cards keep the board's size (the hand's)
    const size = async (img: Locator) => {
      const r = (await img.boundingBox())!;
      return [r.width, r.height];
    };
    const base = await size(handCards(page).first().locator('img'));
    const fieldImg = () => stacks(page).first().locator('img').first();
    expect(await size(fieldImg())).toEqual(base);

    for (const c of s.deck.slice(2, 20))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'newStack' },
        faceUp: true,
      });
    await expect(stacks(page)).toHaveCount(20);
    // no scroll container, no overflow: every stack lies inside the cell, in one row
    await expect(area).toHaveCSS('overflow', 'clip');
    expect(await area.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollLeft])).toEqual([
      0, 0,
    ]);
    const boxes = await stacks(page).evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }),
    );
    for (const r of boxes) {
      expect(r.x).toBeGreaterThanOrEqual(cell.x);
      expect(right(r)).toBeLessThanOrEqual(right(cell) + 0.5);
    }
    expect(new Set(boxes.map((r) => Math.round(r.y + r.height))).size).toBe(1);
    // the cards shrank (7:10 about kept) and the row uses the cell's width
    const [w, h] = await size(fieldImg());
    expect(w!).toBeLessThan(base[0]!);
    expect(h! / w!).toBeGreaterThan(1.38);
    expect(h! / w!).toBeLessThan(1.42);
    expect(right(boxes.at(-1)!) - boxes[0]!.x).toBeGreaterThan(cell.width * 0.9);
    // the group stays centred
    const centre = (boxes[0]!.x + right(boxes.at(-1)!)) / 2;
    expect(Math.abs(centre - (cell.x + cell.width / 2))).toBeLessThanOrEqual(2);
    // the hand keeps its size
    expect(await size(handCards(page).first().locator('img'))).toEqual(base);
    await area.screenshot({ path: `${SHOTS}/battle-fit-20-stacks.png` });
  });

  test('insert between two centred stacks from the pointer', async ({ page }) => {
    await startGame(page, 'own');
    const s = await dev(page);
    for (const c of s.deck.slice(0, 2))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'newStack' },
        faceUp: true,
      });
    const ids = (await dev(page)).battleArea.map((x) => x.id);
    const [a, b] = [
      (await stacks(page).nth(0).boundingBox())!,
      (await stacks(page).nth(1).boundingBox())!,
    ];
    const area = page.getByTestId('battle-area');
    const cell = (await area.boundingBox())!;
    const uid = await handCards(page).first().getAttribute('data-uid');
    await drag(page, handCards(page).first(), area, {
      x: (right(a) + b.x) / 2 - cell.x,
      y: cell.height - 20,
    });
    await expect(stacks(page)).toHaveCount(3);
    const order = (await dev(page)).battleArea.map((x) => x.cards[0]!.uid);
    expect(order[1]).toBe(uid);
    expect((await dev(page)).battleArea.map((x) => x.id).filter((id) => ids.includes(id))).toEqual(
      ids,
    );
  });

  test('cells keep their size when cards are added', async ({ page }) => {
    await startGame(page, 'own');
    const cells = () =>
      page.evaluate<Record<string, string>>(
        `Object.fromEntries([...document.querySelectorAll('[data-cell]')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.cell, [r.x, r.y, r.width, r.height].map((n) => n.toFixed(1)).join(',')]; }))`,
      );
    const before = await cells();
    expect(Object.keys(before)).toHaveLength(8);
    const s = await dev(page);
    for (const c of s.deck.slice(0, 20))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'newStack' },
        faceUp: true,
      });
    for (const c of s.deck.slice(20, 30))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
    for (let i = 0; i < 5; i++) await send(page, { type: 'hatch', seat: 0 });
    await expect(stacks(page)).toHaveCount(20);
    await expect(handCards(page)).toHaveCount(15);
    await expect(page.getByTestId('breeding-area').getByTestId('board-stack')).toHaveAttribute(
      'data-count',
      '5',
    );
    expect(await cells()).toEqual(before);
    await expectNoPageScroll(page);
  });

  test('security container: sideways face-down column, no APNG on the pile, pile menu, drops', async ({
    page,
  }) => {
    await startGame(page);
    const security = page.getByTestId('security');
    const slots = security.getByTestId('security-slot');
    await expect(slots).toHaveCount(5);
    await expect(security.locator('img[data-face-up="true"]')).toHaveCount(0);
    const rotate = (l: ReturnType<Page['locator']>) =>
      l.evaluate(
        (el) =>
          (
            globalThis as unknown as { getComputedStyle: (e: unknown) => { rotate: string } }
          ).getComputedStyle(el).rotate,
      );
    // turned sideways (human 2026-10-25: a column at the battle area's height, normal card size)
    expect(await rotate(slots.first().locator('.security-turn'))).toBe('90deg');
    // top-aligned column: the top card is the uppermost slot, every lower card further down
    const ys = await slots.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().y));
    // every lower card peeks out (loose offset while there is room)
    const heights = await slots.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    );
    const cardW = (await handCards(page).first().locator('img').boundingBox())!.width;
    for (const h of heights.slice(0, -1)) expect(h).toBeGreaterThan(cardW * 0.25);
    const top = (await security.locator('[data-security-top]').boundingBox())!;
    expect(Math.min(...ys)).toBe(top.y);
    // the security animation only plays around a revealed security card, never on the pile
    await expect(page.getByTestId('security-animation')).toHaveCount(0);
    await expect(page.getByTestId('security-count')).toHaveText('5');

    // pile menu (right-click below the pile and its under zone): Shuffle, Look at stack, Show Stack
    const box = (await security.boundingBox())!;
    const beside = { x: box.x + box.width / 2, y: box.y + box.height - 8 };
    await page.mouse.click(beside.x, beside.y, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Security stack' });
    await expect(menu.getByRole('menuitem')).toHaveText(['Shuffle', 'Look at stack', 'Show Stack']);
    await menu.getByRole('menuitem', { name: 'Look at stack' }).click();
    await expect(page.getByTestId('security-peek')).toBeVisible();
    await expect(security.locator('img[data-face-up="true"]')).toHaveCount(5);
    await page.mouse.click(beside.x, beside.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Stop looking' }).click();
    await expect(page.getByTestId('security-peek')).toHaveCount(0);

    // the field itself is not a drop zone: only the pile and its under zone below it
    await expect(page.locator('[data-testid="security"][data-drop]')).toHaveCount(0);
    const n = await handCards(page).count();
    const under = security.getByTestId('security-under');
    const underBox = (await under.boundingBox())!;
    const pileBox = (await security.getByTestId('security-pile').boundingBox())!;
    expect(underBox.y).toBeGreaterThanOrEqual(bottom(pileBox) - 1);
    // the cell's top padding: inside the security field, outside the pile and the under zone
    await drag(page, handCards(page).first(), security, { x: box.width / 2, y: 3 });
    await expect(page.getByTestId('security-count')).toHaveText('5'); // empty field: nothing
    await expect(handCards(page)).toHaveCount(n);

    // drop ONTO the pile → new top card (uppermost), face down
    const a = await handCards(page).first().getAttribute('data-uid');
    await drag(page, handCards(page).first(), security.getByTestId('security-pile'));
    await expect(page.getByTestId('security-count')).toHaveText('6');
    await expect(security.locator(`[data-security-top] img[data-card-uid="${a}"]`)).toHaveAttribute(
      'data-face-up',
      'false',
    );
    // drop on the under zone (below the pile) → bottom of the security stack (lowest)
    const b = await handCards(page).first().getAttribute('data-uid');
    await drag(page, handCards(page).first(), under);
    await expect(page.getByTestId('security-count')).toHaveText('7');
    const order = await slots.evaluateAll((els) =>
      els.map((el) => el.querySelector('[data-uid]')?.getAttribute('data-uid')),
    );
    expect(order[0]).toBe(b); // DOM starts with the bottom card
    expect(order.at(-1)).toBe(a);
    await page.screenshot({ path: `${SHOTS}/game-security-row.png` });

    // a plain click on the top card does nothing (human 2026-10-26); the menu's Reveal reveals it
    await security.locator('[data-security-top] [data-uid]').click();
    await page.waitForTimeout(400);
    await expect(page.getByTestId('security-count')).toHaveText('7');
    await expect(page.getByTestId('reveal-flight')).toHaveCount(0);
    await revealSecurityTop(page);
    await expect(page.getByTestId('security-count')).toHaveText('6');
    await expect(page.getByTestId('reveal').locator(`[data-uid="${a}"]`)).toHaveCount(1);
  });

  test('card details column never moves: long text hover, select, unhover', async ({ page }) => {
    await startGame(page);
    // Gallantmon carries a long effect text (fixtures); put it first in the hand.
    await page.evaluate(() => {
      const g = (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame;
      const s = g.getState();
      const c = [...s.deck, ...s.security, ...s.hand].find((x) => x.cardId === 'ST7-09')!;
      g.sendAction({
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'pile', zone: 'hand', position: 'bottom' },
      });
    });
    const boxes = () =>
      page.evaluate<string>(
        `['aside[aria-label="Card details"]', '[data-testid="details-image-box"]', '[data-testid="details-text-box"]', '[data-testid="game-board"]', '[data-cell="hand"]', '[data-cell="battle"]']
          .map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(','); })
          .join('|') + '|' + document.documentElement.scrollHeight`,
      );
    const empty = await boxes();
    const card = page.getByTestId('hand').locator('[data-card-id="ST7-09"]').first();
    const b = (await card.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.getByTestId('details-text-box')).toContainText('Delete 1 of your opponent');
    for (const t of [0, 100, 300]) {
      await page.waitForTimeout(t);
      expect(await boxes()).toBe(empty);
    }
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(150);
    expect(await boxes()).toBe(empty);
    await expectNoPageScroll(page);
  });

  for (const [w, h, cw, ch] of [
    // desktop tiers × 0.9 (human 2026-10-25)
    [1920, 1080, 90, 126],
    [1600, 900, 81, 113],
    [1366, 768, 63, 88],
    // big-screen tier (human 2026-10-30): > 1920 px wide (side columns pinned) and ≥ 1200 px high
    [2560, 1440, 112, 157],
    [1921, 1200, 112, 157],
    [3440, 1440, 112, 157],
    // intermediate big-screen step: > 1920 px wide and 1080–1199 px high
    [2560, 1199, 100, 140],
    [1921, 1080, 100, 140],
    // just outside both: the 90×126 tier stays
    [1920, 1200, 90, 126],
    [2560, 1079, 90, 126],
  ] as const)
    test(`${w}×${h}: both halves fit with ${cw}×${ch} cards, no page scroll`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await startGame(page);
      const card = (await handCards(page).first().locator('img').boundingBox())!;
      expect([card.width, card.height]).toEqual([cw, ch]);
      await expectSketchLayout(page);
      await expectMirroredLayout(page);
      await expectNoPageScroll(page);
      if (w > 1920) {
        // the game main never scrolls; the board sits between the pinned columns
        const main = page.locator('main');
        expect(await main.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(
          0,
        );
        const board = (await page.getByTestId('game-board').boundingBox())!;
        for (const side of ['details-side', 'comms-side']) {
          const b = (await page.getByTestId(side).boundingBox())!;
          expect(b.x + b.width <= board.x + 1 || b.x >= board.x + board.width - 1).toBe(true);
        }
        await page.screenshot({ path: `${SHOTS}/game-tier-${w}x${h}.png` });
        await expectHandFits(page, 12);
      }
    });

  test('only the top card tilts; inside the battle cell; breeding overflows visibly at full size', async ({
    page,
  }) => {
    await startGame(page, 'own');
    const s = await dev(page);
    const [a, b, c] = s.deck;
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: a!.uid,
      to: { kind: 'newStack', index: 0 },
      faceUp: true,
    });
    const stackId = (await dev(page)).battleArea[0]!.id;
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: b!.uid,
      to: { kind: 'stack', stackId, position: 'top' },
      faceUp: true,
    });
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c!.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    await send(page, { type: 'toggleSuspend', seat: 0, stackId });
    await send(page, {
      type: 'toggleSuspend',
      seat: 0,
      stackId: (await dev(page)).battleArea[1]!.id,
    });
    await send(page, { type: 'hatch', seat: 0 });
    const breedingId = await page
      .getByTestId('breeding-area')
      .getByTestId('board-stack')
      .getAttribute('data-stack-id');
    await send(page, { type: 'toggleSuspend', seat: 0, stackId: breedingId });
    const rot = (uid: string) =>
      page
        .locator(`[data-uid="${uid}"]`)
        .first()
        .evaluate(
          (el) =>
            (
              globalThis as unknown as { getComputedStyle: (e: unknown) => { rotate: string } }
            ).getComputedStyle(el).rotate,
        );
    await expect.poll(() => rot(b!.uid)).toBe('30deg');
    expect(await rot(a!.uid)).toBe('none'); // the card under it stays upright
    await page.waitForTimeout(300); // transition
    const inside = async (uid: string, cellName: string) => {
      const img = (await page.locator(`img[data-card-uid="${uid}"]`).boundingBox())!;
      const cell = (await page.locator(`[data-cell="${cellName}"]`).boundingBox())!;
      expect(img.x).toBeGreaterThanOrEqual(cell.x);
      expect(img.y).toBeGreaterThanOrEqual(cell.y);
      expect(img.x + img.width).toBeLessThanOrEqual(cell.x + cell.width);
      expect(img.y + img.height).toBeLessThanOrEqual(cell.y + cell.height);
    };
    await inside(b!.uid, 'battle');
    await inside(c!.uid, 'battle'); // a tilted single card: grows downwards too
    // Breeding never clips or shrinks (revision 5): overflow visible, the tilted card at full size.
    const eggCard = page.getByTestId('breeding-area').locator('[data-uid]').first();
    const style = (prop: 'rotate' | 'scale') =>
      eggCard.evaluate(
        (el, p) =>
          (
            globalThis as unknown as {
              getComputedStyle: (e: unknown) => Record<string, string>;
            }
          ).getComputedStyle(el)[p]!,
        prop,
      );
    await expect.poll(() => style('rotate')).toBe('30deg');
    expect(await style('scale')).toBe('none');
    const overflow = await page.evaluate<string[]>(
      `[document.querySelector('[data-cell="breeding"]'), document.querySelector('[data-testid="breeding-area"]'), document.querySelector('[data-testid="breeding-area"]').parentElement].map((el) => getComputedStyle(el).overflow)`,
    );
    expect(overflow).toEqual(['visible', 'visible', 'visible']);
  });

  test('reveal: big centred flip, flight into the reveal overlay, side by side for two', async ({
    page,
  }) => {
    await startGame(page);
    // the side columns differ in width (divergence #67): the board's centre is not the viewport's
    await expect(page.getByTestId('game-board')).toBeVisible();
    await page.waitForTimeout(250); // column width animation
    const board = (await page.getByTestId('game-board').boundingBox())!;
    const boardCx = board.x + board.width / 2;
    expect(Math.abs(boardCx - 960)).toBeGreaterThan(20);
    // no reveal zone: the overlay only exists while cards are revealed
    await expect(page.getByTestId('reveal')).toHaveCount(0);
    await page.getByRole('button', { name: 'Reveal top deck card' }).click();
    const flight = page.getByTestId('reveal-flight');
    await expect(flight).toBeVisible();
    await expect(flight).toHaveAttribute('data-source', 'deck');
    await expect(flight.getByTestId('security-animation')).toHaveCount(0);
    const b = (await flight.boundingBox())!;
    // on the memory bar's axis (human 2026-10-26), right of the board centre (#96)
    const memBar = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
    expect(Math.abs(b.x + b.width / 2 - (memBar.x + memBar.width / 2))).toBeLessThanOrEqual(2);
    expect(b.x + b.width / 2).toBeGreaterThan(boardCx + 10);
    expect(Math.abs(b.y + b.height / 2 - (board.y + board.height / 2))).toBeLessThanOrEqual(2);
    const revealed = page.getByTestId('reveal').locator('[data-uid]');
    await expect(revealed).toHaveClass(/invisible/);
    await page.waitForTimeout(850); // flip done (700 ms), mid-flight
    await page.screenshot({ path: `${SHOTS}/game-desktop-1920-reveal-flight.png` });
    await expect(flight).toHaveCount(0, { timeout: 3000 });
    await expect(revealed).not.toHaveClass(/invisible/);
    await expect(revealed).toBeVisible();

    await page.getByRole('button', { name: 'Reveal top deck card' }).click();
    await expect(flight).toHaveCount(0, { timeout: 3000 });
    // side by side, centred on the board, over the control row between the halves
    await expect(revealed).toHaveCount(2);
    const [r0, r1] = await revealed
      .locator('img')
      .evaluateAll((els) =>
        els
          .map((e) => e.getBoundingClientRect())
          .map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height })),
      );
    expect(Math.abs(r0!.y - r1!.y)).toBeLessThanOrEqual(1);
    expect(r1!.x).toBeGreaterThanOrEqual(r0!.x + r0!.w);
    // centred on the memory bar's axis (both padded left, #96)
    const mem = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
    expect(Math.abs((r0!.x + r1!.x + r1!.w) / 2 - (mem.x + mem.width / 2))).toBeLessThanOrEqual(2);
    expect((r0!.x + r1!.x + r1!.w) / 2).toBeGreaterThan(boardCx + 10);
    const controls = (await page.getByTestId('board-controls').boundingBox())!;
    const midY = r0!.y + r0!.h / 2;
    expect(midY).toBeGreaterThan(controls.y - 30);
    expect(midY).toBeLessThan(controls.y + controls.height + 30);
    await page.screenshot({ path: `${SHOTS}/game-desktop-1920-reveal-two.png` });
  });
});

/** 21 memory buttons on one row inside the control row, legacy "Alarm Clock" digits loaded. */
async function expectMemoryBar(page: Page, shot: string) {
  const bar = page.getByRole('group', { name: 'Memory' });
  const buttons = bar.getByRole('button');
  await expect(buttons).toHaveCount(21);
  const boxes = await buttons.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { cy: r.top + r.height / 2, x: r.left, w: r.width, h: r.height };
    }),
  );
  // uniform hexagons (no big / small buttons), 1 px apart, as tall as the control row minus 2 px
  for (const b of boxes) {
    expect(Math.abs(b.w - boxes[0]!.w)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(b.h - boxes[0]!.h)).toBeLessThanOrEqual(0.5);
  }
  expect(boxes[0]!.h).toBeGreaterThanOrEqual(36);
  for (let i = 1; i < boxes.length; i++) {
    const gap = boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.w);
    expect(Math.abs(gap - 1)).toBeLessThanOrEqual(1);
  }
  await expect(buttons.first()).toHaveCSS('clip-path', /^polygon\(/);
  const sizes = await page.evaluate<string[]>(
    `[...document.querySelectorAll('[aria-label="Memory"] button')].map((el) => getComputedStyle(el).fontSize)`,
  );
  expect(new Set(sizes).size).toBe(1);
  // 2 px below the size that fills the button: min(0.74 × height, 0.8 × width) − 2 px
  const fill = Math.min(boxes[0]!.h * 0.74, boxes[0]!.w * 0.8);
  expect(Math.abs(parseFloat(sizes[0]!) - (fill - 2))).toBeLessThanOrEqual(0.5);
  // one row: every centre on the same line, strictly left → right
  for (const b of boxes) expect(Math.abs(b.cy - boxes[0]!.cy)).toBeLessThanOrEqual(1);
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x).toBeGreaterThan(boxes[i - 1]!.x);
  // fits without scrolling the bar: the last button ends inside the viewport
  const last = boxes.at(-1)!;
  expect(last.x + last.w).toBeLessThanOrEqual(page.viewportSize()!.width);
  const digit = page.getByRole('button', { name: 'Memory 5', exact: true }).locator('span');
  await expect(digit).toHaveCSS('font-family', /^"?Alarm Clock"?/);
  await expect
    .poll(() => page.evaluate<boolean>(`document.fonts.check('16px "Alarm Clock"', '0123456789')`))
    .toBe(true);
  await page.getByRole('button', { name: 'Memory 3', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Memory 3', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.waitForTimeout(250);
  await page.getByTestId('board-controls').screenshot({ path: `${SHOTS}/${shot}` });
}

test.describe('memory bar', () => {
  test('1920: one row of 21, Alarm Clock digits', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loggedIn(page);
    await startGame(page, 'own');
    await expectMemoryBar(page, 'memory-bar-1920.png');
    await expectNoPageScroll(page);
  });

  test('600: one row of 21, Alarm Clock digits', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 960 });
    await loggedIn(page);
    await startGame(page, 'own');
    await expectMemoryBar(page, 'memory-bar-600.png');
    await expectNoPageScroll(page);
  });
});

for (const [w, h] of [
  [1920, 1080],
  [1366, 768],
] as const)
  test(`${w}×${h}: hand cards centred while they fit, the whole field is the drop zone, 12 overlap`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await startGame(page, 'own');
    const centred = async (testId: 'hand' | 'opp-hand') => {
      const row = page.getByTestId(testId);
      const cell = (await row.boundingBox())!;
      const imgs = await row.locator('img').evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, r: r.right };
        }),
      );
      const l = Math.min(...imgs.map((r) => r.l));
      const r = Math.max(...imgs.map((r) => r.r));
      expect(Math.abs((l + r) / 2 - (cell.x + cell.width / 2))).toBeLessThanOrEqual(4);
      expect(l - cell.x).toBeGreaterThan(20);
    };
    // 3 own cards (two played), and the opponent's 5: both rows centred (human 2026-10-25)
    const s = await dev(page);
    for (const c of s.hand.slice(0, 2))
      await send(page, { type: 'moveCard', seat: 0, uid: c.uid, to: { kind: 'newStack' } });
    await expect(handCards(page)).toHaveCount(3);
    await centred('hand');
    await centred('opp-hand');
    await page.screenshot({ path: `${SHOTS}/y-${w}x${h}-hand-3.png` });
    // insert by pointer (outside compact the hand runs left → right): a drop on the empty left
    // end lands first in the hand
    const card = stacks(page).first().locator('[data-uid]').first();
    const uid = await card.getAttribute('data-uid');
    const hand = page.getByTestId('hand');
    const box = (await hand.boundingBox())!;
    await drag(page, card, hand, { x: 12, y: box.height / 2 });
    await expect(handCards(page)).toHaveCount(4);
    await expect.poll(async () => (await dev(page)).hand[0]!.uid).toBe(uid);
    await expect(handCards(page).first()).toHaveAttribute('data-uid', uid!);
    // and on the empty right end (the deck's side): last
    const card2 = stacks(page).first().locator('[data-uid]').first();
    const uid2 = await card2.getAttribute('data-uid');
    await drag(page, card2, hand, { x: box.width - 12, y: box.height / 2 });
    await expect(handCards(page)).toHaveCount(5);
    await expect.poll(async () => (await dev(page)).hand.at(-1)!.uid).toBe(uid2);
    // a hand card dragged between two others keeps the hand-array index consistent: the
    // leftmost card (hand[0]) dropped between hand[2] and hand[3] lands at index 2
    const lefts = await handCards(page).evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().left),
    );
    const s5 = (await dev(page)).hand.map((c) => c.uid);
    const between = (lefts[2]! + lefts[3]!) / 2 + 10;
    await drag(page, handCards(page).first(), hand, { x: between - box.x, y: box.height / 2 });
    await expect
      .poll(async () => (await dev(page)).hand.map((c) => c.uid))
      .toEqual([s5[1], s5[2], s5[0], s5[3], s5[4]]);
    // many cards: the overlap fills the field as before (pointer off the hand: a hovered card
    // rises above its neighbours)
    await page.mouse.move(1, 1);
    await expectHandFits(page, 12);
    await page.mouse.move(1, 1);
    await page.screenshot({ path: `${SHOTS}/y-${w}x${h}-hand-12.png` });
  });

test('1920: 15 hand cards overlap inside the cell, no scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page, 'own');
  await expectHandFits(page, 15);
  await expectNoPageScroll(page);
  await page.getByTestId('hand').screenshot({ path: `${SHOTS}/hand-15-1920.png` });
});

/** Mount → unmount time (ms) of the reveal overlay for one reveal started by `trigger`. */
async function revealDuration(page: Page, trigger: () => Promise<void>): Promise<number> {
  await page.evaluate(`(() => {
    const t = (window.__revealTimes = {});
    const obs = new MutationObserver(() => {
      const el = document.querySelector('[data-testid="reveal-flight"]');
      if (el && t.mount === undefined) t.mount = performance.now();
      if (!el && t.mount !== undefined && t.unmount === undefined) {
        t.unmount = performance.now();
        obs.disconnect();
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  })()`);
  await trigger();
  await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 5000 });
  return page.evaluate<number>('window.__revealTimes.unmount - window.__revealTimes.mount');
}

test.describe('security reveal button (human 2026-10-26)', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1600, 900],
    [1366, 768],
  ] as const)
    test(`${w}×${h}: bottom-left of the own security, reveals the top card; drops and menu unchanged`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      const security = page.getByTestId('security');
      const button = page.getByRole('button', { name: 'Reveal top security card' });
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute('title', /security/i);
      // only on the own side
      await expect(page.getByTestId('security-reveal')).toHaveCount(1);
      // bottom-left corner of the own security container, inside it
      const cell = (await security.boundingBox())!;
      const b = (await button.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(cell.x);
      expect(b.x - cell.x).toBeLessThanOrEqual(8);
      expect(bottom(b)).toBeLessThanOrEqual(bottom(cell));
      expect(bottom(cell) - bottom(b)).toBeLessThanOrEqual(8);
      expect(right(b)).toBeLessThan(cell.x + cell.width / 2);
      await page.waitForTimeout(250);
      await page
        .locator('[data-cell="security"]')
        .screenshot({ path: `${SHOTS}/z-security-${w}x${h}.png` });

      // the pile menu and the drops are unaffected
      await page.mouse.click(cell.x + cell.width / 2, bottom(cell) - 8, { button: 'right' });
      const menu = page.getByRole('menu', { name: 'Security stack' });
      await expect(menu.getByRole('menuitem')).toHaveText([
        'Shuffle',
        'Look at stack',
        'Show Stack',
      ]);
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      const a = await handCards(page).first().getAttribute('data-uid');
      await drag(page, handCards(page).first(), security.getByTestId('security-pile'));
      await expect(page.getByTestId('security-count')).toHaveText('6');
      await drag(page, handCards(page).first(), security.getByTestId('security-under'));
      await expect(page.getByTestId('security-count')).toHaveText('7');

      // a click reveals the top card with the security flight, like the card menu's Reveal
      await button.click();
      await expect(page.getByTestId('reveal-flight')).toHaveAttribute('data-source', 'security');
      await expect(page.getByTestId('security-count')).toHaveText('6');
      await expect(page.getByTestId('reveal').locator(`[data-uid="${a}"]`)).toHaveCount(1, {
        timeout: 5000,
      });
      await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 5000 });
      await page.getByRole('button', { name: 'Reveal top deck card' }).click();
      await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 5000 });
      // the revealed cards centre on the memory bar's axis (both padded left alike)
      const imgs = await page
        .getByTestId('reveal')
        .locator('img')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.x, r.right]));
      const mid = (imgs[0]![0]! + imgs.at(-1)![1]!) / 2;
      const mem = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
      expect(Math.abs(mid - (mem.x + mem.width / 2))).toBeLessThanOrEqual(2);
      await page.screenshot({ path: `${SHOTS}/z-reveal-${w}x${h}.png` });

      // hidden while the security is empty
      for (const c of (await dev(page)).security)
        await send(page, {
          type: 'moveCard',
          seat: 0,
          uid: c.uid,
          to: { kind: 'pile', zone: 'hand', position: 'top' },
        });
      await expect(page.getByTestId('security-count')).toHaveText('0');
      await expect(button).toHaveCount(0);
    });

  test('compact 667×375: no security reveal button', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await loggedIn(page);
    await startGame(page, 'own');
    await expect(page.getByTestId('security-count')).toHaveText('5');
    await expect(page.getByRole('button', { name: 'Reveal top security card' })).toBeHidden();
  });
});

test.describe('deck reveal button on the deck (human 2026-10-27)', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1366, 768],
    [768, 1024],
  ] as const)
    test(`${w}×${h}: bottom-left of the own deck, reveals the top card with the flight; drops, draw and menu unchanged; hidden when empty`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      const deck = page.getByTestId('deck');
      const button = page.getByRole('button', { name: 'Reveal top deck card' });
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute('title', /top card of your deck/i);
      // only on the own side; no Mill button
      await expect(page.getByTestId('deck-reveal')).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Top card to trash' })).toHaveCount(0);
      // bottom-left corner of the deck card, inside it, as big as the security shield button
      const card = (await deck.boundingBox())!;
      const b = (await button.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(card.x);
      expect(b.x - card.x).toBeLessThanOrEqual(8);
      expect(bottom(b)).toBeLessThanOrEqual(bottom(card));
      expect(bottom(card) - bottom(b)).toBeLessThanOrEqual(8);
      expect(right(b)).toBeLessThanOrEqual(card.x + card.width * 0.6);
      const shield = (await page.getByTestId('security-reveal').boundingBox())!;
      expect(Math.abs(shield.width - b.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(shield.height - b.height)).toBeLessThanOrEqual(0.5);
      // not over the count badge
      const badge = (await page.getByTestId('deck-count').boundingBox())!;
      expect(right(b)).toBeLessThanOrEqual(badge.x);
      if (w !== 768) {
        await page.waitForTimeout(250);
        await page
          .locator('[data-cell="deck"]')
          .screenshot({ path: `${SHOTS}/k-deck-${w}x${h}.png` });
      }

      // drops on the deck top and bottom still land
      const state = () => dev(page);
      const deckN = (await state()).deck.length;
      let uid = await handCards(page).first().getAttribute('data-uid');
      await drag(page, handCards(page).first(), deck, { x: card.width / 2, y: 10 });
      await expect(page.getByTestId('deck-count')).toHaveText(String(deckN + 1));
      expect((await state()).deck[0]!.uid).toBe(uid);
      uid = await handCards(page).first().getAttribute('data-uid');
      await drag(page, handCards(page).first(), page.getByTestId('deck-bottom'));
      await expect(page.getByTestId('deck-count')).toHaveText(String(deckN + 2));
      expect((await state()).deck.at(-1)!.uid).toBe(uid);

      // a click reveals the top card with the deck flight (no draw)
      const hand = await handCards(page).count();
      const top = (await state()).deck[0]!.uid;
      await button.click();
      await expect(page.getByTestId('reveal-flight')).toHaveAttribute('data-source', 'deck');
      await expect(page.getByTestId('deck-count')).toHaveText(String(deckN + 1));
      await expect(page.getByTestId('reveal').locator(`[data-uid="${top}"]`)).toHaveCount(1, {
        timeout: 5000,
      });
      await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 5000 });
      await expect(handCards(page)).toHaveCount(hand);

      // a click on the deck card still draws
      await deck.click({ position: { x: card.width / 2, y: card.height / 3 } });
      await expect(handCards(page)).toHaveCount(hand + 1);

      // the deck menu (also from the button's corner) keeps Mill: top card → trash
      const trashN = Number(await page.getByTestId('trash-count').textContent());
      await button.click({ button: 'right' });
      const menu = page.getByRole('menu', { name: 'Deck' });
      await expect(menu.getByRole('menuitem', { name: 'Top Card to Trash' })).toBeVisible();
      await menu.getByRole('menuitem', { name: 'Top Card to Trash' }).click();
      await expect(page.getByTestId('trash-count')).toHaveText(String(trashN + 1));
      await expect(page.getByTestId('deck-count')).toHaveText(String(deckN - 1));
      await expect(page.getByTestId('reveal').locator('[data-uid]')).toHaveCount(1);

      // hidden while the deck is empty
      await page.evaluate((n) => {
        const g = (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame;
        for (let i = 0; i < n; i++) g.sendAction({ type: 'deckTopToTrash', seat: 0 });
      }, deckN - 1);
      await expect(page.getByTestId('deck-count')).toHaveText('0');
      await expect(button).toHaveCount(0);
    });

  test('compact 667×375: no deck reveal button', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await loggedIn(page);
    await startGame(page, 'own');
    await expect(page.getByTestId('security-count')).toHaveText('5');
    await expect(page.getByRole('button', { name: 'Reveal top deck card' })).toBeHidden();
  });
});

test('security reveal: animation around the big card, 0.5 s longer than a deck reveal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page);
  const flight = page.getByTestId('reveal-flight');
  const deck = await revealDuration(page, () =>
    page.getByRole('button', { name: 'Reveal top deck card' }).click(),
  );
  const security = await revealDuration(page, async () => {
    await revealSecurityTop(page);
    await expect(flight).toHaveAttribute('data-source', 'security');
    const apng = flight.getByTestId('security-animation');
    await expect(apng).toHaveAttribute('src', '/animations/my-security-apng.png');
    // around the card: centred on it and larger
    const a = (await apng.boundingBox())!;
    const c = (await flight.boundingBox())!;
    expect(Math.abs(a.x + a.width / 2 - (c.x + c.width / 2))).toBeLessThanOrEqual(2);
    expect(a.width).toBeGreaterThan(c.width);
    await page.waitForTimeout(1100); // flipped, lingering
    await page.screenshot({ path: `${SHOTS}/game-desktop-1920-security-reveal.png` });
  });
  console.log(`[reveal] deck ${deck.toFixed(0)} ms, security ${security.toFixed(0)} ms`);
  expect(security - deck).toBeGreaterThanOrEqual(500);
  await expect(page.getByTestId('reveal').locator('[data-uid]')).toHaveCount(2);
  await expect(page.getByTestId('security-animation')).toHaveCount(0);
});

/** Per remaining own security slot: its running `security-slide` animations (page-side string). */
const SLIDES = `[...document.querySelectorAll('[data-security-zone="own"] [data-security-uid]')].map((el) => el.getAnimations().filter((a) => a.id === 'security-slide' && a.playState !== 'finished').length)`;
/** The own security cards' boxes (top card first), as `[x, y]` rounded. */
const SECURITY_BOXES = `[...document.querySelectorAll('[data-security-zone="own"] [data-security-uid]')].reverse().map((el) => { const r = el.firstElementChild.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })`;

/** The own security boxes at the slides' start (paused at 0, resumed after reading). */
const SECURITY_BOXES_AT_START = `(() => { const anims = [...document.querySelectorAll('[data-security-zone="own"] [data-security-uid]')].flatMap((el) => el.getAnimations().filter((a) => a.id === 'security-slide')); for (const a of anims) { a.pause(); a.currentTime = 0; } const boxes = ${SECURITY_BOXES}; for (const a of anims) a.play(); return boxes; })()`;

test.describe('security slide: the stack closes up after its top card left (human 2026-11-05)', () => {
  for (const [w, h] of [
    [1440, 900],
    [667, 375],
  ] as const) {
    test(`${w}×${h}: the remaining cards slide (~650 ms) and end in their places`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      await expect(page.getByTestId('security-count')).toHaveText('5');
      const before = await page.evaluate<number[][]>(SECURITY_BOXES);
      await revealSecurityTop(page);
      // all four remaining cards slide; nothing on the pile settles before the flight lands
      await expect.poll(() => page.evaluate<number[]>(SLIDES)).toEqual([1, 1, 1, 1]);
      // FLIP: at its start every remaining card stands where it stood before
      const start = await page.evaluate<number[][]>(SECURITY_BOXES_AT_START);
      for (const [i, [x, y]] of start.entries()) {
        expect(Math.abs(x! - before[i + 1]![0]!)).toBeLessThanOrEqual(1);
        expect(Math.abs(y! - before[i + 1]![1]!)).toBeLessThanOrEqual(1);
      }
      await expect
        .poll(() => page.evaluate<number[]>(SLIDES), { timeout: 2000 })
        .toEqual([0, 0, 0, 0]);
      // the new top card stands where the old one stood (own: the top end of the column)
      const after = await page.evaluate<number[][]>(SECURITY_BOXES);
      expect(after).toHaveLength(4);
      expect(Math.abs(after[0]![0]! - before[0]![0]!)).toBeLessThanOrEqual(1);
      expect(Math.abs(after[0]![1]! - before[0]![1]!)).toBeLessThanOrEqual(1);
      // a direct move of the top card elsewhere (here: to the hand) closes up the same way
      const top = (await dev(page)).security[0]!.uid;
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: top,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
      // (every card that changes place slides; in the shorter compact column, human 2026-11-05,
      // the lowest card keeps its place at 4 → 3 cards, so only the ones above it move)
      await expect
        .poll(async () => {
          const s = await page.evaluate<number[]>(SLIDES);
          return s.length === 3 && s[2] === 1 && s[1] === 1;
        })
        .toBe(true);
    });
  }

  test('reduced motion: no slide', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await startGame(page, 'own');
    await expect(page.getByTestId('security-count')).toHaveText('5');
    await revealSecurityTop(page);
    await expect(page.getByTestId('security-count')).toHaveText('4');
    expect(await page.evaluate<number[]>(SLIDES)).toEqual([0, 0, 0, 0]);
  });
});

test.describe('draw and hatch flights (human 2026-11-05)', () => {
  /** The running flights as `{ kind, side, flip, srcs }` (page-side string: no DOM lib). */
  const FLIGHTS = `[...document.querySelectorAll('[data-testid="card-flight"]')].map((el) => ({ kind: el.dataset.kind, side: el.dataset.side, flip: el.dataset.flip, srcs: [...el.querySelectorAll('img')].map((i) => i.getAttribute('src')) }))`;
  type Flight = { kind: string; side: string; flip: string; srcs: string[] };

  for (const [w, h] of [
    [1440, 900],
    [667, 375],
  ] as const) {
    test(`${w}×${h}: a draw slides deck → hand and flips face up; a hatch slides up and flips; then gone`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 3000 });
      // Every frame from here on: while a card is hidden for its flight, everything drawn over it
      // (cost, level, name, badges: its later siblings) is hidden too (human 2027-01-01).
      await page.evaluate(`(() => {
        const t = (window.__flightOverlays = { frames: 0, overlays: 0, shown: [] });
        const tick = () => {
          for (const img of document.querySelectorAll('[data-flight-hidden]')) {
            t.frames++;
            for (let el = img.nextElementSibling; el; el = el.nextElementSibling) {
              t.overlays++;
              if (getComputedStyle(el).visibility !== 'hidden')
                t.shown.push(el.dataset.testid || el.className);
            }
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })()`);
      await send(page, { type: 'draw', seat: 0 });
      await expect.poll(() => page.evaluate<Flight[]>(FLIGHTS)).toHaveLength(1);
      const [draw] = await page.evaluate<Flight[]>(FLIGHTS);
      expect(draw).toMatchObject({ kind: 'draw', side: 'own', flip: 'true' });
      // sleeve on the back, the drawn card's face on the front
      const drawn = (await dev(page)).hand.at(-1)!.uid;
      const face = await page.locator(`[data-card-uid="${drawn}"]`).getAttribute('src');
      expect(draw!.srcs).toEqual([expect.stringMatching(/sleeve|default/), face]);
      // the real card is hidden while its flight runs, then shows
      await expect(page.locator(`[data-card-uid="${drawn}"]`)).toHaveAttribute(
        'data-flight-hidden',
        '',
      );
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
      await expect(page.locator(`[data-card-uid="${drawn}"]`)).not.toHaveAttribute(
        'data-flight-hidden',
        '',
      );
      // the drawn card lands on the deck's side (human 2026-11-05: the deck right of the hand,
      // compact too since #135) — the hand card nearest the deck — and the flight ends exactly
      // on it (centre of its last frame vs the landed card)
      await page.mouse.move(1, 1);
      const deckBox = (await page.getByTestId('deck').boundingBox())!;
      const handCentres = await handCards(page)
        .locator('img')
        .evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return { uid: e.getAttribute('data-card-uid'), x: r.left + r.width / 2 };
          }),
        );
      const dist = (c: { x: number }) => Math.abs(c.x - centre(deckBox).x);
      const nearest = handCentres.reduce((a, b) => (dist(b) < dist(a) ? b : a));
      expect(nearest.uid).toBe(drawn);
      await page.evaluate(`(() => {
        const t = (window.__flightEnd = { last: null });
        const tick = () => {
          const el = document.querySelector('[data-testid="card-flight"]');
          if (el) {
            const r = el.getBoundingClientRect();
            t.last = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }
          if (!el && t.last) return;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })()`);
      await send(page, { type: 'draw', seat: 0 });
      await expect(page.getByTestId('card-flight')).toHaveCount(1);
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
      const end = await page.evaluate<{ x: number; y: number }>('window.__flightEnd.last');
      const landed = (await dev(page)).hand.at(-1)!.uid;
      const landedBox = (await page.locator(`[data-card-uid="${landed}"]`).boundingBox())!;
      expect(Math.abs(end.x - centre(landedBox).x)).toBeLessThanOrEqual(4);
      expect(Math.abs(end.y - centre(landedBox).y)).toBeLessThanOrEqual(4);
      // draw 3: three staggered flights
      await send(page, { type: 'draw', seat: 0, count: 3 });
      await expect.poll(() => page.evaluate<Flight[]>(FLIGHTS)).toHaveLength(3);
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
      // hatch: upward into the breeding area, flipped face up
      const egg = (await page.getByTestId('egg-deck').boundingBox())!;
      await page.getByTestId('egg-deck').click();
      await expect.poll(() => page.evaluate<Flight[]>(FLIGHTS)).toHaveLength(1);
      expect((await page.evaluate<Flight[]>(FLIGHTS))[0]).toMatchObject({
        kind: 'hatch',
        side: 'own',
        flip: 'true',
      });
      const breeding = (await page.getByTestId('breeding-area').boundingBox())!;
      expect(breeding.y).toBeLessThan(egg.y);
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 2000 });
      // no overlay ever showed over a card still in flight; they were there, and show once landed
      const seen = await page.evaluate<{ frames: number; overlays: number; shown: string[] }>(
        'window.__flightOverlays',
      );
      expect(seen.frames).toBeGreaterThan(0);
      expect(seen.overlays).toBeGreaterThan(0);
      expect(seen.shown).toEqual([]);
      await expect(page.locator('[data-flight-hidden]')).toHaveCount(0);
      await expect(handCards(page).getByTestId('hand-cost').last()).toBeVisible();
      await expect(
        page.getByTestId('breeding-area').getByTestId('badge-level').first(),
      ).toBeVisible();
    });
  }

  test('reduced motion: no flights', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await startGame(page, 'own');
    await send(page, { type: 'draw', seat: 0 });
    await page.getByTestId('egg-deck').click();
    await expect(page.getByTestId('breeding-area').getByTestId('board-stack')).toHaveCount(1);
    await page.waitForTimeout(100);
    await expect(page.getByTestId('card-flight')).toHaveCount(0);
  });
});

test.describe('hatch click only into an empty breeding area (human 2026-11-05)', () => {
  test('occupied: the egg deck click does nothing; empty again: it hatches; drags stay free', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await startGame(page, 'own');
    const stacks = page.getByTestId('breeding-area').getByTestId('board-stack');
    const eggs = page.getByTestId('eggDeck-count');
    const before = Number(await eggs.textContent());
    await page.getByTestId('egg-deck').click();
    await expect(stacks).toHaveCount(1);
    await expect(eggs).toHaveText(String(before - 1));
    // occupied: disabled, a click (forced past the disabled state) changes nothing
    await expect(page.getByTestId('egg-deck')).toBeDisabled();
    await page.getByTestId('egg-deck').click({ force: true });
    await page.waitForTimeout(200);
    await expect(eggs).toHaveText(String(before - 1));
    await expect(stacks).toHaveCount(1);
    // the reducer stays unrestricted (manual simulator): a hatch action still goes through
    await send(page, { type: 'hatch', seat: 0 });
    await expect(eggs).toHaveText(String(before - 2));
    // empty the breeding area (its cards to the trash): the click hatches again
    for (const c of await page.evaluate(
      () =>
        (
          globalThis as unknown as {
            __drasilGame: { getState: () => { breedingArea: { cards: { uid: string }[] } } };
          }
        ).__drasilGame.getState().breedingArea.cards,
    ))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'pile', zone: 'trash', position: 'top' },
      });
    await expect(stacks).toHaveCount(0);
    await expect(page.getByTestId('egg-deck')).toBeEnabled();
    await page.getByTestId('egg-deck').click();
    await expect(stacks).toHaveCount(1);
    await expect(eggs).toHaveText(String(before - 3));
  });
});

test.describe('reveal flip on the memory bar axis (human 2026-10-26)', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1600, 900],
    [1366, 768],
  ] as const)
    test(`${w}×${h}: deck and security flips centre on the memory bar`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page);
      const flight = page.getByTestId('reveal-flight');
      const mem = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
      const memCx = mem.x + mem.width / 2;
      const check = async (source: 'deck' | 'security', shot: string) => {
        await expect(flight).toHaveAttribute('data-source', source);
        const b = (await flight.boundingBox())!;
        expect(Math.abs(b.x + b.width / 2 - memCx)).toBeLessThanOrEqual(2);
        if (w === 1920) {
          await page.waitForTimeout(source === 'deck' ? 650 : 1100);
          await page.screenshot({ path: `${SHOTS}/${shot}` });
        }
        await expect(flight).toHaveCount(0, { timeout: 5000 });
      };
      await page.getByRole('button', { name: 'Reveal top deck card' }).click();
      await check('deck', 'l-reveal-deck-flip-1920.png');
      await revealSecurityTop(page);
      await check('security', 'l-reveal-security-flip-1920.png');
    });
});

test('battle stacks: the fan offset shrinks only for a stack too tall for the cell (3 vs 14 cards), nothing scrolls; breeding tightens so 12 cards fit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page, 'own');
  const s = await dev(page);
  const build = async (cards: { uid: string }[]) => {
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: cards[0]!.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const id = (await dev(page)).battleArea.at(-1)!.id;
    for (const c of cards.slice(1))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'stack', stackId: id, position: 'top' },
        faceUp: true,
      });
    return id;
  };
  const cellBefore = (await page.getByTestId('battle-area').boundingBox())!;
  const small = await build(s.deck.slice(0, 3));
  const big = await build(s.deck.slice(3, 17));
  const offsets = async (id: string) => {
    const el = page.locator(`[data-stack-id="${id}"]`);
    await expect(el.locator(':scope > [data-uid]')).toHaveCount(id === small ? 3 : 14);
    const tops = await el
      .locator(':scope > [data-uid] img')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    return tops.slice(1).map((t, i) => tops[i]! - t);
  };
  const a = await offsets(small);
  const b = await offsets(big);
  // the small stack keeps the full step (18 % of the card height); the tall one an even, smaller one
  const cardH = (await page.locator(`[data-stack-id="${small}"] img`).first().boundingBox())!
    .height;
  for (const d of a) expect(Math.abs(d - cardH * 0.18)).toBeLessThanOrEqual(0.5);
  for (const d of b) expect(Math.abs(d - b[0]!)).toBeLessThanOrEqual(0.5);
  expect(b[0]).toBeGreaterThan(0);
  expect(b[0]).toBeLessThan(a[0]! - 1);
  // the battle cell does not scroll and its box does not change (human 2026-12-25, #150)
  const area = page.getByTestId('battle-area');
  expect(Math.abs((await area.boundingBox())!.height - cellBefore.height)).toBeLessThanOrEqual(1);
  expect(await area.evaluate((el) => [el.scrollHeight - el.clientHeight, el.scrollTop])).toEqual([
    0, 0,
  ]);
  // stacks stay anchored at the bottom: the bottom cards of both stacks line up
  const bottoms = await page
    .locator('[data-testid="battle-row"] > [data-stack-id] > [data-uid]:first-child img')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().bottom)));
  expect(new Set(bottoms).size).toBe(1);
  // the tall stack's top card and its badges lie inside the cell, nothing clipped
  const topCard = page.locator(`[data-stack-id="${big}"] > [data-uid]`).last();
  const view = (await area.boundingBox())!;
  const dp = page.locator(`[data-stack-id="${big}"]`).getByTestId('badge-dp');
  for (const el of [topCard.locator('img'), dp]) {
    const r = (await el.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(view.y - 0.5);
    expect(r.y + r.height).toBeLessThanOrEqual(view.y + view.height + 0.5);
  }
  await page.getByTestId('battle-area').screenshot({ path: `${SHOTS}/battle-fan-3-vs-14.png` });

  // breeding tightens instead: 12 cards fit inside the cell, the offset shrinks below the
  // battle's (12: with the desktop tiers × 0.9 nine cards fit untightened)
  for (const c of s.deck.slice(17, 29))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'breeding' },
      faceUp: true,
    });
  const breeding = page.getByTestId('breeding-area');
  const bStack = breeding.getByTestId('board-stack');
  await expect(bStack.locator(':scope > [data-uid]')).toHaveCount(12);
  const cell = (await breeding.boundingBox())!;
  const imgs = await bStack.locator(':scope > [data-uid] img').evaluateAll((els) =>
    els.map((e) => ({
      top: e.getBoundingClientRect().top,
      bottom: e.getBoundingClientRect().bottom,
    })),
  );
  for (const r of imgs) {
    expect(r.top).toBeGreaterThanOrEqual(cell.y - 0.5);
    expect(r.bottom).toBeLessThanOrEqual(cell.y + cell.height + 0.5);
  }
  const step = imgs[0]!.top - imgs[1]!.top;
  expect(step).toBeGreaterThan(0);
  expect(step).toBeLessThan(a[0]!);
  expect(await breeding.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  await breeding.screenshot({ path: `${SHOTS}/breeding-fit-12.png` });
});

const session = (page: Page) =>
  page.evaluate(() =>
    (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getSession(),
  );

/** Selector of the deck dialog's scrolling content. */
const DECK_SCROLLER = 'dialog[open] .overflow-y-auto';
type DevStorage = { localStorage: { setItem: (key: string, value: string) => void } };

/** Own decks beside the fixture deck: an incomplete one and one with a custom card. */
const withMoreDecks = (page: Page) =>
  page.route('**/api/decks', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        FIXTURE_DECK,
        { ...FIXTURE_DECK, id: 'd-half', name: 'Half Deck', main: FIXTURE_DECK.main.slice(0, 20) },
        {
          ...FIXTURE_DECK,
          id: 'd-custom',
          name: 'Custom Deck',
          main: [...FIXTURE_DECK.main.slice(0, 49), 'CUSTOM-001'],
        },
      ]),
    }),
  );

test.describe('/playground entry: deck button and dialog in the page bar', () => {
  test('the default own deck starts by itself, cards only after the deck lists; switching restarts', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loggedIn(page);
    const events: string[] = [];
    page.on('request', (r) => r.url().endsWith('/api/cards') && events.push('cards-request'));
    page.on('response', (r) => {
      if (r.url().endsWith('/api/decks')) events.push('decks');
      if (r.url().endsWith('/api/decks/starters')) events.push('starters');
    });
    await page.goto('/playground');
    const trigger = deckButton(page);
    // the default (first own deck) is shown and running
    await expect(trigger).toHaveText('Fixture Deck');
    await expect(trigger).toHaveAccessibleName('Deck: Fixture Deck');
    await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expectPlaygroundRunning(page);
    expect(await session(page)).toMatchObject({ status: 'playing', deckName: 'Fixture Deck' });
    // the cards were requested by the deck choice, i.e. after both deck lists had arrived
    const cardsAt = events.indexOf('cards-request');
    expect(events.indexOf('decks')).toBeGreaterThanOrEqual(0);
    expect(cardsAt).toBeGreaterThan(events.indexOf('decks'));
    expect(cardsAt).toBeGreaterThan(events.indexOf('starters'));

    // layout: back + title at the left edge, the deck button centred, "Restart" (#143) and the friends
    // button (ADR-075) at the right edge
    const nav = page.getByRole('navigation', { name: 'Page' });
    const bar = (await nav.boundingBox())!;
    const back = (await page.getByRole('button', { name: 'Back' }).boundingBox())!;
    const title = (await page
      .getByRole('heading', { level: 1, name: 'Playground' })
      .boundingBox())!;
    const sel = (await trigger.boundingBox())!;
    const newGame = (await page.getByRole('button', { name: 'Restart' }).boundingBox())!;
    expect(back.x - bar.x).toBeLessThanOrEqual(20);
    expect(title.x).toBeGreaterThan(back.x + back.width);
    expect(title.x - (back.x + back.width)).toBeLessThanOrEqual(16);
    expect(Math.abs(sel.x + sel.width / 2 - (bar.x + bar.width / 2))).toBeLessThanOrEqual(2);
    const friends = (await nav.getByTestId('friends-button').boundingBox())!;
    expect(friends.x).toBeGreaterThanOrEqual(newGame.x + newGame.width);
    expect(friends.x - (newGame.x + newGame.width)).toBeLessThanOrEqual(16);
    expect(bar.x + bar.width - (friends.x + friends.width)).toBeLessThanOrEqual(20);
    await page.waitForTimeout(1500); // title decode effect finished
    await nav.screenshot({ path: `${SHOTS}/test-header-1920.png` });

    // open: both sections, the current deck lit and focused
    await trigger.click();
    const dialog = deckDialog(page);
    await expect(dialog).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(dialog.getByRole('region')).toHaveCount(2);
    await expect(dialog.getByRole('heading', { level: 3, name: 'My decks' })).toBeVisible();
    await expect(dialog.getByRole('heading', { level: 3, name: 'Starter decks' })).toBeVisible();
    await expect(deckChoice(page, 'Fixture Deck')).toHaveAttribute('aria-pressed', 'true');
    await expect(deckChoice(page, 'Fixture Deck')).toBeFocused();
    await expect(dialog.locator('[aria-pressed="true"]')).toHaveCount(1);
    const own = dialog.locator('[data-deck-id="mine:d1"]');
    await expect(own).toHaveAttribute('data-chosen', 'true');
    await expect(own).toHaveAttribute('data-deck-color', 'red');
    await expect(own).toHaveCSS('box-shadow', /rgb\(255, 170, 176\)/);
    // the other decks are not dimmed
    await expect(dialog.locator('[data-dim="true"]')).toHaveCount(0);
    // Escape closes and returns focus to the button
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    // the native `close` event arrives a frame later
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // keyboard: open, Tab to the next deck (the first starter), Enter → the game restarts with it
    await trigger.press('Enter');
    await expect(deckChoice(page, 'Fixture Deck')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(deckChoice(page, FIRST_STARTER_DECK)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Start a new game?' })).toHaveCount(0);
    await expect(trigger).toHaveText(FIRST_STARTER_DECK);
    await expect.poll(async () => (await session(page)).deckName).toBe(FIRST_STARTER_DECK);
    // the new game runs at once, no mulligan (#170)
    await expectPlaygroundRunning(page);
    // the button was disabled during the start; it has the focus again
    await expect(trigger).toBeFocused();
    // … mouse: back to the own deck, again a direct restart
    await trigger.click();
    await deckChoice(page, 'Fixture Deck').click();
    await expect(page.getByRole('dialog', { name: 'Start a new game?' })).toHaveCount(0);
    await expect(trigger).toHaveText('Fixture Deck');
    await expect.poll(async () => (await session(page)).deckName).toBe('Fixture Deck');
    await expectPlaygroundRunning(page);
    // a backdrop click, the close button and the current deck itself close without a restart
    const uid = (await dev(page)).hand[0]!.uid;
    for (const close of [
      () => page.mouse.click(40, 700),
      () => dialog.getByRole('button', { name: 'Close' }).click(),
      () => deckChoice(page, 'Fixture Deck').click(),
    ]) {
      await trigger.click();
      await expect(dialog).toBeVisible();
      await close();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await expect(trigger).toHaveText('Fixture Deck');
    }
    await page.waitForTimeout(300);
    expect((await dev(page)).hand[0]!.uid).toBe(uid);
    // "Restart" (formerly "New game", ADR-063) restarts with the current selection
    await page.getByRole('button', { name: 'Restart' }).click();
    await expect.poll(async () => (await dev(page)).hand[0]?.uid).not.toBe(uid);
    await expectPlaygroundRunning(page);
    await expect(trigger).toHaveText('Fixture Deck');
  });

  test('no own decks: the first starter is the default and starts', async ({ page }) => {
    await loggedIn(page);
    await page.route('**/api/decks', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await page.goto('/playground');
    const trigger = deckButton(page);
    await expect(trigger).toHaveText(FIRST_STARTER_DECK);
    await expect.poll(async () => (await session(page)).deckName).toBe(FIRST_STARTER_DECK);
    await expectPlaygroundRunning(page);
    await trigger.click();
    await expect(deckDialog(page).getByRole('region')).toHaveCount(1);
    await expect(deckDialog(page).getByRole('region', { name: 'Starter decks' })).toBeVisible();
  });

  test('no decks at all: the button is disabled and says so', async ({ page }) => {
    await loggedIn(page);
    const empty = { status: 200, contentType: 'application/json', body: '[]' };
    await page.route('**/api/decks', (route) => route.fulfill(empty));
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/decks/starters', async (route) => {
      await held;
      await route.fulfill(empty);
    });
    await page.goto('/playground');
    await expect(deckButton(page)).toHaveText('Loading decks…');
    await expect(deckButton(page)).toBeDisabled();
    release();
    await expect(deckButton(page)).toHaveText('No decks');
    await expect(deckButton(page)).toBeDisabled();
  });

  test('an incomplete deck is dimmed, tagged and cannot be chosen; a custom-card deck can', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await withMoreDecks(page);
    await page.goto('/playground');
    await expectPlaygroundRunning(page);
    await deckButton(page).click();
    const half = deckDialog(page).locator('[data-deck-id="mine:d-half"]');
    await expect(half).toHaveAttribute('data-dim', 'true');
    await expect(half.getByText('Incomplete', { exact: true })).toBeVisible();
    const choose = deckDialog(page).getByRole('button', { name: 'Choose Half Deck (incomplete)' });
    await expect(choose).toBeDisabled();
    await choose.click({ force: true });
    await expect(deckDialog(page)).toBeVisible();
    await expect(deckButton(page)).toHaveText('Fixture Deck');
    await expect(deckButton(page).getByTestId('custom-card-mark')).toHaveCount(0);
    // custom cards are allowed here (ADR-091): the wrench on the card and then on the button
    const custom = deckDialog(page).locator('[data-deck-id="mine:d-custom"]');
    await expect(custom.getByTestId('custom-card-mark')).toBeVisible();
    await deckChoice(page, 'Custom Deck, contains custom cards').click();
    await expect.poll(async () => (await session(page)).deckName).toBe('Custom Deck');
    await expectPlaygroundRunning(page);
    await expect(deckButton(page)).toHaveAccessibleName('Deck: Custom Deck');
    await expect(deckButton(page).getByTestId('custom-card-mark')).toBeVisible();
  });

  for (const [w, h, perRow] of [
    [1440, 900, 3],
    [844, 390, 2],
    [390, 844, 1],
  ] as const)
    for (const theme of ['digital', 'nature'] as const)
      test(`${w}×${h} ${theme}: the dialog's card grid fits and scrolls inside itself`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.addInitScript(
          (t) => (globalThis as unknown as DevStorage).localStorage.setItem('drasil.theme', t),
          theme,
        );
        await loggedIn(page);
        await withMoreDecks(page);
        await page.goto('/playground');
        await expect.poll(async () => (await session(page)).status).toBe('playing');
        await expect(deckButton(page)).toBeEnabled();
        const handle = page.getByTestId('page-bar-handle');
        if (h < 600) await handle.click();
        await page.waitForTimeout(1500); // title decode effect finished
        await page.screenshot({
          path: `${SHOTS}/deck-button-${theme}-${w}.png`,
          clip: { x: 0, y: 0, width: w, height: 64 },
        });
        await deckButton(page).click();
        await expect(deckChoice(page, 'Fixture Deck')).toBeFocused();
        const boxes = await deckDialog(page)
          .getByRole('region', { name: 'Starter decks' })
          .getByTestId('deck-dialog-card')
          .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as Box));
        expect(boxes.filter((b) => b.y === boxes[0]!.y)).toHaveLength(perRow);
        for (const b of boxes) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.x + b.width).toBeLessThanOrEqual(w);
        }
        await page.screenshot({ path: `${SHOTS}/deck-dialog-${theme}-${w}x${h}.png` });
        // the panel stays on screen, its content scrolls, never sideways
        const panel = (await deckDialog(page).boundingBox())!;
        expect(panel.y).toBeGreaterThanOrEqual(0);
        expect(panel.y + panel.height).toBeLessThanOrEqual(h);
        const size = await page.evaluate<number[]>(
          `(() => { const e = document.querySelector('${DECK_SCROLLER}'); return [e.scrollHeight, e.clientHeight, e.scrollWidth, e.clientWidth]; })()`,
        );
        expect(size[0]).toBeGreaterThan(size[1]! + 50);
        expect(size[2]).toBeLessThanOrEqual(size[3]!);
        await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
        await page.mouse.wheel(0, 400);
        await expect.poll(() => scrollTopOf(page, DECK_SCROLLER)).toBeGreaterThan(100);
        expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
        // compact: the revealed bar stays while the dialog is used
        if (h < 600) await expect(handle).toHaveAttribute('aria-expanded', 'true');
      });

  for (const [w, max] of [
    [1440, 224],
    [1024, 224],
    [390, 120],
  ] as const)
    test(`${w}: a long deck name is cut with an ellipsis, the button stays centred`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: w > 600 ? 900 : 844 });
      await loggedIn(page);
      const name = 'A custom deck with a really very long name';
      const main = [...FIXTURE_DECK.main.slice(0, 49), 'CUSTOM-001'];
      await page.route('**/api/decks', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ ...FIXTURE_DECK, name, main }]),
        }),
      );
      await page.goto('/playground');
      await expect(deckButton(page)).toHaveAccessibleName(`Deck: ${name}`);
      await expect(deckButton(page)).toBeEnabled();
      const bar = (await page.getByRole('navigation', { name: 'Page' }).boundingBox())!;
      const b = (await deckButton(page).boundingBox())!;
      expect(b.width).toBeLessThanOrEqual(max);
      expect(b.width).toBeGreaterThan(max - 20);
      expect(b.height).toBe(36);
      if (w > 600)
        expect(Math.abs(b.x + b.width / 2 - (bar.x + bar.width / 2))).toBeLessThanOrEqual(2);
      await expect(deckButton(page).getByTestId('custom-card-mark')).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(1500); // title decode effect finished
      await page.screenshot({
        path: `${SHOTS}/deck-button-long-${w}.png`,
        clip: { x: 0, y: 0, width: w, height: 64 },
      });
    });

  test('opening again on a deck further down shows its card', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await startGame(page);
    await deckButton(page).click();
    await expect(deckChoice(page, GALLANTMON_DECK)).toBeFocused();
    await expect(deckChoice(page, GALLANTMON_DECK)).toBeInViewport({ ratio: 1 });
  });

  test('390: the page bar fits (back + title left, deck button centre, Restart right)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loggedIn(page);
    await page.goto('/playground');
    const bar = page.getByRole('navigation', { name: 'Page' });
    const trigger = deckButton(page);
    await expect.poll(async () => (await session(page)).status).toBe('playing');
    // portrait phone: the rotate screen instead of the board
    await expect(page.getByTestId('rotate-screen')).toBeVisible();
    await expect(page.getByTestId('game-board')).toHaveCount(0);
    await expect(trigger).toBeEnabled();
    const b = (await bar.boundingBox())!;
    for (const el of [trigger, page.getByRole('button', { name: 'Restart' })]) {
      const r = (await el.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(b.x);
      expect(r.x + r.width).toBeLessThanOrEqual(b.x + b.width);
      expect(r.y + r.height).toBeLessThanOrEqual(b.y + b.height);
    }
    // the title stays readable: it ends before the button starts
    const title = (await bar.getByRole('heading', { level: 1 }).boundingBox())!;
    expect(title.x + title.width).toBeLessThanOrEqual((await trigger.boundingBox())!.x);
    await expectNoPageScroll(page);
    await page.waitForTimeout(1500); // title decode effect finished
    await bar.screenshot({ path: `${SHOTS}/test-header-390.png` });
  });
});

/* The mulligan dialog itself is online only now: `online-game.spec.ts`, "mulligan dialog". */
test.describe('no mulligan in the playground (human 2027-01-01, divergence #170)', () => {
  const logKinds = async (page: Page) => (await dev(page)).log.map((l) => l.entry.kind);

  /** Running, nothing asked, and no mulligan line in the log. */
  async function expectStarted(page: Page) {
    await expectPlaygroundRunning(page);
    expect((await dev(page)).hand).toHaveLength(5);
    const kinds = await logKinds(page);
    expect(kinds).not.toContain('mulligan');
    // one boot stage line: "Game Start", no "Mulligan Phase"
    expect(kinds.filter((k) => k === 'bootStage')).toHaveLength(1);
  }

  for (const [w, h] of [
    [1920, 1080],
    [667, 375],
  ] as const)
    test(`${w}×${h}: entry, Restart and a deck change start at once with the 5 dealt cards`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await page.goto('/playground');
      await expectStarted(page);
      await page.screenshot({ path: `${SHOTS}/playground-start-${w}x${h}.png` });
      const reveal = async () => {
        if (h >= 600) return;
        const handle = page.getByTestId('page-bar-handle');
        if ((await handle.getAttribute('aria-expanded')) !== 'true') await handle.click();
        await expect(handle).toHaveAttribute('aria-expanded', 'true');
      };
      // playable right away: the phase button
      await page.getByTestId('phase').click();
      await expect(page.getByTestId('phase')).toContainText('MAIN');

      const first = (await dev(page)).hand.map((c) => c.uid);
      await reveal();
      await page.getByRole('button', { name: 'Restart' }).click();
      await expect.poll(async () => (await dev(page)).hand[0]?.uid).not.toBe(first[0]);
      await expectStarted(page);
      // … and PASS TURN (memory left: it asks first)
      await page.getByRole('button', { name: 'Pass turn' }).click();
      await page.getByTestId('pass-turn-confirm').click();
      await expect.poll(() => logKinds(page)).toContain('phase');

      await reveal();
      await pickDeck(page, GALLANTMON_DECK);
      await expect.poll(async () => (await session(page)).deckName).toBe(GALLANTMON_DECK);
      await expectStarted(page);
    });
});

test('a board dialog (token picker) is scoped to the board and closes with Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page, 'own');
  const area = (await page.getByTestId('battle-area').boundingBox())!;
  await page.mouse.click(area.x + 12, area.y + 12, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Place Token' }).click();
  const token = page.getByRole('dialog', { name: 'Choose a token to place' });
  await expect(token).toBeVisible();
  expect(await token.evaluate((el) => !!el.closest('[data-testid="game-board"]'))).toBe(true);
  // the page bar stays clickable: Restart works with the dialog open
  await page.getByRole('button', { name: 'Restart' }).click({ trial: true });
  await page.keyboard.press('Escape');
  await expect(token).toHaveCount(0);
});

test('battle area menu: Place Token only on own empty battle space, stacks keep their menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loggedIn(page);
  await startGame(page, 'own');
  const s = await dev(page);
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: s.hand[0]!.uid,
    to: { kind: 'newStack' },
    faceUp: true,
  });
  await expect(stacks(page)).toHaveCount(1);
  // a stack card keeps the field menu (no Place Token there)
  await stacks(page).first().locator('[data-uid]').first().click({ button: 'right' });
  await expect(page.getByRole('menu', { name: 'Field card' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Place Token' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // the opponent's battle area has no menu
  const opp = (await page.getByTestId('opp-battle').boundingBox())!;
  await page.mouse.click(opp.x + opp.width / 2, opp.y + opp.height / 2, { button: 'right' });
  await expect(page.getByRole('menu')).toHaveCount(0);
  // empty own battle space → Place Token → picker (icon circle-dot) → a token stack appears
  const area = (await page.getByTestId('battle-area').boundingBox())!;
  await page.mouse.click(area.x + 12, area.y + 12, { button: 'right' });
  const item = page
    .getByRole('menu', { name: 'Battle area' })
    .getByRole('menuitem', { name: 'Place Token' });
  await expect(item.locator('svg[data-icon="circle-dot"]')).toHaveCount(1);
  await item.click();
  const picker = page.getByRole('dialog', { name: 'Choose a token to place' });
  await expect(picker).toBeVisible();
  await picker.getByRole('button').filter({ hasText: 'Amon' }).first().click();
  await expect(picker).toHaveCount(0);
  await expect(stacks(page)).toHaveCount(2);
});

test.describe('reveal overlay', () => {
  test('no zone chrome, not a drop target, clicks pass through; cards drag out at the usual size', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await loggedIn(page);
    await startGame(page, 'own');
    for (let i = 0; i < 2; i++) {
      await send(page, { type: 'revealFromDeck', seat: 0, position: 'top' });
      await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 4000 });
    }
    const overlay = page.getByTestId('reveal');
    const revealed = overlay.locator('[data-uid]');
    await expect(revealed).toHaveCount(2);
    // no tile, no background, no pagination; the area itself takes no pointer events
    await expect(overlay).toHaveCSS('background-image', 'none');
    await expect(overlay).toHaveCSS('pointer-events', 'none');
    await expect(overlay.locator('button')).toHaveCount(0);
    await expect(overlay.locator('[data-drop]')).toHaveCount(0);
    // beside the cards, a click reaches the board under the overlay (the memory bar)
    const box = (await overlay.boundingBox())!;
    const hit = await page.evaluate<string | null>(
      `document.elementFromPoint(${box.x + 4}, ${box.y + box.height / 2})?.closest('[data-testid="reveal"]') ? 'overlay' : 'board'`,
    );
    expect(hit).toBe('board');
    // the revealed card has the hand card's size and drags (the drag preview too)
    const hand = (await handCards(page).first().locator('img').boundingBox())!;
    const card = (await revealed.last().locator('img').boundingBox())!;
    expect(Math.abs(card.height - hand.height)).toBeLessThanOrEqual(1);
    await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
    await page.mouse.down();
    await page.mouse.move(card.x + card.width / 2 - 60, card.y + card.height / 2 - 40, {
      steps: 6,
    });
    const preview = (await page.getByTestId('drag-preview').locator('img').boundingBox())!;
    expect(Math.abs(preview.width - hand.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(preview.height - hand.height)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    // drag both out to the trash: the overlay unmounts
    for (let i = 0; i < 2; i++) await drag(page, revealed.first(), page.getByTestId('trash'));
    await expect(page.getByTestId('reveal')).toHaveCount(0);
  });

  test("the opponent's reveal shows read-only in the same place", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await loggedIn(page);
    await startGame(page, 'own');
    // seat 1 has no deck in training: put one card into its reveal directly (dev store)
    await page.evaluate(async () => {
      const { useGameStore } = await import('/src/state/gameStore.ts' as string);
      const s = useGameStore.getState();
      const card = s.deck[0];
      const players = [...s.game.players];
      players[1] = { ...players[1], reveal: [{ ...card, uid: 'opp-r1', faceUp: true }] };
      useGameStore.setState({ game: { ...s.game, players } });
    });
    const overlay = page.getByTestId('opp-reveal');
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveCSS('pointer-events', 'none');
    await expect(page.getByTestId('reveal')).toHaveCount(0);
    // the same place as an own reveal: on the memory bar's axis (since 2027-01-01 shifted onto
    // the battle area's centre at this width too, right of the board's)
    const board = (await page.getByTestId('game-board').boundingBox())!;
    const mem = (await page.getByRole('group', { name: 'Memory' }).boundingBox())!;
    const img = (await overlay.locator('img').boundingBox())!;
    expect(Math.abs(img.x + img.width / 2 - (mem.x + mem.width / 2))).toBeLessThanOrEqual(2);
    expect(img.x + img.width / 2).toBeGreaterThan(board.x + board.width / 2 + 5);
  });
});

/** `matrix3d` of an element's computed transform (16 numbers, column-major). */
async function matrix3d(el: Locator): Promise<number[]> {
  const matrix = await el.evaluate(
    (e) =>
      (
        globalThis as unknown as { getComputedStyle: (e: unknown) => { transform: string } }
      ).getComputedStyle(e).transform,
  );
  expect(matrix).toMatch(/^matrix3d\(/);
  return matrix.slice(9, -1).split(',').map(Number);
}

/** Moves cards from the deck into the hand until it holds `n`. */
async function fillHand(page: Page, n: number) {
  const s = await dev(page);
  for (const c of s.deck.slice(0, n - s.hand.length))
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: c.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
  await expect(handCards(page)).toHaveCount(n);
}

const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const layoutWidth = (l: Locator) =>
  l.evaluate((e) => (e as unknown as { offsetWidth: number }).offsetWidth);

/** Hand / opponent-hand card boxes, left → right on screen. */
async function handRow(page: Page, testId: 'hand' | 'opp-hand') {
  const boxes = await page
    .getByTestId(testId)
    .locator(':scope > *')
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }),
    );
  return boxes.sort((a, b) => a.x - b.x);
}

for (const [w, h] of [
  [667, 375],
  [844, 390],
  [932, 430],
  [1024, 520],
  [1366, 599],
] as const)
  test(`compact landscape ${w}×${h}: one tilted table of two fields with side columns, flat hands as straight rows, controls flat at the edges`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await startGame(page, 'own');
    // the solo opponent is set up for real at the start (same deck: hand, security, eggs, token)
    await expectNoPageScroll(page);
    // the two fields carry the same perspective rotation about X
    // (m11 = 1, m22 = cos θ = m33, m23 = sin θ, m24 = −sin θ / p), never flatter than 20°
    const opp = await matrix3d(page.getByTestId('opp-field'));
    const own = await matrix3d(page.getByTestId('own-field'));
    for (const m of [opp, own]) {
      expect(m[0]).toBeCloseTo(1, 3);
      expect(m[5]).toBeCloseTo(m[10]!, 3);
      expect(m[7]).toBeLessThan(0);
    }
    for (const i of [5, 6, 7, 10]) expect(own[i]).toBeCloseTo(opp[i]!, 5);
    const tilt = (Math.acos(own[5]!) * 180) / Math.PI;
    expect(tilt).toBeGreaterThanOrEqual(19.9);
    // one continuous trapezoid filling the height between the two hand strips
    const field = (await page.getByTestId('own-field').boundingBox())!;
    const oppBox = (await page.getByTestId('opp-field').boundingBox())!;
    expect(field.y - (oppBox.y + oppBox.height)).toBeGreaterThanOrEqual(0);
    expect(field.y - (oppBox.y + oppBox.height)).toBeLessThanOrEqual(5);
    expect(oppBox.y).toBeGreaterThanOrEqual(0);
    expect(oppBox.y).toBeLessThanOrEqual(40);
    // the hands lie at the edges: thin strips below / above the fields
    expect(h - bottom(field)).toBeGreaterThanOrEqual(30);
    expect(h - bottom(field)).toBeLessThanOrEqual(48);
    // no bottom row, no deck tools, no reveal button on the deck
    await expect(page.getByTestId('bottom-row')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Deck tools' })).toBeHidden();
    await expect(page.getByTestId('deck-reveal')).toBeHidden();
    // own field (human 2026-11-05, divergence #86; sides swapped 2026-11-15, #135; right column
    // reworked, #139): left column sideways security over the trash | battle | right column as
    // wide: breeding as tall as the security over the deck (full size, down to the board edge
    // like the trash); in the right side column the egg deck on the breeding / deck seam, the
    // avatar below it
    const box = async (name: string) =>
      (await page.locator(`[data-cell="${name}"]`).boundingBox())!;
    const [breeding, egg, battle, security, avatar, trash, deck, handCell] = await Promise.all(
      ['breeding', 'egg', 'battle', 'security', 'avatar', 'trash', 'deck', 'hand'].map(box),
    );
    expect(centre(breeding).x).toBeGreaterThan(centre(battle).x + battle.width / 3);
    expect(centre(security).x).toBeLessThan(centre(battle).x - battle.width / 3);
    expect(centre(trash).y).toBeGreaterThan(bottom(security) - 2);
    expect(centre(trash).x).toBeLessThan(battle.x);
    expect(centre(deck).y).toBeGreaterThan(bottom(breeding) - 2);
    expect(centre(deck).x).toBeGreaterThan(right(battle));
    // layout boxes (the plane's own coordinates, unaffected by the tilt)
    type L = { left: number; top: number; width: number; height: number };
    const layout = (l: Locator): Promise<L> =>
      l.evaluate((e) => {
        const el = e as unknown as {
          offsetLeft: number;
          offsetTop: number;
          offsetWidth: number;
          offsetHeight: number;
        };
        return {
          left: el.offsetLeft,
          top: el.offsetTop,
          width: el.offsetWidth,
          height: el.offsetHeight,
        };
      });
    const ownL = (name: string) => layout(page.locator(`[data-cell="${name}"]`));
    const [lSec, lBreed, lTrash, lDeck, lEgg, lAvatar] = await Promise.all(
      ['security', 'breeding', 'trash', 'deck', 'egg', 'avatar'].map(ownL),
    );
    const fieldW = await layoutWidth(page.getByTestId('own-field'));
    const fieldH = await page
      .getByTestId('own-field')
      .evaluate((e) => (e as unknown as { offsetHeight: number }).offsetHeight);
    // breeding exactly as tall as the security (same top and bottom), as wide
    expect(Math.abs(lBreed.top - lSec.top)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(lBreed.height - lSec.height)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(lBreed.width - lSec.width)).toBeLessThanOrEqual(1);
    // the deck mirrors the trash: same size, same height, at the field's right edge
    for (const k of ['top', 'width', 'height'] as const)
      expect(Math.abs(lDeck[k] - lTrash[k]), k).toBeLessThanOrEqual(0.5);
    expect(Math.abs(lDeck.left + lDeck.width - fieldW)).toBeLessThanOrEqual(0.5);
    expect(lTrash.left).toBe(0);
    expect(lDeck.top).toBeGreaterThan(lBreed.top + lBreed.height);
    // the egg deck: as high as the deck, outside the field's right edge, vertically centred on
    // the seam between breeding area and deck
    expect(lEgg.left).toBeGreaterThanOrEqual(fieldW);
    expect(Math.abs(lEgg.height - lDeck.height)).toBeLessThanOrEqual(0.5);
    const seam = (lBreed.top + lBreed.height + lDeck.top) / 2;
    expect(Math.abs(lEgg.top + lEgg.height / 2 - seam)).toBeLessThanOrEqual(0.5);
    // the avatar: the corner below the egg deck, right of the deck, down to the board edge
    expect(lAvatar.left).toBeGreaterThanOrEqual(fieldW);
    expect(lAvatar.top).toBeGreaterThanOrEqual(lEgg.top + lEgg.height);
    expect(lAvatar.top + lAvatar.height).toBeGreaterThan(fieldH);
    expect(bottom(avatar)).toBeLessThanOrEqual(h);
    // the egg deck, the deck and the trash cards keep the card ratio, as wide as the turned
    // security cards (the empty trash: its placeholder has the card size)
    const layoutH = (l: Locator) =>
      l.evaluate((e) => (e as unknown as { offsetHeight: number }).offsetHeight);
    const secImg = page.locator('[data-security-top] img');
    for (const img of [
      page.getByTestId('trash').locator(':scope > *').first(),
      page.getByTestId('deck').locator('img'),
      page.getByTestId('egg-deck').locator('img'),
    ]) {
      const [tw, th] = [await layoutWidth(img), await layoutH(img)];
      expect(Math.abs(th / tw - 1.4)).toBeLessThanOrEqual(0.02);
      expect(Math.abs(tw - (await layoutH(secImg)))).toBeLessThanOrEqual(1);
    }
    // counts are badges on the piles; the bottom drop zones on the piles' lower part
    for (const [pileId, countId, underId] of [
      ['egg-deck', 'eggDeck-count', 'eggDeck-bottom'],
      ['deck', 'deck-count', 'deck-bottom'],
    ] as const) {
      const p = (await page.getByTestId(pileId).boundingBox())!;
      const c = (await page.getByTestId(countId).boundingBox())!;
      expect(c.y).toBeGreaterThan(centre(p).y);
      expect(c.x).toBeGreaterThan(centre(p).x);
      await expect(page.getByTestId(countId)).toHaveCSS('position', 'absolute');
      const under = (await page.getByTestId(underId).boundingBox())!;
      expect(under.y).toBeGreaterThan(centre(p).y);
      expect(bottom(under)).toBeLessThanOrEqual(bottom(p) + 1);
    }
    // the trash and the deck reach down to the board edge, into the strip beyond the field
    for (const b of [trash, deck]) {
      expect(bottom(b)).toBeGreaterThan(bottom(field) + 10);
      expect(bottom(b)).toBeLessThanOrEqual(h);
    }
    expect(security.y + security.height).toBeLessThanOrEqual(trash.y + 1);
    expect(breeding.y + breeding.height).toBeLessThanOrEqual(deck.y + 1);
    // the avatar: click-through, in the field's plane, right of the hand cell
    expect(
      await page
        .locator('[data-cell="avatar"]')
        .evaluate((e) => e.closest('[data-testid="own-field"]')),
    ).not.toBeNull();
    await expect(page.locator('[data-cell="avatar"]')).toHaveCSS('position', 'absolute');
    await expect(page.locator('[data-cell="avatar"]')).toHaveCSS('pointer-events', 'none');
    // (its cell, as wide as the egg deck, may run past the screen edge; the sprite is centred)
    expect(centre(avatar).x).toBeLessThan(w - 10);
    expect(right(handCell)).toBeLessThanOrEqual(avatar.x + 1);
    // (the own egg deck may run a few px past the screen edge, #139)
    expect(egg.x).toBeLessThan(w - 40);
    // the hand is centred over the battle area
    expect(Math.abs(centre(handCell).x - centre(battle).x)).toBeLessThanOrEqual(2);
    await expect(page.getByTestId('player-badge')).toBeVisible();
    // the security cards turned sideways (landscape), sized to the column width
    const topCard = (await page.locator('[data-security-top] img').boundingBox())!;
    expect(topCard.width).toBeGreaterThan(topCard.height * 1.2);
    expect(topCard.width).toBeLessThanOrEqual(security.width);
    // five sideways security cards stacked downward inside the security cell (top card at the
    // top), the under zone below the pile
    const slots = page.locator('[data-cell="security"] [data-testid="security-slot"]');
    await expect(slots).toHaveCount(5);
    const slotBoxes = await slots.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })),
    );
    for (const b of slotBoxes) {
      expect(b.top).toBeGreaterThanOrEqual(security.y - 1);
      expect(b.bottom).toBeLessThanOrEqual(bottom(security) + 1);
    }
    // DOM order bottom → top: the top card's slot is the highest
    expect(slotBoxes.at(-1)!.top).toBeLessThan(slotBoxes[0]!.top);
    const pile = (await page.getByTestId('security-pile').boundingBox())!;
    const under = (await page.getByTestId('security-under').boundingBox())!;
    expect(under.y).toBeGreaterThanOrEqual(bottom(pile) - 2);
    // opponent field mirrored vertically only (human 2026-10-25): their trash at the top edge on
    // the left with their security below it, their deck at the top edge on the right with their
    // breeding below it; in the side column their avatar at the top, their egg deck below it
    const oppCell = async (name: string) =>
      (await page.locator(`[data-opp-cell="${name}"]`).boundingBox())!;
    const [oDeck, oTrash, oAvatar, oSec, oBattle, oBreeding, oEgg, oHand] = await Promise.all(
      ['deck', 'trash', 'avatar', 'security', 'battle', 'breeding', 'egg', 'hand'].map(oppCell),
    );
    expect(centre(oTrash).y).toBeLessThan(centre(oSec).y);
    expect(centre(oDeck).y).toBeLessThan(centre(oBreeding).y);
    expect(centre(oTrash).x).toBeLessThan(centre(oBattle).x - oBattle.width / 3);
    expect(centre(oSec).x).toBeLessThan(centre(oBattle).x - oBattle.width / 3);
    expect(centre(oBreeding).x).toBeGreaterThan(centre(oBattle).x + oBattle.width / 3);
    expect(centre(oDeck).x).toBeGreaterThan(centre(oBattle).x + oBattle.width / 3);
    expect(centre(oEgg).x).toBeGreaterThan(right(oDeck) - 6);
    expect(centre(oAvatar).y).toBeLessThan(centre(oEgg).y);
    const oppL = (name: string) => layout(page.locator(`[data-opp-cell="${name}"]`));
    const [oLSec, oLBreed, oLTrash, oLDeck, oLEgg, oLAvatar] = await Promise.all(
      ['security', 'breeding', 'trash', 'deck', 'egg', 'avatar'].map(oppL),
    );
    // mirrored through the middle line: the same sizes, the tops measured from the far edge
    expect(Math.abs(oLBreed.top - oLSec.top)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(oLBreed.height - oLSec.height)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(oLDeck.top - oLTrash.top)).toBeLessThanOrEqual(0.5);
    for (const [a, b] of [
      [oLEgg, lEgg],
      [oLAvatar, lAvatar],
      [oLDeck, lDeck],
    ] as const) {
      expect(Math.abs(a.left - b.left)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(0.5);
    }
    // their trash and deck up to the board's top edge, their avatar too
    for (const b of [oTrash, oDeck, oAvatar]) {
      expect(b.y).toBeLessThan(oppBox.y - 10);
      expect(b.y).toBeGreaterThanOrEqual(0);
    }
    expect(oAvatar.x).toBeGreaterThanOrEqual(right(oHand) - 1);
    // the hands stay flat; the own one a straight row peeking out of its strip (human 2026-12-25;
    // `compact-hand.spec.ts`)
    await expect(page.locator('[data-cell="hand"]')).toHaveCSS('transform', 'none');
    await expect(page.locator('[data-opp-cell="hand"]')).toHaveCSS('transform', 'none');
    const mine = await handRow(page, 'hand');
    expect(mine).toHaveLength(5);
    for (const c of mine) {
      expect(Math.abs(c.y - mine[0]!.y)).toBeLessThanOrEqual(0.5);
      expect(c.y).toBeGreaterThanOrEqual(bottom(battle));
      expect(bottom(c)).toBeGreaterThan(h);
    }
    // the opponent's hand: a tiny straight row in the strip above their field
    const theirs = await handRow(page, 'opp-hand');
    expect(theirs).toHaveLength(5);
    for (const c of theirs) {
      expect(Math.abs(c.y - theirs[0]!.y)).toBeLessThanOrEqual(0.5);
      expect(c.height).toBeLessThanOrEqual(32);
      expect(c.y).toBeGreaterThanOrEqual(0);
    }
    expect(bottom(theirs[0]!)).toBeLessThanOrEqual(oppBox.y + 6);
    // no control row: the flat memory column left of the table (`compact-memory.spec.ts`); the
    // phase button at the table's right edge, lying in the table plane (human 2026-10-25)
    expect(await page.getByTestId('board-controls').boundingBox()).toBeNull();
    const memory = page.getByRole('group', { name: 'Memory' });
    // the side column keeps its 30 px (the pointer overhangs it as an overlay)
    expect(await layoutWidth(memory)).toBe(30);
    await expectPhaseOnPlane(page);
    await expect(memory).toHaveCSS('transform', 'none');
    console.log(
      `[compact ${w}×${h}] tilt ${tilt.toFixed(1)}deg own field ${field.height.toFixed(1)} opponent field ${oppBox.height.toFixed(1)}`,
    );
    await page.screenshot({ path: `${SHOTS}/compact-${w}x${h}.png` });
  });

test.describe('compact landscape 667×375', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await loggedIn(page);
    await startGame(page, 'own');
  });

  test('layout: no scroll, hidden header with handle, the opponent half has no box of its own', async ({
    page,
  }) => {
    await expectNoPageScroll(page);
    expect(
      await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth'),
    ).toBeLessThanOrEqual(0);
    const nav = page.getByRole('navigation', { name: 'Page' });
    const handle = page.getByTestId('page-bar-handle');
    // hidden beyond the right edge; its side tab at the top right (human 2026-10-30)
    expect((await nav.boundingBox())!.x).toBeGreaterThanOrEqual(667);
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    const hb = (await handle.boundingBox())!;
    expect(hb.y).toBeGreaterThanOrEqual(0);
    expect(Math.round(hb.x + hb.width)).toBe(667);
    for (const name of ['deck', 'hand', 'security', 'egg', 'trash', 'avatar', 'breeding', 'battle'])
      await expect(page.locator(`[data-opp-cell="${name}"]`)).toBeAttached();
    await expect(page.locator('[data-half="opponent"]')).toHaveCSS('display', 'contents');
    await expect(page.locator('[data-half="player"]')).toHaveCSS('display', 'contents');
    expect((await page.locator('[data-cell="battle"]').boundingBox())!.height).toBeGreaterThan(80);
    await page.screenshot({ path: `${SHOTS}/compact-667x375-collapsed.png` });
  });

  test('the deck menu has the three deck tool actions', async ({ page }) => {
    const d = (await page.getByTestId('deck').boundingBox())!;
    await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Deck' });
    await expect(menu).toBeVisible();
    for (const name of [
      'Reveal Top Deck Card',
      'Top Card to Trash',
      'Top Card to Security (face down)',
    ])
      await expect(menu.getByRole('menuitem', { name, exact: true })).toBeEnabled();
  });

  test('header: tap and swipe left reveal it, a tap elsewhere and a swipe right hide it', async ({
    page,
  }) => {
    const nav = page.getByRole('navigation', { name: 'Page' });
    const handle = page.getByTestId('page-bar-handle');
    await handle.click();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => Math.round((await nav.boundingBox())!.x)).toBe(28);
    await expect(page.getByRole('button', { name: 'Restart' })).toBeInViewport();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/compact-667x375-header.png` });
    const battle = (await page.locator('[data-cell="battle"]').boundingBox())!;
    await page.mouse.click(battle.x + battle.width / 2, battle.y + 20);
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    const hb = (await handle.boundingBox())!;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x - 40, hb.y + hb.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await page.mouse.move(300, 30);
    await page.mouse.down();
    await page.mouse.move(340, 30, { steps: 4 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
  });

  test('hand cards keep hover details, tap details and the hand menu', async ({ page }) => {
    await extendHand(page);
    const card = handCards(page).nth(2);
    const b = (await card.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + 20, { button: 'right' });
    await expect(page.getByRole('menu', { name: 'Hand card' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.mouse.click(b.x + b.width / 2, b.y + 20);
    const box = page.getByTestId('dialog-details-box');
    await expect(box).toBeVisible();
    // a phone held sideways (human 2026-12-25, #151): image left, details right, no toggle
    await expect(box).toHaveAttribute('data-layout', 'side');
    const overlay = page.getByTestId('board-dialog-backdrop');
    await expect(overlay.getByRole('switch')).toHaveCount(0);
    const [i, t, o] = [
      (await box.locator('> img').boundingBox())!,
      (await box.locator('> div').boundingBox())!,
      (await overlay.boundingBox())!,
    ];
    expect(i.width / i.height).toBeCloseTo(0.7, 2);
    expect(t.x).toBeGreaterThanOrEqual(i.x + i.width + 8);
    expect(t.width).toBeGreaterThan(i.width);
    expect(i.y).toBeGreaterThanOrEqual(o.y);
    expect(i.y + i.height).toBeLessThanOrEqual(o.y + o.height);
    expect(t.x + t.width).toBeLessThanOrEqual(o.x + o.width);
    await page.screenshot({ path: `${SHOTS}/compact-667x375-details-side.png` });
  });

  test('UNSUSPEND ALL: vertical, right of the phase button on the table plane, which does not move', async ({
    page,
  }) => {
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: (await dev(page)).hand[0]!.uid,
      to: { kind: 'newStack' },
    });
    await expect(stacks(page)).toHaveCount(1);
    await send(page, {
      type: 'toggleSuspend',
      seat: 0,
      stackId: (await dev(page)).battleArea[0]!.id,
    });
    const phase = page.getByTestId('phase');
    const unsuspend = page.getByRole('button', { name: 'UNSUSPEND ALL' });
    for (let i = 0; i < 8 && !(await phase.textContent())!.includes('MAIN'); i++) {
      await phase.click();
      await page.waitForTimeout(150);
    }
    await expect(phase).toContainText('MAIN');
    await send(page, { type: 'setMemory', seat: 0, value: -2 });
    const before = (await phase.boundingBox())!;
    await phase.click();
    await expect(phase).toContainText('UNSUSPEND', { timeout: 5000 });
    await expect(unsuspend).toBeVisible();
    const p = (await phase.boundingBox())!;
    const u = (await unsuspend.boundingBox())!;
    expect(Math.abs(p.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(p.y + p.height / 2 - (before.y + before.height / 2))).toBeLessThanOrEqual(1);
    expect(u.height).toBeGreaterThan(u.width * 2);
    // right of it in the table plane (human 2026-11-15, #136; before: above it), both lying on
    // the plane and tappable
    expect(u.y).toBeGreaterThanOrEqual(0);
    await expectBesidePhase(page, unsuspend);
    await expectPhaseOnPlane(page);
    await page.screenshot({ path: `${SHOTS}/compact-667x375-unsuspend.png` });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    await expectBesidePhase(page, unsuspend);
    await expectPhaseOnPlane(page);
    await page.screenshot({ path: `${SHOTS}/compact-844x390-unsuspend.png` });
    await page.setViewportSize({ width: 667, height: 375 });
    await page.waitForTimeout(300);
    await unsuspend.click();
    await expect(stacks(page).first()).toHaveAttribute('data-suspended', 'false');
    await expect(unsuspend).toHaveCount(0);
  });

  test('PASS TURN (#126): a small round "PASS" button on the table plane, right of the phase button\'s lower half; passes', async ({
    page,
  }) => {
    const phase = page.getByTestId('phase');
    const pass = page.getByTestId('pass-turn');
    await expect(phase).toContainText('BREEDING');
    await expect(pass).toBeVisible();
    await expect(pass).toHaveAccessibleName('Pass turn');
    const before = (await phase.boundingBox())!;
    const layout = (l: Locator) =>
      l.evaluate((el) => {
        const r = el as unknown as {
          offsetParent: { offsetWidth: number };
          offsetLeft: number;
          offsetTop: number;
          offsetWidth: number;
          offsetHeight: number;
        };
        return {
          x: r.offsetLeft,
          y: r.offsetTop,
          width: r.offsetWidth,
          height: r.offsetHeight,
          parentW: r.offsetParent.offsetWidth,
        };
      });
    const expectRound = async () => {
      // layout boxes (the plane's own coordinates; on screen the tilt skews them): a 32 px
      // circle, 2 px right of the phase button, centred in its lower half (its top offset is its
      // centre: offsets ignore `-translate-y-1/2`)
      const [pl, bl] = [await layout(phase), await layout(pass)];
      expect(bl.width).toBe(32);
      expect(bl.height).toBe(32);
      expect(bl.x - (pl.x + pl.width)).toBe(2);
      expect(Math.abs(bl.y - (pl.y + pl.height * 0.75))).toBeLessThanOrEqual(1);
      expect(bl.y + bl.height / 2).toBeLessThanOrEqual(pl.y + pl.height);
      // on screen: right of the phase button, towards the player (below the middle line between
      // the two fields), inside the viewport, clear of the own breeding column below
      const [p, u] = [(await phase.boundingBox())!, (await pass.boundingBox())!];
      const ownTop = (await page.getByTestId('own-field').boundingBox())!.y;
      expect(centre(u).x - centre(p).x).toBeGreaterThan(24);
      expect(u.y).toBeGreaterThan(ownTop);
      expect(bottom(u)).toBeLessThanOrEqual(bottom(p) + 1);
      expect(right(u)).toBeLessThanOrEqual(page.viewportSize()!.width);
      // nothing covers it (log / chat tabs, avatars, piles): centre and four points near the rim
      for (const [fx, fy] of [
        [0.5, 0.5],
        [0.5, 0.2],
        [0.5, 0.8],
        [0.2, 0.5],
        [0.8, 0.5],
      ] as const) {
        expect(
          await page.evaluate<boolean>(
            `!!document.elementFromPoint(${u.x + u.width * fx}, ${u.y + u.height * fy})?.closest('[data-testid="pass-turn"]')`,
          ),
          `pass-turn hit at ${fx} / ${fy}`,
        ).toBe(true);
      }
    };
    await expectRound();
    // round; a white label, the edge and glow a dim grey-blue, nothing goldenrod
    expect(
      parseFloat(
        await page.evaluate<string>(
          `getComputedStyle(document.querySelector('[data-testid="pass-turn"]')).borderTopLeftRadius`,
        ),
      ),
    ).toBeGreaterThanOrEqual(16);
    await expect(pass).toHaveCSS('color', 'rgb(248, 248, 255)');
    await expect(pass).toHaveCSS('border-top-color', 'rgba(170, 190, 215, 0.55)');
    await expect(pass).toHaveCSS('box-shadow', /140, 170, 210/);
    await expect(pass).not.toHaveCSS('box-shadow', /218, 165, 32/);
    await expect(pass).toHaveCSS('background-image', 'none');
    // just "PASS": one horizontal 8 px line inside the circle
    const label = pass.getByTestId('pass-turn-label');
    await expect(label).toHaveText('PASS');
    await expect(label).toHaveCSS('writing-mode', 'horizontal-tb');
    await expect(label).toHaveCSS('font-size', '8px');
    const ll = await layout(label);
    expect(ll.width).toBeGreaterThan(ll.height);
    expect(ll.x).toBeGreaterThanOrEqual(0);
    expect(ll.x + ll.width).toBeLessThanOrEqual(32);
    await expectPhaseOnPlane(page);
    await page.screenshot({ path: `${SHOTS}/compact-667x375-pass-turn.png` });
    // the same in MAIN (the phase label is longer)
    await phase.click();
    await expect(phase).toContainText('MAIN');
    await expectRound();
    await page.screenshot({ path: `${SHOTS}/compact-667x375-pass-turn-main.png` });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    await expectRound();
    await expectPhaseOnPlane(page);
    await page.screenshot({ path: `${SHOTS}/compact-844x390-pass-turn-main.png` });
    await page.setViewportSize({ width: 667, height: 375 });
    await page.waitForTimeout(300);
    await pass.click();
    // memory 0: the confirmation (a top-layer dialog, also from the tilted plane)
    await expect(page.getByTestId('pass-turn-dialog')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/compact-667x375-pass-turn-confirm.png` });
    await page.getByTestId('pass-turn-confirm').click();
    await expect(phase).toHaveAttribute('data-state', 'theirs');
    await expect(pass).toHaveCount(0);
    const p = (await phase.boundingBox())!;
    expect(Math.abs(p.x - before.x)).toBeLessThanOrEqual(1);
    await expect(phase).toHaveAttribute('data-state', 'mine', { timeout: 5000 });
    await expect(pass).toBeVisible();
  });

  test('drops into every moved zone: battle (also beside the hand cards), stack, breeding, hand, security top / under, deck top / bottom, egg deck, trash; hold pick-up; draw; security reveal', async ({
    page,
  }) => {
    const state = () =>
      dev(page) as unknown as Promise<
        Awaited<ReturnType<typeof dev>> & {
          eggDeck: { uid: string }[];
          breedingArea: { cards: { uid: string }[] } | null;
          trash: { uid: string }[];
        }
      >;
    // (16: the free-space drops below the deck / egg deck take three more cards)
    await fillHand(page, 16);
    const cell = (await page.locator('[data-cell="hand"]').boundingBox())!;
    await extendHand(page);
    const uidOf = (l: Locator) => l.getAttribute('data-uid');
    // hand → battle
    await drag(page, handCards(page).first(), page.getByTestId('battle-area'), { x: 40, y: 30 });
    await expect(stacks(page)).toHaveCount(1);
    // hand → the battle area right above the hand cell, only the strip below the field high, so
    // this is battle area, also under the extended cards
    const field = (await page.getByTestId('own-field').boundingBox())!;
    expect(cell.y).toBeGreaterThanOrEqual(bottom(field) - 6);
    expect(cell.height).toBeLessThan(50);
    const area = (await page.getByTestId('battle-area').boundingBox())!;
    await drag(page, handCards(page).first(), page.getByTestId('battle-area'), {
      x: cell.x + 4 - area.x,
      y: cell.y - 8 - area.y,
    });
    await expect(stacks(page)).toHaveCount(2);
    // onto a stack
    await drag(page, handCards(page).last(), stacks(page).first());
    await expect(stacks(page).first()).toHaveAttribute('data-count', '2');
    // hold pick-up → trash
    await holdDrag(
      page,
      stacks(page).first().locator(':scope > [data-uid]').last(),
      page.getByTestId('trash'),
    );
    await expect(page.getByTestId('trash-count')).toHaveText('2');
    // battle → breeding
    await drag(
      page,
      stacks(page).first().locator('[data-uid]').first(),
      page.getByTestId('breeding-area'),
    );
    await expect.poll(async () => (await state()).breedingArea?.cards.length ?? 0).toBe(1);
    // battle (breeding) → hand: dropped onto the hand's cards (in the strip below the battle area)
    const handBefore = await handCards(page).count();
    await drag(
      page,
      page.getByTestId('breeding-area').locator('[data-uid]').first(),
      handCards(page).nth(4),
    );
    await expect(handCards(page)).toHaveCount(handBefore + 1);
    // hand → security top and under (the drag from the field collapsed the hand)
    await expect(page.getByTestId('hand')).toHaveAttribute('data-extended', 'false');
    await extendHand(page);
    let uid = await uidOf(handCards(page).first());
    await drag(page, handCards(page).first(), page.getByTestId('security-pile'));
    await expect(page.getByTestId('security-count')).toHaveText('6');
    expect((await state()).security[0]!.uid).toBe(uid);
    uid = await uidOf(handCards(page).first());
    await drag(page, handCards(page).first(), page.getByTestId('security-under'));
    await expect(page.getByTestId('security-count')).toHaveText('7');
    expect((await state()).security.at(-1)!.uid).toBe(uid);
    // hand → deck top and bottom
    const deckN = Number(await page.getByTestId('deck-count').textContent());
    uid = await uidOf(handCards(page).first());
    await drag(page, handCards(page).first(), page.getByTestId('deck'), { x: 15, y: 10 });
    await expect(page.getByTestId('deck-count')).toHaveText(String(deckN + 1));
    expect((await state()).deck[0]!.uid).toBe(uid);
    uid = await uidOf(handCards(page).first());
    await drag(page, handCards(page).first(), page.getByTestId('deck-bottom'));
    await expect(page.getByTestId('deck-count')).toHaveText(String(deckN + 2));
    expect((await state()).deck.at(-1)!.uid).toBe(uid);
    // a drop on the full-size pile's lower part goes to the bottom (#139: no free space below
    // the pile any more)
    const deckBox = (await page.getByTestId('deck').boundingBox())!;
    uid = await uidOf(handCards(page).first());
    await drag(page, handCards(page).first(), page.getByTestId('deck'), {
      x: deckBox.width / 2,
      y: deckBox.height - 3,
    });
    await expect(page.getByTestId('deck-count')).toHaveText(String(deckN + 3));
    expect((await state()).deck.at(-1)!.uid).toBe(uid);
    // hand → egg deck top, and onto its lower part: its bottom. Only Digi-Eggs go there
    // (divergence #95): two eggs are taken into the hand first.
    const [egg1, egg2] = (await state()).eggDeck.slice(0, 2).map((c) => c.uid);
    for (const egg of [egg1, egg2])
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: egg,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      });
    const handEgg = (u: string | undefined) =>
      page.locator(`[data-testid="hand"] [data-uid="${u}"]`);
    const eggN = Number(await page.getByTestId('eggDeck-count').textContent());
    await drag(page, handEgg(egg1), page.getByTestId('egg-deck'), { x: 15, y: 10 });
    await expect(page.getByTestId('eggDeck-count')).toHaveText(String(eggN + 1));
    const eggBox = (await page.getByTestId('egg-deck').boundingBox())!;
    uid = egg2!;
    await drag(page, handEgg(egg2), page.getByTestId('egg-deck'), {
      x: eggBox.width / 3,
      y: eggBox.height - 3,
    });
    await expect(page.getByTestId('eggDeck-count')).toHaveText(String(eggN + 2));
    expect((await state()).eggDeck.at(-1)!.uid).toBe(uid);
    // hand → trash
    await drag(page, handCards(page).first(), page.getByTestId('trash'));
    await expect(page.getByTestId('trash-count')).toHaveText('3');
    // a drag in progress over the battle area, screenshot
    const a = (await handCards(page).nth(3).boundingBox())!;
    const bt = (await page.getByTestId('battle-area').boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 10, a.y, { steps: 4 });
    await page.mouse.move(bt.x + bt.width * 0.3, bt.y + bt.height * 0.4, { steps: 10 });
    await page.screenshot({ path: `${SHOTS}/compact-667x375-drag.png` });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.waitForTimeout(100);
    // draw from the deck, reveal the top security card
    const hand = await handCards(page).count();
    await page.getByTestId('deck').click();
    await expect(handCards(page)).toHaveCount(hand + 1);
    await revealSecurityTop(page, { x: 10, y: 8 });
    await expect(page.getByTestId('reveal').locator('[data-uid]')).toHaveCount(1, {
      timeout: 4000,
    });
    await expect(page.getByTestId('security-count')).toHaveText('6');
  });
});

test.describe('page bar stays usable while dialogs are open', () => {
  for (const [w, h] of [
    [667, 375],
    [600, 960],
  ] as const) {
    test(`${w}×${h}: the card-details dialog leaves the header (and its handle) usable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await page.goto('/playground');
      const compact = h < 600;
      const handle = page.getByTestId('page-bar-handle');
      const reveal = async () => {
        if (!compact) return;
        if ((await handle.getAttribute('aria-expanded')) !== 'true') await handle.click();
        await expect(handle).toHaveAttribute('aria-expanded', 'true');
      };
      await expectPlaygroundRunning(page);
      // card-details dialog (tap a hand card): still a usable header
      const card = handCards(page).first();
      const b = (await card.boundingBox())!;
      await page.mouse.click(b.x + b.width / 2, Math.min(b.y + 12, h - 4));
      const details = page.getByTestId('dialog-details-box');
      if (!(await details.isVisible()))
        await page.mouse.click(b.x + b.width / 2, Math.min(b.y + 12, h - 4));
      await expect(details).toBeVisible();
      // it is scoped to the board: the header is not inert
      expect(
        await page.evaluate<boolean>(
          `!!document.querySelector('nav[aria-label="Page"]').closest('[inert]')`,
        ),
      ).toBe(false);
      await reveal();
      const before = (await dev(page)).hand[0]!.uid;
      await page.getByRole('button', { name: 'Restart' }).click();
      await expect.poll(async () => (await dev(page)).hand[0]?.uid).not.toBe(before);
      await expectPlaygroundRunning(page);
    });
  }
});

/** Real touch swipe (CDP touch events): from (x, y) by `dy` px in 12 steps, then a short settle. */
async function swipe(page: Page, x: number, y: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ty: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: ty }],
    });
  await touch('touchStart', y);
  for (let i = 1; i <= 12; i++) await touch('touchMove', y + (dy * i) / 12);
  await touch('touchEnd', y + dy);
  await page.waitForTimeout(300);
  await cdp.detach();
}

/** scrollTop of the element matching `selector` (string evaluate: the e2e project has no DOM lib). */
const scrollTopOf = (page: Page, selector: string) =>
  page.evaluate<number>(`document.querySelector(${JSON.stringify(selector)}).scrollTop`);

/** The scrolling content box of the open board dialog (GlassDialog's content wrapper). */
const DIALOG_SCROLLER = '[data-dialog-overlay] .overflow-y-auto';

async function fillTrash(page: Page, n: number) {
  for (let i = 0; i < n; i++) await send(page, { type: 'deckTopToTrash', seat: 0 });
  await expect(page.getByTestId('trash-count')).toHaveText(String(n));
}

/*
 * The game page's document lock (ADR-042) covers the page and the board only: dialogs, context
 * menus and dropdown lists scroll by touch, wheel and keyboard (human 2026-10-25).
 */
test.describe('scroll lock scope: dialogs, menus and dropdowns scroll', () => {
  for (const [w, h] of [
    [667, 375],
    [600, 960],
  ] as const)
    test.describe(`${w}×${h} touch`, () => {
      test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
      test.beforeEach(async ({ page }) => {
        await loggedIn(page);
        await startGame(page, 'own');
      });

      test('a long trash dialog scrolls by a swipe that starts on a card; the page stays put', async ({
        page,
      }) => {
        // 38: enough rows to overflow the dialog on the tall 600×960 screen too
        await fillTrash(page, 38);
        await page.getByTestId('trash').tap();
        const dialog = page.getByRole('dialog', { name: /Trash/ });
        await expect(dialog).toBeVisible();
        // the content is capped to the dialog box (it scrolls instead of being clipped)
        const box = (await page.getByTestId('board-dialog-backdrop').boundingBox())!;
        const sizes = await page.evaluate<number[]>(
          `(() => { const e = document.querySelector('${DIALOG_SCROLLER}'); return [e.scrollHeight, e.clientHeight]; })()`,
        );
        expect(sizes[0]).toBeGreaterThan(sizes[1]! + 50);
        // start on a card (the second row's first card, visible), swipe up
        const start = (await dialog.locator('li').nth(4).boundingBox())!;
        const x = start.x + start.width / 2;
        const y = Math.min(start.y + start.height / 2, bottom(box) - 20);
        expect(
          await page.evaluate<boolean>(
            `!!document.elementFromPoint(${x}, ${y})?.closest('[data-dialog-overlay] li')`,
          ),
        ).toBe(true);
        await swipe(page, x, y, -150);
        expect(await scrollTopOf(page, DIALOG_SCROLLER)).toBeGreaterThan(50);
        expect(await page.evaluate<number>('document.scrollingElement.scrollTop')).toBe(0);
        await page.screenshot({ path: `${SHOTS}/scroll-dialog-${w}x${h}.png` });
      });

      test('the deck dialog scrolls by a swipe; the page bar stays open', async ({ page }) => {
        const handle = page.getByTestId('page-bar-handle');
        if (w > h) {
          await handle.tap();
          await expect(handle).toHaveAttribute('aria-expanded', 'true');
        }
        await deckButton(page).tap();
        const list = deckDialog(page);
        await expect(list).toBeVisible();
        const b = (await list.boundingBox())!;
        await swipe(page, b.x + b.width / 2, b.y + b.height - 30, -150);
        expect(await scrollTopOf(page, DECK_SCROLLER)).toBeGreaterThan(50);
        await expect(list).toBeVisible();
        if (w > h) await expect(handle).toHaveAttribute('aria-expanded', 'true');
      });

      test('a context menu taller than the screen scrolls inside itself', async ({ page }) => {
        const s = await dev(page);
        await send(page, {
          type: 'moveCard',
          seat: 0,
          uid: s.hand[0]!.uid,
          to: { kind: 'newStack' },
        });
        const card = stacks(page).first().locator('[data-uid]').first();
        const b = (await card.boundingBox())!;
        const cdp = await page.context().newCDPSession(page);
        const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        await page.waitForTimeout(700);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        const menu = page.getByRole('menu', { name: 'Field card' });
        await expect(menu).toBeVisible();
        const m = (await menu.boundingBox())!;
        // never beyond the viewport
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(bottom(m)).toBeLessThanOrEqual(h);
        const scroller = '[role="menu"] .overflow-y-auto';
        const [sh, ch] = await page.evaluate<number[]>(
          `(() => { const e = document.querySelector('${scroller}'); return [e.scrollHeight, e.clientHeight]; })()`,
        );
        if (sh > ch + 1) {
          await swipe(page, m.x + m.width / 2, bottom(m) - 30, -120);
          expect(await scrollTopOf(page, scroller)).toBeGreaterThan(20);
          await expect(menu).toBeVisible();
          // the last entry is reachable
          await expect(menu.getByRole('menuitem').last()).toBeInViewport();
        } else expect(h).toBeGreaterThan(600);
      });
    });

  test('desktop: wheel scrolls a long board dialog, the dropdown list and keyboard scrolls the dialog', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 650 });
    await loggedIn(page);
    await startGame(page, 'own');
    await fillTrash(page, 40);
    await page.getByTestId('trash').click();
    const dialog = page.getByRole('dialog', { name: /Trash/ });
    await expect(dialog).toBeVisible();
    const b = (await dialog.locator('ul').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + 80);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => scrollTopOf(page, DIALOG_SCROLLER)).toBeGreaterThan(100);
    // keyboard: End on the focused scroll box reaches the bottom
    await page.evaluate(`document.querySelector('${DIALOG_SCROLLER}').scrollTop = 0`);
    await page.evaluate(
      `document.querySelector('${DIALOG_SCROLLER}').setAttribute('tabindex', '-1')`,
    );
    await page.evaluate(`document.querySelector('${DIALOG_SCROLLER}').focus()`);
    await page.keyboard.press('End');
    await expect.poll(() => scrollTopOf(page, DIALOG_SCROLLER)).toBeGreaterThan(100);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await deckButton(page).click();
    const list = deckDialog(page);
    await expect(list).toBeVisible();
    const l = (await list.boundingBox())!;
    await page.mouse.move(l.x + l.width / 2, l.y + l.height / 2);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => scrollTopOf(page, DECK_SCROLLER)).toBeGreaterThan(50);
  });
});

/*
 * Touch drags need 12 px of travel (no hold delay); a still finger is a long press for the menu,
 * and no menu opens while a drag runs (human 2026-10-25). Mouse keeps its 6 px.
 */
test.describe('touch drag threshold vs long press', () => {
  for (const [w, h] of [
    [600, 960],
    [667, 375],
  ] as const)
    test.describe(`${w}×${h}`, () => {
      test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
      test.beforeEach(async ({ page }) => {
        await loggedIn(page);
        await startGame(page, 'own');
      });

      const start = async (page: Page) => {
        // the centre hand card, a point inside its visible part (compact: extended first)
        if (h < 600) await extendHand(page);
        const card = handCards(page).nth(2);
        const b = (await card.boundingBox())!;
        const cdp = await page.context().newCDPSession(page);
        const x = b.x + b.width / 2;
        const y = Math.min(b.y + 14, h - 4);
        const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dx = 0, dy = 0) =>
          cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y: y + dy }],
          });
        return { touch, x, y };
      };
      const dragging = (page: Page) =>
        page.evaluate<boolean>(`document.documentElement.dataset.dragging === 'true'`);

      test('a small move (under 12 px) does not drag; held still it opens the hand menu', async ({
        page,
      }) => {
        const { touch } = await start(page);
        await touch('touchStart');
        await page.waitForTimeout(200);
        // after the old 150 ms hold this was already a drag
        expect(await dragging(page)).toBe(false);
        await touch('touchMove', 3, -3);
        await touch('touchMove', 5, -4);
        await page.waitForTimeout(600);
        expect(await dragging(page)).toBe(false);
        await touch('touchEnd');
        await expect(page.getByRole('menu', { name: 'Hand card' })).toBeVisible();
        await expect(handCards(page)).toHaveCount(5);
      });

      test('a move over 12 px drags; holding mid-drag opens no menu; the drop lands', async ({
        page,
      }) => {
        const { touch, y } = await start(page);
        const battle = (await page.getByTestId('battle-area').boundingBox())!;
        await touch('touchStart');
        await touch('touchMove', 0, -5);
        await touch('touchMove', 0, -9);
        expect(await dragging(page)).toBe(false);
        await touch('touchMove', 0, -16);
        await expect.poll(() => dragging(page)).toBe(true);
        // hold still well past the long-press time while dragging
        await page.waitForTimeout(900);
        await expect(page.getByRole('menu')).toHaveCount(0);
        expect(await dragging(page)).toBe(true);
        const ty = battle.y + battle.height / 2 - y;
        for (let i = 1; i <= 8; i++) await touch('touchMove', 0, -16 + ((ty + 16) * i) / 8);
        await touch('touchEnd');
        await expect(stacks(page)).toHaveCount(1);
        await expect(page.getByRole('menu')).toHaveCount(0);
      });
    });

  test('mouse drag unchanged: 7 px of movement starts it, no hold needed', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await loggedIn(page);
    await startGame(page, 'own');
    const b = (await handCards(page).first().boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 7, b.y + b.height / 2, { steps: 3 });
    await expect
      .poll(() => page.evaluate<boolean>(`document.documentElement.dataset.dragging === 'true'`))
      .toBe(true);
    await page.mouse.up();
  });
});

/**
 * Both sides' stacks start at the middle of the play field (human 2026-10-25): own stacks stand
 * on the bottom edge of the own areas, the opponent's on the bottom (centre-facing) edge of
 * theirs; in both the top card is uppermost and the cards under it peek out below it.
 */
test.describe('stack alignment on both sides', () => {
  for (const [w, h] of [
    [1366, 768],
    [600, 960],
    [667, 375],
  ] as const)
    test(`${w}×${h}: both sides' stacks on the centre-facing edge, same fan`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      // an own 3-card stack + breeding 2; the opponent gets a 4-card stack and breeding 3
      const s = await dev(page);
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: s.hand[0]!.uid,
        to: { kind: 'newStack' },
      });
      const id = (await dev(page)).battleArea[0]!.id;
      for (const c of s.hand.slice(1, 3))
        await send(page, {
          type: 'moveCard',
          seat: 0,
          uid: c.uid,
          to: { kind: 'stack', stackId: id, position: 'top' },
        });
      for (const c of s.deck.slice(0, 2))
        await send(page, {
          type: 'moveCard',
          seat: 0,
          uid: c.uid,
          to: { kind: 'breeding' },
          faceUp: true,
        });
      await page.evaluate(async () => {
        const { useGameStore } = await import('/src/state/gameStore.ts' as string);
        const st = useGameStore.getState();
        const c = (i: number) => ({ ...st.deck[0], uid: `x${i}`, faceUp: true });
        const players = [...st.game.players];
        players[1] = {
          ...players[1],
          battleArea: [
            { id: 'os9', cards: [c(1), c(2), c(3), c(4)], linked: [], suspended: false },
          ],
          breedingArea: { id: 'ob', cards: [c(5), c(6), c(7)], linked: [], suspended: false },
        };
        useGameStore.setState({ game: { ...st.game, players } });
      });
      const stackBox = async (stack: Locator) => {
        const imgs = await stack.locator(':scope > * img').evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom };
          }),
        );
        return {
          // DOM order bottom card → top card
          tops: imgs.map((r) => r.top),
          top: Math.min(...imgs.map((r) => r.top)),
          bottom: Math.max(...imgs.map((r) => r.bottom)),
        };
      };
      const check = async (stack: Locator, area: Locator, anchor: 'top' | 'bottom') => {
        await expect(stack.locator(':scope > * img').first()).toBeVisible();
        const b = await stackBox(stack);
        const a = (await area.boundingBox())!;
        // the top card (last) is the uppermost, every card under it lies lower
        for (let i = 1; i < b.tops.length; i++) expect(b.tops[i]!).toBeLessThan(b.tops[i - 1]!);
        const toTop = b.top - a.y;
        const toBottom = a.y + a.height - b.bottom;
        // anchored: nearer that edge (the low compact cells may be nearly filled by the fan;
        // then the anchor edge is within its padding)
        const [near, far] = anchor === 'top' ? [toTop, toBottom] : [toBottom, toTop];
        expect(near < far || near <= 40).toBe(true);
        expect(near).toBeLessThanOrEqual(48);
      };
      await check(stacks(page).first(), page.getByTestId('battle-area'), 'bottom');
      await check(
        page.getByTestId('breeding-area').getByTestId('board-stack'),
        page.getByTestId('breeding-area'),
        'bottom',
      );
      await check(
        page.getByTestId('opp-battle-row').getByTestId('opp-stack'),
        page.getByTestId('opp-battle'),
        'bottom',
      );
      await check(
        page.getByTestId('opp-breeding').getByTestId('opp-stack'),
        page.getByTestId('opp-breeding'),
        'bottom',
      );
    });
});

test.describe('board text selection', () => {
  test('nothing on the board selects; dialog text does', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await loggedIn(page);
    await startGame(page, 'own');
    const userSelect = (selector: string) =>
      page.evaluate<string>(
        `(() => { const s = getComputedStyle(document.querySelector(${JSON.stringify(selector)})); return s.userSelect || s.webkitUserSelect; })()`,
      );
    expect(await userSelect('.game-board')).toBe('none');
    // a double click on the board's text selects nothing (the empty battle area's label)
    const label = page.getByText('Battle Area').first();
    await label.dblclick({ force: true });
    expect(await page.evaluate<string>('getSelection().toString()')).toBe('');
    await page
      .getByTestId('memory-bar')
      .or(page.getByRole('group', { name: 'Memory' }))
      .first()
      .dblclick();
    expect(await page.evaluate<string>('getSelection().toString()')).toBe('');
    // inside a board dialog text stays selectable
    await send(page, { type: 'deckTopToTrash', seat: 0 });
    await page.getByTestId('trash').click();
    const dialog = page.getByRole('dialog', { name: /Trash/ });
    await expect(dialog).toBeVisible();
    expect(await userSelect('[data-dialog-overlay]')).toBe('text');
    await dialog.getByRole('heading').dblclick();
    expect(await page.evaluate<string>('getSelection().toString().trim()')).not.toBe('');
  });
});

test('insecure context (no crypto.randomUUID, as on http://<LAN-IP>): /playground still starts', async ({
  page,
}) => {
  await page.addInitScript(
    'delete Crypto.prototype.randomUUID; delete globalThis.crypto.randomUUID;',
  );
  await loggedIn(page);
  await page.goto('/playground');
  expect(await page.evaluate<string>('typeof crypto.randomUUID')).toBe('undefined');
  await expectPlaygroundRunning(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** Boxes of the phase button and the breeding / battle / control-row neighbours. */
async function layoutBoxes(page: Page) {
  const out: Record<string, Box | null> = {};
  for (const sel of [
    '[data-testid="phase"]',
    '[data-cell="breeding"]',
    '[data-testid="breeding-area"]',
    '[data-cell="battle"]',
    '[data-cell="security"]',
    '[data-opp-cell="breeding"]',
    '[data-testid="opp-breeding"]',
    '[data-testid="board-controls"]',
    '[role="group"][aria-label="Memory"]',
  ])
    out[sel] = await page.locator(sel).boundingBox();
  return out;
}

test.describe('phase button below the opponent breeding column, UNSUSPEND ALL on top of the own (human 2026-11-06)', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1600, 900],
    [1440, 900],
    [1366, 768],
  ] as const)
    test(`${w}×${h}: phase at the middle line in the opponent breeding column, works; mint UNSUSPEND ALL in its own slot`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      await expectPhaseInBreedingColumn(page);
      // the empty own battle area is labelled (human 2026-10-26)
      await expect(page.getByTestId('battle-area')).toHaveText('Battle Area');
      await page.screenshot({ path: `${SHOTS}/z-board-${w}x${h}.png` });
      // same behaviour: a stack to suspend, through the phases to MAIN, pass, back to UNSUSPEND
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: (await dev(page)).hand[0]!.uid,
        to: { kind: 'newStack' },
      });
      await expect(stacks(page)).toHaveCount(1);
      await send(page, {
        type: 'toggleSuspend',
        seat: 0,
        stackId: (await dev(page)).battleArea[0]!.id,
      });
      const phase = page.getByTestId('phase');
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/v-phase-${w}x${h}.png` });
      await page.screenshot({ path: `${SHOTS}/phase-${w}x${h}.png` });
      // a suspended stack, but not my UNSUSPEND: no UNSUSPEND ALL; my BREEDING shows PASS TURN
      // in the slot (#126; the placeholder's box: online-game.spec.ts)
      await expect(page.getByTestId('unsuspend-all')).toHaveCount(0);
      await expect(page.getByTestId('unsuspend-all-slot')).toHaveCount(0);
      await expect(
        page.locator('[data-cell="breeding"]').getByRole('button', { name: 'Pass turn' }),
      ).toBeVisible();
      const hidden = await layoutBoxes(page);
      for (let i = 0; i < 8 && !(await phase.textContent())!.includes('MAIN'); i++) {
        await phase.click();
        await page.waitForTimeout(150);
      }
      await expect(phase).toContainText('MAIN');
      await expect(phase).toHaveAttribute('data-blocked', 'true');
      await send(page, { type: 'setMemory', seat: 0, value: -2 });
      await phase.click();
      await expect(phase).toContainText('UNSUSPEND', { timeout: 5000 });
      await expect(page.getByTestId('pass-turn')).toHaveCount(0);
      await expectPhaseInBreedingColumn(page);
      // UNSUSPEND ALL in the own breeding column's slot (not the control row), mint, same box
      const unsuspend = page.getByRole('button', { name: 'UNSUSPEND ALL' });
      await expect(
        page.locator('[data-cell="breeding"]').getByRole('button', { name: 'UNSUSPEND ALL' }),
      ).toBeVisible();
      await expect(page.getByTestId('board-controls').getByTestId('unsuspend-all')).toHaveCount(0);
      await expect(page.getByTestId('unsuspend-all-slot')).toHaveCount(0);
      await expect(unsuspend).toHaveCSS('border-top-color', 'rgba(110, 240, 190, 0.6)');
      const [bgImage, glow] = await page.evaluate<string[]>(
        `(() => { const c = getComputedStyle(document.querySelector('[data-testid="unsuspend-all"]')); return [c.backgroundImage, c.boxShadow]; })()`,
      );
      expect(bgImage).toContain('rgba(110, 240, 190, 0.16)');
      expect(glow).toContain('rgba(80, 225, 170, 0.9)');
      // the label fits the column
      const label = await unsuspend
        .locator('span')
        .evaluate((e) => [e.scrollWidth, e.clientWidth, e.getBoundingClientRect().right]);
      expect(label[0]).toBeLessThanOrEqual(label[1]! + 1);
      const u = (await unsuspend.boundingBox())!;
      expect(label[2]).toBeLessThanOrEqual(right(u));
      expect(Math.abs(u.height - (await phase.boundingBox())!.height)).toBeLessThanOrEqual(0.5);
      // the visible button and the placeholder take the same box: nothing else moved
      const shown = await layoutBoxes(page);
      expect(shown).toEqual(hidden);
      // The memory bar's left padding (human 2027-01-01; before: card height − card width from
      // 1600 px wide): up to the width the security column has more than the breeding column, but
      // only from room the 21 hexagons do not need at full size — clamp(0, row − full bar, max).
      const axis = await page.evaluate<{
        pad: number;
        row: number;
        max: number;
        bar: number;
        battle: number;
        hex: number;
      }>(`(() => {
        const group = document.querySelector('[role="group"][aria-label="Memory"]');
        const box = group.parentElement;
        const rowCs = getComputedStyle(box.parentElement);
        const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
        const [sec, breed, battle, g] = [rect('[data-cell="security"]'), rect('[data-cell="breeding"]'), rect('[data-testid="battle-area"]'), group.getBoundingClientRect()];
        return {
          pad: parseFloat(getComputedStyle(box).paddingLeft),
          row: box.parentElement.clientWidth - parseFloat(rowCs.paddingLeft) - parseFloat(rowCs.paddingRight),
          max: sec.width - breed.width,
          bar: g.left + g.width / 2,
          battle: battle.left + battle.width / 2,
          hex: group.querySelector('button').getBoundingClientRect().width,
        };
      })()`);
      const full = 38 * 1.155 * 21 + 20;
      console.log(`[memory axis ${w}×${h}]`, JSON.stringify(axis));
      expect(axis.max).toBeGreaterThan(20);
      expect(
        Math.abs(axis.pad - Math.min(axis.max, Math.max(0, axis.row - full))),
      ).toBeLessThanOrEqual(0.6);
      // the padding never costs the hexagons their size
      if (axis.row >= full) expect(Math.abs(axis.hex - 38 * 1.155)).toBeLessThanOrEqual(0.6);
      // with the whole difference the bar is centred on the battle area
      if (axis.row - full >= axis.max)
        expect(Math.abs(axis.bar - axis.battle)).toBeLessThanOrEqual(1);
      else expect(axis.bar).toBeLessThanOrEqual(axis.battle + 1);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/v-phase-${w}x${h}-unsuspend.png` });
      await page.screenshot({ path: `${SHOTS}/phase-${w}x${h}-unsuspend.png` });
      await unsuspend.click();
      await expect(stacks(page).first()).toHaveAttribute('data-suspended', 'false');
      await expect(page.getByTestId('unsuspend-all')).toHaveCount(0);
      // on to DRAW: PASS TURN again in the same box
      await expect(page.getByTestId('pass-turn')).toBeVisible();
      expect(await layoutBoxes(page)).toEqual(hidden);
    });
});

test.describe('compact: phase button on the table plane (human 2026-10-25)', () => {
  for (const [w, h] of [
    [667, 375],
    [844, 390],
    [1024, 590],
  ] as const)
    test(`${w}×${h}: along the plane's right edge, phase name only, turn colour, tappable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      const phase = page.getByTestId('phase');
      await expect(phase).toHaveAttribute('data-state', 'mine');
      await expect(phase.locator('span')).toHaveCount(1);
      await expect(phase).not.toContainText('YOUR TURN');
      // whose turn: the border colour (own blue; the opponent's is pink, booting yellow)
      await expect(phase).toHaveCSS('border-top-color', 'rgba(29, 159, 221, 0.4)');
      await expect(phase.locator('span')).toHaveCSS('font-size', '14px');
      await expectPhaseOnPlane(page);
      // a tap on the drawn button advances the phase
      const before = await phase.textContent();
      const b = (await phase.boundingBox())!;
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await expect(phase).not.toHaveText(before!);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/v-phase-${w}x${h}.png` });
    });
});

test.describe('rotate screen on portrait phones (human 2026-10-25)', () => {
  const rotate = (page: Page) => page.getByTestId('rotate-screen');
  const board = (page: Page) => page.getByTestId('game-board');

  for (const [w, h] of [
    [390, 844],
    [430, 932],
  ] as const)
    test(`${w}×${h}: the rotate screen instead of the board, the page bar stays usable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await page.goto('/playground');
      // the game still starts underneath (deck select), only the board view is missing
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getSession().status,
          ),
        )
        .toBe('playing');
      await expect(rotate(page)).toBeVisible();
      await expect(rotate(page)).toContainText('Rotate your device');
      await expect(board(page)).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: 'Keep this hand?' })).toHaveCount(0);
      // the APNG asset: loaded, 2× its 160 px display size, centred in the viewport
      const img = rotate(page).locator('img');
      await expect
        .poll(() => img.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
        .toBe(320);
      const r = (await img.boundingBox())!;
      expect(r.width).toBe(160);
      expect(Math.abs(r.x + r.width / 2 - w / 2)).toBeLessThanOrEqual(1);
      expect(r.y).toBeGreaterThan(h * 0.2);
      expect(bottom(r)).toBeLessThan(h * 0.8);
      await expectNoPageScroll(page);
      // page bar: deck button and back work
      await expect(deckButton(page)).toBeEnabled();
      await deckButton(page).click();
      await expect(deckDialog(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/u-rotate-${w}x${h}.png` });
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).not.toHaveURL(/\/playground/);
    });

  test('the cut is at 600 px width from 600 px height (human 2026-11-05)', async ({ page }) => {
    await page.setViewportSize({ width: 599, height: 844 });
    await loggedIn(page);
    await page.goto('/playground');
    await expect(rotate(page)).toBeVisible();
    await page.setViewportSize({ width: 600, height: 844 });
    await expect(board(page)).toBeVisible();
    await expect(rotate(page)).toHaveCount(0);
    // below 600 px height the compact board stays, whatever the width
    await page.setViewportSize({ width: 599, height: 599 });
    await expect(board(page)).toBeVisible();
    await expect(rotate(page)).toHaveCount(0);
    await page.setViewportSize({ width: 599, height: 600 });
    await expect(rotate(page)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(rotate(page)).toBeVisible();
    // landscape phone: the board
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(board(page)).toBeVisible();
    await expect(rotate(page)).toHaveCount(0);
  });

  test('rotating keeps the game: portrait shows the rotate screen, landscape the same board again', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await loggedIn(page);
    await startGame(page, 'own');
    await expect(handCards(page)).toHaveCount(5);
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: (await dev(page)).hand[0]!.uid,
      to: { kind: 'newStack' },
    });
    await expect(stacks(page)).toHaveCount(1);
    const before = await dev(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(rotate(page)).toBeVisible();
    await expect(board(page)).toHaveCount(0);
    // the session keeps relaying while the board is away
    await send(page, { type: 'setMemory', seat: 0, value: 3 });
    expect((await dev(page)).hand.map((c) => c.uid)).toEqual(before.hand.map((c) => c.uid));
    // nothing stays dragging (the background wave would stay paused)
    await expect(page.locator('html')).not.toHaveAttribute('data-dragging', 'true');

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(board(page)).toBeVisible();
    await expect(rotate(page)).toHaveCount(0);
    await expect(handCards(page)).toHaveCount(4);
    await expect(stacks(page)).toHaveCount(1);
    expect(
      await handCards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-uid'))),
    ).toEqual(before.hand.map((c) => c.uid));
    await expect(page.getByRole('slider', { name: 'Memory' })).toHaveAttribute(
      'aria-valuenow',
      '3',
    );
    await expect(page.locator('html')).toHaveAttribute('data-game-lock', 'true');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/u-board-844x390.png` });
  });
});

test.describe('compact: the opponent avatar fits its small cell (human 2026-10-25)', () => {
  for (const [w, h] of [
    [667, 375],
    [844, 390],
  ] as const)
    test(`${w}×${h}: the sprite stays inside its cell above their egg deck`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      const cell = (await page.locator('[data-opp-cell="avatar"]').boundingBox())!;
      const sprite = page.getByTestId('opp-badge').locator('img');
      await expect(sprite).toHaveAttribute('src', /elizamon/);
      await expect
        .poll(() =>
          sprite.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
        )
        .toBeGreaterThan(0);
      const s = (await sprite.boundingBox())!;
      // the corner above their egg deck, right of their deck (#139), like the own avatar's cell
      // below the own egg deck (mirrored vertically only)
      const egg = (await page.locator('[data-opp-cell="egg"]').boundingBox())!;
      expect(bottom(cell)).toBeLessThanOrEqual(egg.y + 1);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeGreaterThanOrEqual(cell.x - 0.5);
      expect(s.y).toBeGreaterThanOrEqual(cell.y - 0.5);
      expect(right(s)).toBeLessThanOrEqual(right(cell) + 0.5);
      expect(bottom(s)).toBeLessThanOrEqual(bottom(cell) + 0.5);
      // the box is the cell (layout sizes; `object-contain` keeps the sprite's aspect inside it)
      const size = (l: Locator) =>
        l.evaluate((e) => {
          const el = e as unknown as { offsetWidth: number; offsetHeight: number };
          return [el.offsetWidth, el.offsetHeight];
        });
      const [cw, ch] = await size(page.locator('[data-opp-cell="avatar"]'));
      const [sw, sh] = await size(sprite);
      expect(Math.abs(sw! - cw!)).toBeLessThanOrEqual(1);
      expect(Math.abs(sh! - ch!)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${SHOTS}/u-opp-avatar-${w}x${h}.png` });
    });
});

/**
 * Linked appmon cards (human 2026-10-26): a quarter of the turned card peeks out right of the
 * main stack (a third on the compact table); the onto / under / link drop zones come from the main stack alone; linked cards move only
 * with a whole-stack drag from the top card, never start a stack drag themselves.
 */
test.describe('linked cards (human 2026-10-26)', () => {
  /** A 3-card stack (BT1-009) from the deck; returns its id and card uids bottom → top. */
  async function threeStack(page: Page, skip = 0) {
    const s = await dev(page);
    const cards = s.deck.filter((c) => c.cardId === 'BT1-009').slice(skip, skip + 3);
    const before = new Set(s.battleArea.map((x) => x.id));
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: cards[0]!.uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const stackId = (await dev(page)).battleArea.find((x) => !before.has(x.id))!.id;
    for (const c of cards.slice(1))
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: c.uid,
        to: { kind: 'stack', stackId, position: 'top' },
        faceUp: true,
      });
    return { stackId, uids: cards.map((c) => c.uid) };
  }
  async function link(page: Page, stackId: string, n: number) {
    const s = await dev(page);
    const apps = s.deck.filter((c) => c.cardId === APPMON).slice(0, n);
    for (const a of apps) await send(page, { type: 'attachLinked', seat: 0, uid: a.uid, stackId });
    await expect(
      page.locator(`[data-stack-id="${stackId}"]`).getByTestId('linked-card'),
    ).toHaveCount(n);
    return apps.map((a) => a.uid);
  }
  /** Opponent: the same 3-card stack + 2 linked cards, written into the store (read-only side). */
  async function opponentLinked(page: Page) {
    await page.evaluate(async (app) => {
      const { useGameStore } = await import('/src/state/gameStore.ts' as string);
      const st = useGameStore.getState();
      const base = st.game.players[0].deck.find((c: { cardId: string }) => c.cardId === 'BT1-009');
      const c = (i: number, cardId = base.cardId) => ({
        ...base,
        cardId,
        uid: `o${i}`,
        faceUp: true,
      });
      const players = [...st.game.players];
      players[1] = {
        ...players[1],
        battleArea: [
          { id: 'ol', cards: [c(1), c(2), c(3)], linked: [c(4, app), c(5, app)], suspended: false },
        ],
      };
      useGameStore.setState({ game: { ...st.game, players } });
    }, APPMON);
    await expect(page.getByTestId('opp-linked-card')).toHaveCount(2);
  }
  const zoneRects = (stack: Locator) =>
    stack.evaluate((el) => {
      const top = [...el.querySelectorAll(':scope > .stack-card img')]
        .at(-1)!
        .getBoundingClientRect();
      const rel = (id: string) => {
        const r = el.querySelector(`:scope > [data-testid="${id}"]`)!.getBoundingClientRect();
        // relative to the main stack's top card: the row is centred, so the whole stack may move
        return [r.left - top.left, r.top - top.top, r.width, r.height];
      };
      return { onto: rel('drop-onto'), under: rel('drop-under'), link: rel('drop-link') };
    });
  /** Peek of each linked card right of the main stack, as a share of its (turned) width. */
  const peeks = (stack: Locator, linkedId: string) =>
    stack.evaluate((el, id) => {
      const main = el.querySelector(':scope > .stack-card img')!.getBoundingClientRect();
      return [...el.querySelectorAll(`[data-testid="${id}"] img`)].map((img) => {
        const r = img.getBoundingClientRect();
        return (r.right - main.right) / r.width;
      });
    }, linkedId);

  for (const [w, h] of [
    [1920, 1080],
    [1024, 768],
    [667, 375],
  ] as const)
    test(`${w}×${h}: the linked peek on both sides; zones identical with and without linked cards`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      const { stackId } = await threeStack(page);
      const stack = page.locator(`[data-stack-id="${stackId}"]`);
      await expect(stack).toHaveAttribute('data-count', '3');
      const without = await zoneRects(stack);
      // the link zone is centred on the main stack's right edge
      const topBox = (await stack.locator(':scope > [data-uid] img').last().boundingBox())!;
      expect(Math.abs(without.link[0]! + without.link[2]! / 2 - topBox.width)).toBeLessThanOrEqual(
        2,
      );
      expect(Math.abs(without.onto[2]! - topBox.width)).toBeLessThanOrEqual(1);
      await link(page, stackId, 2);
      // identical (within 1.5 px: on the compact table the centred row moves the stack across
      // the perspective, which shifts its projection by a sub-pixel)
      const withLinked = await zoneRects(stack);
      for (const k of ['onto', 'under', 'link'] as const)
        withLinked[k].forEach((v, i) =>
          expect(Math.abs(v - without[k][i]!)).toBeLessThanOrEqual(w === 667 ? 1.5 : 0.5),
        );
      await opponentLinked(page);
      // a quarter of the turned card peeks out on tablet / desktop, a third on the compact table
      const share = h < 600 ? 1 / 3 : 1 / 4;
      for (const p of await peeks(stack, 'linked-card'))
        expect(Math.abs(p - share)).toBeLessThan(0.03);
      const opp = page.getByTestId('opp-battle-row').getByTestId('opp-stack');
      for (const p of await peeks(opp, 'opp-linked-card'))
        expect(Math.abs(p - share)).toBeLessThan(0.03);
      if (w === 1024) return;
      await page.screenshot({ path: `${SHOTS}/l-linked-${w}x${h}.png` });
      // a held top-card drag in progress: the whole stack with its linked cards, away from it
      const top = (await stack.locator(':scope > [data-uid]').last().boundingBox())!;
      await page.mouse.move(top.x + top.width / 2, top.y + 12);
      await page.mouse.down();
      await page.mouse.move(top.x + top.width / 2 + 6, top.y + 18, { steps: 4 });
      const preview = page.getByTestId('drag-preview');
      await expect(preview.locator('img')).toHaveCount(5, { timeout: 3000 });
      await page.mouse.move(top.x - top.width * 1.5, top.y - 10, { steps: 8 });
      await page.screenshot({ path: `${SHOTS}/l-linked-drag-${w}x${h}.png` });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(stack.getByTestId('linked-card')).toHaveCount(2);
    });

  test.describe('drags', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await loggedIn(page);
      await startGame(page, 'own');
    });

    test('a held linked card never picks up the stack, and moves only itself', async ({ page }) => {
      const { stackId } = await threeStack(page);
      const linked = await link(page, stackId, 2);
      const stack = page.locator(`[data-stack-id="${stackId}"]`);
      // the uppermost linked card (painted last), grabbed at the middle of its peek
      const img = (await page.locator(`img[data-card-uid="${linked[1]}"]`).boundingBox())!;
      const main = (await stack.locator(':scope > [data-uid] img').last().boundingBox())!;
      const x = (main.x + main.width + img.x + img.width) / 2;
      const y = img.y + img.height / 2;
      expect(
        await page.evaluate<string | null>(
          `document.elementFromPoint(${x}, ${y})?.closest('[data-uid]')?.getAttribute('data-uid') ?? null`,
        ),
      ).toBe(linked[1]);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 8, y - 4, { steps: 4 });
      await page.mouse.move(x - 40, y - 10, { steps: 4 }); // over the main stack
      await page.waitForTimeout(PICKUP_WAIT);
      await expect(stack).not.toHaveAttribute('data-picking');
      await expect(page.getByTestId('drag-preview').locator('img')).toHaveCount(1);
      const trash = (await page.getByTestId('trash').boundingBox())!;
      await page.mouse.move(trash.x + trash.width / 2, trash.y + trash.height / 2, { steps: 10 });
      await page.mouse.up();
      await expect(page.getByTestId('trash-count')).toHaveText('1');
      await expect(stack).toHaveAttribute('data-count', '3');
      await expect(stack.getByTestId('linked-card')).toHaveCount(1);
    });

    test('a top-card drag held only over the linked peek does not pick up', async ({ page }) => {
      const { stackId, uids } = await threeStack(page);
      await link(page, stackId, 1);
      const stack = page.locator(`[data-stack-id="${stackId}"]`);
      const top = (await stack.locator(`:scope > [data-uid="${uids[2]}"]`).boundingBox())!;
      const peekX = top.x + top.width + 10;
      const peekY = (await stack.getByTestId('linked-card').boundingBox())!;
      await page.mouse.move(top.x + top.width / 2, top.y + 20);
      await page.mouse.down();
      await page.mouse.move(top.x + top.width / 2 + 8, top.y + 26, { steps: 4 });
      await expect(stack).toHaveAttribute('data-picking', 'true');
      await page.mouse.move(peekX, peekY.y + peekY.height / 2, { steps: 6 });
      await expect(stack).not.toHaveAttribute('data-picking');
      await page.waitForTimeout(PICKUP_WAIT);
      await expect(page.getByTestId('drag-preview').locator('img')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });

    test('a whole-stack drag from the top card brings the linked cards along', async ({ page }) => {
      const { stackId, uids } = await threeStack(page);
      const linked = await link(page, stackId, 2);
      const other = await threeStack(page, 3);
      const stack = page.locator(`[data-stack-id="${stackId}"]`);
      const preview = page.getByTestId('drag-preview');
      await holdDrag(
        page,
        stack.locator(`:scope > [data-uid="${uids[2]}"]`),
        page.locator(`[data-stack-id="${other.stackId}"]`).getByTestId('drop-onto'),
        async () => {
          await expect(preview.locator('img')).toHaveCount(5);
        },
      );
      await expect(stacks(page)).toHaveCount(1);
      const s = await dev(page);
      const dest = s.battleArea[0] as unknown as {
        id: string;
        cards: { uid: string }[];
        linked: { uid: string }[];
      };
      expect(dest.id).toBe(other.stackId);
      expect(dest.cards.map((c) => c.uid)).toEqual([...other.uids, ...uids]);
      expect(dest.linked.map((c) => c.uid)).toEqual(linked);
    });

    /** A lone BT1-009 stack with `n` linked appmon cards; returns its id, the card and the linked uids. */
    async function loneLinked(page: Page, n: number) {
      const s = await dev(page);
      const lone = s.deck.find((c) => c.cardId === 'BT1-009')!;
      const before = new Set(s.battleArea.map((x) => x.id));
      await send(page, {
        type: 'moveCard',
        seat: 0,
        uid: lone.uid,
        to: { kind: 'newStack' },
        faceUp: true,
      });
      const stackId = (await dev(page)).battleArea.find((x) => !before.has(x.id))!.id;
      const linked = await link(page, stackId, n);
      const card = page.locator(`[data-stack-id="${stackId}"] > [data-uid="${lone.uid}"]`);
      return { stackId, uid: lone.uid, linked, card };
    }
    const trashUids = async (page: Page) =>
      ((await dev(page)) as unknown as { trash: { uid: string }[] }).trash.map((c) => c.uid);
    type LiveStack = { id: string; cards: { uid: string }[]; linked: { uid: string }[] };
    const battle = async (page: Page) => (await dev(page)).battleArea as unknown as LiveStack[];

    test('a lone card with linked cards: a plain drag to empty battle space moves them along (divergence #65)', async ({
      page,
    }) => {
      const { stackId, uid, linked, card } = await loneLinked(page, 2);
      // the preview shows the stack with its linked peek, no hold needed
      const a = (await card.boundingBox())!;
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 4 });
      await expect(page.getByTestId('drag-preview').locator('img')).toHaveCount(3);
      const area = (await page.getByTestId('battle-area').boundingBox())!;
      await page.mouse.move(area.x + 40, area.y + 30, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(80);
      await expect.poll(async () => (await battle(page)).length).toBe(1);
      const [only] = await battle(page);
      expect(only!.id).not.toBe(stackId);
      expect(only!.cards.map((c) => c.uid)).toEqual([uid]);
      expect(only!.linked.map((c) => c.uid)).toEqual(linked);
      await expect(page.getByTestId('trash-count')).toHaveText('0');
    });

    test('a lone card with linked cards onto another stack: its linked cards join that stack', async ({
      page,
    }) => {
      const other = await threeStack(page, 1);
      const { uid, linked, card } = await loneLinked(page, 2);
      await drag(
        page,
        card,
        page.locator(`[data-stack-id="${other.stackId}"]`).getByTestId('drop-onto'),
      );
      await expect.poll(async () => (await battle(page)).length).toBe(1);
      const [dest] = await battle(page);
      expect(dest!.id).toBe(other.stackId);
      expect(dest!.cards.map((c) => c.uid)).toEqual([...other.uids, uid]);
      expect(dest!.linked.map((c) => c.uid)).toEqual(linked);
    });

    test('a lone card with linked cards to the trash or the hand: the linked cards go to the trash', async ({
      page,
    }) => {
      let { linked, card } = await loneLinked(page, 1);
      await drag(page, card, page.getByTestId('trash'));
      await expect(page.getByTestId('trash-count')).toHaveText('2');
      await expect(stacks(page)).toHaveCount(0);
      expect((await trashUids(page)).at(-1)).toBe(linked[0]);
      const hand = await handCards(page).count();
      let uid: string;
      ({ uid, linked, card } = await loneLinked(page, 2));
      await drag(page, card, page.getByTestId('hand'));
      await expect(handCards(page)).toHaveCount(hand + 1);
      expect((await dev(page)).hand.some((c) => c.uid === uid)).toBe(true);
      await expect(page.getByTestId('trash-count')).toHaveText('4');
      expect((await trashUids(page)).slice(-2)).toEqual(linked);
      await expect(stacks(page)).toHaveCount(0);
    });

    test('a lone card with linked cards: holding starts no pick-up and changes nothing', async ({
      page,
    }) => {
      const { stackId } = await loneLinked(page, 1);
      await holdDrag(
        page,
        page.locator(`[data-stack-id="${stackId}"] > [data-uid]`).first(),
        page.getByTestId('trash'),
        async () => {
          await expect(page.locator(`[data-stack-id="${stackId}"]`)).not.toHaveAttribute(
            'data-picking',
          );
        },
      );
      await expect(page.getByTestId('trash-count')).toHaveText('2');
      await expect(stacks(page)).toHaveCount(0);
    });

    test('a held slice leaves the linked cards on the remaining stack', async ({ page }) => {
      const { stackId, uids } = await threeStack(page);
      const linked = await link(page, stackId, 2);
      const stack = page.locator(`[data-stack-id="${stackId}"]`);
      await holdDrag(
        page,
        stack.locator(`:scope > [data-uid="${uids[1]}"]`),
        page.getByTestId('trash'),
      );
      await expect(page.getByTestId('trash-count')).toHaveText('2');
      await expect(stack).toHaveAttribute('data-count', '1');
      const linkedNow = await stack
        .getByTestId('linked-card')
        .locator('[data-uid]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-uid')));
      expect(linkedNow).toEqual(linked);
    });
  });
});

test.describe('compact: the whole strip below the battle area is the hand drop zone (human 2026-10-26)', () => {
  for (const [w, h] of [
    [667, 375],
    [844, 390],
  ] as const)
    for (const n of [0, 3, 12])
      test(`${w}×${h}, ${n} hand cards: drops anywhere in the strip land in the hand at the pointer's index; just above it is battle area`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: w, height: h });
        await loggedIn(page);
        await startGame(page, 'own');
        // exactly n hand cards (the deal gives 5)
        const start = await dev(page);
        for (const c of start.hand.slice(n))
          await send(page, {
            type: 'moveCard',
            seat: 0,
            uid: c.uid,
            to: { kind: 'pile', zone: 'deck', position: 'top' },
          });
        if (n > start.hand.length) await fillHand(page, n);
        await expect(handCards(page)).toHaveCount(n);
        const battle = (await page.locator('[data-cell="battle"]').boundingBox())!;
        const vh = page.viewportSize()!.height;
        // the strip: flat screen space from the projected battle area's bottom edge down
        const y = (bottom(battle) + vh) / 2;
        const xs = [
          battle.x + 3,
          battle.x + battle.width * 0.25,
          battle.x + battle.width * 0.5,
          battle.x + battle.width * 0.75,
          right(battle) - 3,
        ];
        for (const x of xs) {
          // a fresh lone battle stack as the source
          const deckTop = (await dev(page)).deck[0]!.uid;
          await send(page, { type: 'moveCard', seat: 0, uid: deckTop, to: { kind: 'newStack' } });
          const src = page.locator(`[data-testid="battle-row"] [data-uid="${deckTop}"]`);
          await expect(src).toBeVisible();
          const before = await handCards(page).count();
          const centres = await handCards(page).evaluateAll((els) =>
            els.map((e) => {
              const r = e.getBoundingClientRect();
              return r.left + r.width / 2;
            }),
          );
          // the hand runs left → right on screen (#135; before, right → left): the index counts
          // the cards left of the pointer
          const expected = centres.filter((c) => c < x).length;
          const a = (await src.boundingBox())!;
          await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
          await page.mouse.down();
          await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 4 });
          await page.mouse.move(x, y, { steps: 12 });
          await page.mouse.up();
          await page.waitForTimeout(80);
          await expect(handCards(page)).toHaveCount(before + 1);
          expect((await dev(page)).hand.findIndex((c) => c.uid === deckTop)).toBe(expected);
        }
        // just above the strip (over the extended hand cards): the battle area
        await extendHand(page);
        const stacksBefore = await stacks(page).count();
        const handBefore = await handCards(page).count();
        const a = (await handCards(page).first().boundingBox())!;
        const sx = a.x + a.width / 2;
        const sy = Math.min(a.y + a.height / 2, vh - 4);
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        await page.mouse.move(sx + 10, sy - 10, { steps: 4 });
        await page.mouse.move(battle.x + battle.width / 2, bottom(battle) - 6, { steps: 12 });
        await page.mouse.up();
        await page.waitForTimeout(80);
        await expect(stacks(page)).toHaveCount(stacksBefore + 1);
        await expect(handCards(page)).toHaveCount(handBefore - 1);
      });

  test('667×375: the opponent hand is no drop target', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await loggedIn(page);
    await startGame(page, 'own');
    await extendHand(page);
    const own = (await dev(page)).hand.length;
    const opp = (await page.locator('[data-opp-cell="hand"]').boundingBox())!;
    const a = (await handCards(page).first().boundingBox())!;
    const sx = a.x + a.width / 2;
    const sy = Math.min(a.y + a.height / 2, 371);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 10, sy - 10, { steps: 4 });
    await page.mouse.move(opp.x + opp.width / 2, opp.y + opp.height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    expect((await dev(page)).hand.length).toBe(own);
  });
});

test.describe('zone pane tones (human 2026-11-05 / 2026-11-06)', () => {
  /** [label, own selector, opponent selector, inset shine colour, border colour] */
  const TONES = [
    [
      'trash',
      '[data-cell="trash"]',
      '[data-opp-cell="trash"]',
      'rgba(170, 120, 235, 0.8)',
      'rgba(170, 120, 235, 0.6)',
    ],
    [
      'deck',
      '[data-cell="deck"]',
      '[data-opp-cell="deck"]',
      'rgba(215, 236, 255, 0.75)',
      'rgba(215, 236, 255, 0.6)',
    ],
    [
      'egg deck',
      '[data-cell="egg"]',
      '[data-opp-cell="egg"]',
      'rgba(215, 236, 255, 0.75)',
      'rgba(215, 236, 255, 0.6)',
    ],
    [
      'own security',
      '[data-cell="security"]',
      null,
      'rgba(120, 165, 245, 0.8)',
      'rgba(120, 165, 245, 0.6)',
    ],
    [
      'opponent security',
      null,
      '[data-opp-cell="security"]',
      'rgba(255, 110, 150, 0.8)',
      'rgba(255, 110, 150, 0.6)',
    ],
    [
      'breeding',
      '[data-cell="breeding"] .breeding-pane',
      '[data-opp-cell="breeding"] .breeding-pane',
      'rgba(215, 236, 255, 0.75)',
      'rgba(215, 236, 255, 0.6)',
    ],
  ] as const;
  for (const [w, h] of [
    [1440, 900],
    [667, 375],
  ] as const)
    test(`${w}×${h}: trash amethyst, deck + egg deck frozen blue, own security cornflowerblue, opponent security rose, breeding frozen blue like the decks; the battle pane unchanged`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await loggedIn(page);
      await startGame(page, 'own');
      const look = (loc: Locator) =>
        loc.evaluate((el) => {
          const cs = (
            globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
          ).getComputedStyle(el);
          return { shadow: cs.boxShadow!, border: cs.borderTopColor! };
        });
      // a neutral pane: the battle area's tile keeps the blue inset shine
      const neutral = await look(page.locator('[data-cell="battle"] > *').first());
      expect(neutral.shadow).toContain('rgba(148, 224, 255, 0.4)');
      const seen = new Map<string, string>();
      for (const [label, ownSel, oppSel, shine, border] of TONES)
        for (const sel of [ownSel, oppSel]) {
          if (!sel) continue;
          const t = await look(page.locator(sel).first());
          expect(t.shadow, `${label} ${sel}`).toContain(`${shine} 0px 0px 4px 0px inset`);
          expect(t.border, `${label} ${sel}`).toBe(border);
          expect(t.shadow, `${label} ${sel}`).not.toContain('148, 224, 255');
          expect(t.shadow).not.toBe(neutral.shadow);
          seen.set(label, t.shadow);
        }
      // four distinct tones (deck, egg deck and breeding share the frozen one)
      expect(new Set(seen.values()).size).toBe(4);
      expect(seen.get('breeding')).toBe(seen.get('deck'));
      expect(seen.get('trash')).toContain('rgba(170, 120, 235, 0.42) 0px 0px 10px 0px');
    });
});

test.describe('empty pile icons (human 2026-11-06)', () => {
  test('an empty trash shows the trash can on both sides, an empty egg deck the egg', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await startGame(page, 'own');
    const icon = (testId: string, name: string) =>
      page.getByTestId(testId).locator(`svg[data-icon="${name}"]`);
    // the solo opponent has no trash (its egg deck is not empty: covered online)
    await expect(icon('trash-empty', 'trash-can')).toBeVisible();
    await expect(icon('opp-trash-empty', 'trash-can')).toBeVisible();
    await expect(page.getByTestId('egg-deck-empty')).toHaveCount(0);
    const eggs = (await dev(page)) as unknown as { eggDeck: { uid: string }[] };
    await send(page, {
      type: 'moveCards',
      seat: 0,
      uids: eggs.eggDeck.map((c) => c.uid),
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
    await expect(page.getByTestId('eggDeck-count')).toHaveText('0');
    await expect(icon('egg-deck-empty', 'egg')).toBeVisible();
    await expect(page.getByTestId('trash-empty')).toHaveCount(0);
  });
});
