import { applyAction, indexCards, resolveCard, type Action, type GameState } from '@drasil/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import { APPMON, CARDS, FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';

/*
 * Opponent stack displays (human 2026-11-06, divergence #99): the other seat's battle-area and
 * breeding stacks show the own top-card badges (`TopBadges`, from the opponent's PlayerState with
 * the same `topCardInfo`): DP incl. modifiers and link DP, keyword chips (detected + modifier-added),
 * SICK / TAUNT / IMMUNE, level; suspension tilt; a face-down top shows nothing. Online mock: the
 * viewer is seat 1 ("Tamer"), Amy seat 0.
 */

const GAME_ID = 'g-opp-badges';
const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };

/**
 * Amy's main deck: Gallantmon (inherited ＜Security Attack +1＞) + the fixture deck. Gallantmon sits
 * sixth, so the start burst's security deal (the 5 top cards first, divergence #124) leaves it as
 * the first starting hand card (hand cards are played face up).
 */
const AMY_MAIN = [...FIXTURE_DECK.main.slice(0, 5), 'ST7-09', ...FIXTURE_DECK.main.slice(5)];

function runningGame(): GameState {
  let s = startedGame(
    AMY_MAIN,
    [...FIXTURE_DECK.egg],
    [...FIXTURE_DECK.main],
    [...FIXTURE_DECK.egg],
  );
  const apply = (a: Action) => {
    const r = applyAction(s, a, ctx);
    if (r.rejected) throw new Error(`${a.type}: ${r.rejected}`);
    s = r.state;
  };
  const find = (seat: 0 | 1, cardId: string) => {
    const p = s.players[seat];
    return [...p.hand, ...p.deck].find((c) => c.cardId === cardId)!;
  };
  const newStack = (seat: 0 | 1, cardId: string, faceUp?: boolean) => {
    apply({
      type: 'moveCard',
      seat,
      uid: find(seat, cardId).uid,
      to: { kind: 'newStack' },
      faceUp,
    });
    return s.players[seat].battleArea.at(-1)!;
  };
  const mods = (seat: 0 | 1, uid: string, plusDp: number, keywords: string[]) => {
    const card = s.players[seat].battleArea.flatMap((x) => x.cards).find((c) => c.uid === uid)!;
    apply({
      type: 'setModifiers',
      seat,
      uid,
      modifiers: { plusDp, plusSecurityAttacks: 0, keywords, colors: card.modifiers.colors },
    });
  };
  apply({ type: 'setBootStage', seat: 0, stage: 3 });

  // A: Gallantmon (source) → Guilmon on top, +2000 DP, Piercing + SICK, a linked Dokamon
  // (+1000 link DP); the source's inherited ＜Security Attack +1＞ is detected
  const a = newStack(0, 'ST7-09');
  const guilmon = find(0, 'BT1-009');
  apply({
    type: 'moveCard',
    seat: 0,
    uid: guilmon.uid,
    to: { kind: 'stack', stackId: a.id, position: 'top' },
  });
  mods(0, guilmon.uid, 2000, ['Piercing', 'SICK']);
  apply({ type: 'attachLinked', seat: 0, uid: find(0, APPMON).uid, stackId: a.id });
  // B: Guilmon −1000 DP, TAUNT + IMMUNE, suspended
  const b = newStack(0, 'BT1-009');
  mods(0, b.cards[0]!.uid, -1000, ['TAUNT', 'IMMUNE']);
  apply({ type: 'toggleSuspend', seat: 0, stackId: b.id });
  // C: face down
  newStack(0, 'BT1-009', false);
  // breeding: the egg, a Guilmon on top
  apply({ type: 'hatch', seat: 0 });
  apply({ type: 'moveCard', seat: 0, uid: find(0, 'BT1-009').uid, to: { kind: 'breeding' } });
  // the viewer's own stack: Guilmon +1000, Jamming
  const own = newStack(1, 'BT1-009');
  mods(1, own.cards[0]!.uid, 1000, ['Jamming']);
  return s;
}

const STATE = runningGame();
const AMY = STATE.players[0];
const [STACK_A, STACK_B, STACK_C] = AMY.battleArea as [
  (typeof AMY.battleArea)[0],
  (typeof AMY.battleArea)[0],
  (typeof AMY.battleArea)[0],
];

function scenario(me: 'seat' | 'spectator'): GameScenario {
  const seat = (id: string, name: string) => ({
    ...seatInfo(id, name, 'pteromon', 'Fixture Deck'),
    mulliganDecided: true,
  });
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: { seq: 20, state: STATE },
    info: {
      gameId: GAME_ID,
      format: 'standard',
      spectators: me === 'spectator' ? 1 : 0,
      seats: [seat('u-amy', 'Amy'), me === 'seat' ? seat('u1', 'Tamer') : seat('u-bob', 'Bob')],
    },
  };
}

const oppStack = (page: Page, id: string) =>
  page.locator(`[data-testid="opp-stack"][data-stack-id="${id}"]`);

async function open(page: Page, me: 'seat' | 'spectator') {
  await loggedIn(page);
  await installColyseusMock(page, scenario(me));
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.locator(`[data-stack-id="${STACK_A.id}"]`)).toBeVisible();
}

/** Upright (no rotation beyond the suspension tilt) and inside the viewport. */
async function expectReadable(page: Page, badge: Locator) {
  await expect(badge).toBeVisible();
  const box = (await badge.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.width).toBeGreaterThan(4);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
}

for (const size of [
  { tag: 'desktop', width: 1440, height: 900 },
  { tag: 'compact', width: 667, height: 375 },
]) {
  test.describe(`online, ${size.tag}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('opponent stacks show the own top-card displays', async ({ page }) => {
      await open(page, 'seat');
      const a = oppStack(page, STACK_A.id);
      // DP: 3000 printed + 1000 link DP + 2000 modifier, above the printed (green)
      await expect(a.getByTestId('badge-dp')).toHaveText('6000');
      await expect(a.getByTestId('badge-dp')).toHaveAttribute('data-trend', '1');
      // security attack detected from the source's inherited effect
      await expect(a.getByTestId('badge-secatk')).toHaveText('SA+1');
      // keyword chips (modifier-added); the markers are overlays, not chips
      const chips = a.getByTestId('badge-keyword');
      await expect(chips).toHaveText(['Piercing']);
      await expect(chips.filter({ hasText: 'SICK' })).toHaveCount(0);
      await expect(a.getByTestId('overlay-sick')).toHaveCount(1);
      await expect(a.getByTestId('badge-level')).toContainText('3');
      await expect(a.getByTestId('opp-linked-card')).toHaveCount(1);
      // only the top card carries the badges
      await expect(a.getByTestId('badge-dp')).toHaveCount(1);

      const b = oppStack(page, STACK_B.id);
      await expect(b).toHaveAttribute('data-suspended', 'true');
      await expect(b.locator('.stack-tilted')).toHaveCount(1);
      await expect(b.getByTestId('badge-dp')).toHaveText('2000');
      await expect(b.getByTestId('badge-dp')).toHaveAttribute('data-trend', '-1');
      await expect(b.getByTestId('overlay-taunt')).toHaveCount(1);
      await expect(b.getByTestId('overlay-immune')).toHaveCount(1);
      await expect(b.getByTestId('overlay-sick')).toHaveCount(0);

      // face-down top: nothing that would leak the card
      const c = oppStack(page, STACK_C.id);
      await expect(c.locator('img[data-card-uid]')).toHaveAttribute('data-face-up', 'false');
      await expect(c.locator('[data-testid^="badge-"], [data-testid^="overlay-"]')).toHaveCount(0);

      // breeding: level only (no DP / modifiers outside the battle area, like the own)
      const breeding = page.getByTestId('opp-breeding').getByTestId('opp-stack');
      await expect(breeding.getByTestId('badge-level')).toContainText('3');
      await expect(breeding.getByTestId('badge-dp')).toHaveCount(0);

      // the own side unchanged
      const own = page.getByTestId('board-stack');
      await expect(own.getByTestId('badge-dp')).toHaveText('4000');
      await expect(own.getByTestId('badge-keyword')).toHaveText(['Jamming']);

      await expectReadable(page, a.getByTestId('badge-dp'));
      await expectReadable(page, b.getByTestId('badge-dp'));
      await expectReadable(page, chips.filter({ hasText: 'Piercing' }));
      await page.mouse.move(1, 1);
      await page.screenshot({ path: `${SHOTS}/opp-badges-${size.tag}.png` });
    });
  });
}

test.describe('online, spectator', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a spectator sees the displays of both seats', async ({ page }) => {
    await open(page, 'spectator');
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    // the spectator watches from seat 0: Amy below (read-only, ADR-081), Bob (seat 1) above
    const bob = STATE.players[1].battleArea[0]!;
    await expect(oppStack(page, bob.id).getByTestId('badge-dp')).toHaveText('4000');
    await expect(oppStack(page, bob.id).getByTestId('badge-keyword')).toHaveText(['Jamming']);
    const amyA = page.locator(`[data-testid="spec-stack"][data-stack-id="${STACK_A.id}"]`);
    await expect(amyA.getByTestId('badge-dp')).toHaveText('6000');
    await expect(amyA.getByTestId('badge-keyword')).toHaveText(['Piercing']);
    await expect(amyA.getByTestId('overlay-sick')).toHaveCount(1);
  });
});

/*
 * SICK / TAUNT / IMMUNE never cover the badges (human 2026-11-06): the overlays paint underneath
 * the keyword chips, DP, security-attack and level badges, own and opponent, on every tier.
 */
function allMarkersGame(): GameState {
  let s = STATE;
  const set = (seat: 0 | 1, stackId: string, keywords: string[]) => {
    const top = s.players[seat].battleArea.find((x) => x.id === stackId)!.cards.at(-1)!;
    const r = applyAction(
      s,
      {
        type: 'setModifiers',
        seat,
        uid: top.uid,
        modifiers: { ...top.modifiers, keywords },
      },
      ctx,
    );
    if (r.rejected) throw new Error(r.rejected);
    s = r.state;
  };
  const markers = ['SICK', 'TAUNT', 'IMMUNE'];
  set(0, STACK_A.id, ['Piercing', 'Blocker', 'Jamming', ...markers]);
  set(1, STATE.players[1].battleArea[0]!.id, ['Piercing', 'Blocker', 'Jamming', ...markers]);
  return s;
}

/**
 * The badge's centre is its own topmost pixel (pointer events forced on, test-only); with
 * `underKeywords`, a keyword tag on top counts too (the keyword column is the topmost layer,
 * human 2026-11-15, and may reach the level on small cards).
 */
async function expectOnTop(badge: Locator, underKeywords = false) {
  await expect(badge).toBeVisible();
  const onTop = await badge.evaluate((el, kw) => {
    const r = el.getBoundingClientRect();
    const hit = el.ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return (
      hit === el ||
      el.contains(hit) ||
      (kw && !!hit?.closest('[data-testid="badge-keyword"],[data-testid="keyword-overflow"]'))
    );
  }, underKeywords);
  expect(onTop, await badge.innerText()).toBe(true);
}

for (const size of [
  { tag: 'compact', width: 667, height: 375 },
  { tag: 'compact-844', width: 844, height: 390 },
  { tag: '1440', width: 1440, height: 900 },
  { tag: '1920', width: 1920, height: 1080 },
  { tag: '2560', width: 2560, height: 1440 },
]) {
  test.describe(`markers and badges, ${size.tag}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('keyword chips and badges stay on top of SICK / TAUNT / IMMUNE', async ({ page }) => {
      await loggedIn(page);
      await installColyseusMock(page, {
        ...scenario('seat'),
        snapshot: { seq: 20, state: allMarkersGame() },
      });
      await page.goto(`/game/${GAME_ID}`);
      const opp = oppStack(page, STACK_A.id);
      const own = page.getByTestId('board-stack').first();
      await expect(opp.getByTestId('overlay-sick')).toHaveCount(1);
      await expect(own.getByTestId('overlay-sick')).toHaveCount(1);
      // test-only: hit-testing needs pointer events on the (pointer-events:none) badge layer
      await page.addStyleTag({
        content: '[data-testid^="badge-"],[data-testid^="overlay-"]{pointer-events:auto!important}',
      });
      for (const stack of [opp, own]) {
        await expect(stack.getByTestId('overlay-taunt')).toHaveCount(1);
        await expect(stack.getByTestId('overlay-immune')).toHaveCount(1);
        // small cards (61×85 and below: up to 752 px high) fold 3 keywords into the button
        // alone, which reads the total "3" (human 2026-12-25; before: 1 tag + "+2")
        const small = size.height <= 752;
        await expect(stack.getByTestId('badge-keyword')).toHaveText(
          small ? [] : ['Piercing', 'Blocker', 'Jamming'],
        );
        if (small) {
          await expect(stack.getByTestId('keyword-overflow')).toHaveText('3');
          await expectOnTop(stack.getByTestId('keyword-overflow'));
        }
        for (const chip of await stack.getByTestId('badge-keyword').all()) await expectOnTop(chip);
        await expectOnTop(stack.getByTestId('badge-level'), true);
        // SICK and TAUNT paint above the DP and the security-attack shield (human 2026-11-15)
        await expect(stack.getByTestId('overlay-taunt')).toHaveText('💢');
        const after = await stack.evaluate((el) => {
          const q = (id: string) => el.querySelector(`[data-testid="${id}"]`);
          // 4 = Node.DOCUMENT_POSITION_FOLLOWING (no DOM globals in the e2e tsconfig)
          const later = (a: ReturnType<typeof q>, b: ReturnType<typeof q>) =>
            !!a && !!b && !!(b.compareDocumentPosition(a) & 4);
          return (
            later(q('overlay-taunt'), q('badge-dp')) && later(q('overlay-sick'), q('badge-dp'))
          );
        });
        expect(after).toBe(true);
      }
      await page.mouse.move(1, 1);
      await page.screenshot({ path: `${SHOTS}/sick-chips-${size.tag}.png` });
    });
  });
}

/*
 * SICK as the swirl APNG (human 2026-11-14, ADR-087, divergence #128): one decorative image per
 * sick top card, own and opponent, centred 5 px outside the card's top-left corner, its artwork a
 * quarter of the card width (the image box is 34 %: 10 px glow padding around 56 of 76 px). No
 * darkening overlay any more.
 */
for (const size of [
  { tag: 'compact-844', width: 844, height: 390 },
  { tag: '1440', width: 1440, height: 900 },
]) {
  test.describe(`SICK swirl, ${size.tag}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('the APNG sits centred 2 px inside the top-left corner', async ({ page }) => {
      await loggedIn(page);
      await installColyseusMock(page, {
        ...scenario('seat'),
        snapshot: { seq: 20, state: allMarkersGame() },
      });
      await page.goto(`/game/${GAME_ID}`);
      const opp = oppStack(page, STACK_A.id);
      const own = page.getByTestId('board-stack').first();
      for (const stack of [opp, own]) {
        const img = stack.getByTestId('overlay-sick');
        await expect(img).toHaveCount(1);
        await expect(img).toHaveAttribute('src', '/animations/sick.png');
        await expect(img).toHaveAttribute('alt', '');
        await expect(img).toHaveAttribute('aria-hidden', 'true');
        await expect(img).toHaveJSProperty('complete', true);
        // Card-local layout boxes (offset*: untransformed), so the compact table's perspective
        // and a suspension tilt do not skew the check; with the -50 % translate the image's
        // centre is its left / top offset.
        const g = await img.evaluate((el) => {
          // structural types: the e2e tsconfig has no DOM lib
          type Box = {
            offsetLeft: number;
            offsetTop: number;
            offsetWidth: number;
            offsetHeight: number;
          };
          const box = el as unknown as Box & { naturalWidth: number };
          const card = el.closest('.stack-card') as unknown as Box;
          const style = el.ownerDocument.defaultView!.getComputedStyle(el);
          // Tailwind's `-translate-1/2` is the CSS `translate` property ("x y", px or %).
          const [tx = '0', ty = tx] = style.translate.split(' ');
          const px = (v: string, size: number) =>
            v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v) || 0;
          return {
            cx: box.offsetLeft + px(tx, box.offsetWidth) + box.offsetWidth / 2,
            cy: box.offsetTop + px(ty, box.offsetHeight) + box.offsetHeight / 2,
            ratio: box.offsetWidth / card.offsetWidth,
            loaded: box.naturalWidth,
            pe: style.pointerEvents,
          };
        });
        expect(g.loaded).toBe(76);
        expect(g.pe).toBe('none');
        expect(Math.abs(g.cx - 2)).toBeLessThan(1);
        expect(Math.abs(g.cy - 2)).toBeLessThan(1);
        expect(Math.abs(g.ratio - 0.34)).toBeLessThan(0.02);
      }
      await page.mouse.move(1, 1);
      await page.screenshot({ path: `${SHOTS}/sick-apng-${size.tag}.png` });
    });
  });
}
