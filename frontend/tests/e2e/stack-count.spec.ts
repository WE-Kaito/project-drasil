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
 * Stack count (human 2026-11-14, divergence #127): the top card of every battle-area / breeding
 * stack shows "+X" (X = cards under it, linked cards not counted) on a silver-white tab in its
 * bottom-right corner, hidden at X = 0; on the own half, the opponent's and the spectator's view.
 * Compact (human 2027-01-02): a tab in the banner's colour on the card under the top card.
 * Online mock: the viewer is seat 1 ("Tamer"), Amy seat 0.
 */

const GAME_ID = 'g-stack-count';
const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };

function game(): GameState {
  // one Gallantmon (ACE overflow) per deck for the ACE label under a top card
  const main = [...FIXTURE_DECK.main.slice(0, -1), 'ST7-09'];
  let s = startedGame([...main], [...FIXTURE_DECK.egg], [...main], [...FIXTURE_DECK.egg]);
  const apply = (a: Action) => {
    const r = applyAction(s, a, ctx);
    if (r.rejected) throw new Error(`${a.type}: ${r.rejected}`);
    s = r.state;
  };
  const find = (seat: 0 | 1, cardId: string) => {
    const p = s.players[seat];
    return [...p.hand, ...p.deck].find((c) => c.cardId === cardId)!;
  };
  const stackOf = (seat: 0 | 1, size: number) => {
    apply({
      type: 'moveCard',
      seat,
      uid: find(seat, 'BT1-009').uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const id = s.players[seat].battleArea.at(-1)!.id;
    for (let i = 1; i < size; i++)
      apply({
        type: 'moveCard',
        seat,
        uid: find(seat, 'BT1-009').uid,
        to: { kind: 'stack', stackId: id, position: 'top' },
        faceUp: true,
      });
    return id;
  };
  apply({ type: 'setBootStage', seat: 0, stage: 3 });
  for (const seat of [0, 1] as const) {
    const three = stackOf(seat, 3);
    // a linked card sits beside the stack, not under it: still "+2"
    apply({ type: 'attachLinked', seat, uid: find(seat, APPMON).uid, stackId: three });
    stackOf(seat, 1);
    const two = stackOf(seat, 2);
    apply({ type: 'toggleSuspend', seat, stackId: two });
    apply({ type: 'hatch', seat });
    apply({ type: 'moveCard', seat, uid: find(seat, 'BT1-009').uid, to: { kind: 'breeding' } });
    // ACE under a top card: Gallantmon at the bottom, a Guilmon on it
    apply({
      type: 'moveCard',
      seat,
      uid: find(seat, 'ST7-09').uid,
      to: { kind: 'newStack' },
      faceUp: true,
    });
    apply({
      type: 'moveCard',
      seat,
      uid: find(seat, 'BT1-009').uid,
      to: { kind: 'stack', stackId: s.players[seat].battleArea.at(-1)!.id, position: 'top' },
      faceUp: true,
    });
  }
  return s;
}

const STATE = game();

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

const stackEl = (page: Page, id: string) => page.locator(`[data-stack-id="${id}"]`);

/** The pill sits inside the stack's top card, in its bottom-right quarter. */
async function expectCorner(stack: Locator, text: string) {
  const pill = stack.getByTestId('stack-count');
  await expect(pill).toHaveText(text);
  await expect(pill).toHaveCount(1);
  await expect(pill).toHaveCSS('background-color', 'rgb(228, 230, 234)');
  const top = stack.locator('.stack-card').last();
  await expect(top.getByTestId('stack-count')).toHaveCount(1);
  const card = (await top.locator('img[data-card-uid]').boundingBox())!;
  const box = (await pill.boundingBox())!;
  expect(box.x + box.width / 2).toBeGreaterThan(card.x + card.width / 2);
  expect(box.y + box.height / 2).toBeGreaterThan(card.y + card.height / 2);
  await expect(stack.getByTestId('stack-count-tab')).toBeHidden();
}

type Tab = {
  text: string;
  holder: number;
  cards: number;
  gap: number;
  right: number;
  color: string | null;
  fill: string;
  banner: string;
};

/**
 * Compact (human 2027-01-02): the count is a tab on the first card under the top card, directly
 * under the top card's bottom edge (its name banner) at the right, in the banner's colour;
 * silver-white under a face-down top card, which has no banner.
 * Layout numbers, so a suspended top card's turn does not matter (page-side: no DOM lib here).
 */
async function expectTab(page: Page, id: string, text: string, faceUp = true) {
  const stack = stackEl(page, id);
  await expect(stack.getByTestId('stack-count')).toBeHidden();
  await expect(stack.getByTestId('stack-count-tab')).toBeVisible();
  const tab = await page.evaluate<Tab>(`(() => {
    const stack = document.querySelector('[data-stack-id="${id}"]');
    const cards = [...stack.querySelectorAll('.stack-card')];
    const el = stack.querySelector('[data-testid="stack-count-tab"]');
    const holder = el.closest('.stack-card');
    const top = cards.at(-1);
    const bg = (node) => getComputedStyle(node).backgroundColor;
    return {
      text: el.textContent,
      holder: cards.indexOf(holder),
      cards: cards.length,
      gap: holder.offsetTop + el.offsetTop - (top.offsetTop + top.offsetHeight),
      right: holder.offsetWidth - el.offsetLeft - el.offsetWidth,
      color: el.getAttribute('data-color'),
      fill: bg(el.querySelector('[data-color]') ?? el),
      banner: bg([...top.querySelectorAll('[data-testid="stack-name"] [data-color]')].at(-1) ?? el),
    };
  })()`);
  expect(tab.text).toBe(text);
  expect(stack.getByTestId('stack-count-tab')).toHaveCount(1);
  expect(tab.holder).toBe(tab.cards - 2);
  expect(Math.abs(tab.gap)).toBeLessThan(0.75);
  expect(tab.right).toBe(0);
  expect(tab.color).toBe(faceUp ? 'Red' : null);
  expect(tab.fill).toBe(faceUp ? tab.banner : 'rgb(228, 230, 234)');
  if (faceUp) expect(tab.fill).not.toBe('rgb(228, 230, 234)');
}

async function expectSeat(page: Page, seat: 0 | 1, mobile = false) {
  const [three, one, two] = STATE.players[seat].battleArea.map((x) => x.id) as [
    string,
    string,
    string,
  ];
  const breeding = STATE.players[seat].breedingArea!.id;
  if (mobile) {
    await expectTab(page, three, '+2');
    await expectTab(page, two, '+1');
    // the fixture's breeding top card lies face down: no banner, so the desktop's silver-white
    await expectTab(page, breeding, '+1', false);
  } else {
    await expectCorner(stackEl(page, three), '+2');
    await expectCorner(stackEl(page, two), '+1');
    await expectCorner(stackEl(page, breeding), '+1');
  }
  await expect(stackEl(page, one).getByTestId('stack-count')).toHaveCount(0);
  await expect(stackEl(page, one).getByTestId('stack-count-tab')).toHaveCount(0);
  // ACE chips on every face-up stack card, not only the top (human 2026-11-15, #131): only the
  // overflow, "-4" (human 2026-12-25)
  const ace = stackEl(page, STATE.players[seat].battleArea.at(-1)!.id);
  await expect(ace.getByTestId('badge-ace')).toHaveCount(1);
  await expect(ace.locator('.stack-card').first().getByTestId('badge-ace')).toHaveText('-4');
  await expect(ace.locator('.stack-card').last().getByTestId('badge-ace')).toHaveCount(0);
}

type Chip = {
  left: number;
  top: number;
  radii: string[];
  metal: boolean;
  font: string;
  shadow: string;
  animation: string;
  z: number;
};
type Banner = {
  text: string;
  h: number;
  w: number;
  cardW: number;
  gap: number;
  z: number;
  banners: number;
};

/** Layout numbers of a stack's ACE chip (page-side: the specs have no DOM lib). */
const chipOf = (page: Page, id: string) =>
  page.evaluate<Chip>(`(() => {
    const el = document.querySelector('[data-stack-id="${id}"] [data-testid="badge-ace"]');
    const cs = getComputedStyle(el);
    return {
      left: el.offsetLeft,
      top: el.offsetTop,
      radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
      metal: cs.backgroundImage.includes('repeating-linear-gradient'),
      font: getComputedStyle(el.firstElementChild).fontFamily,
      shadow: cs.boxShadow,
      animation: cs.animationName,
      z: Number(cs.zIndex),
    };
  })()`);

/** The name banner of a stack's top card and its place in that card's box. */
const bannerOf = (page: Page, id: string) =>
  page.evaluate<Banner>(`(() => {
    const stack = document.querySelector('[data-stack-id="${id}"]');
    const el = stack.querySelector('[data-testid="stack-name"]');
    const card = el.offsetParent;
    return {
      text: el.textContent,
      h: el.offsetHeight,
      w: el.offsetWidth,
      cardW: card.offsetWidth,
      gap: card.offsetHeight - el.offsetTop - el.offsetHeight,
      z: Number(getComputedStyle(el).zIndex),
      banners: stack.querySelectorAll('[data-testid="stack-name"]').length,
    };
  })()`);

/** The level badge's distance from the card's bottom edge, and the card's height. */
const levelOf = (page: Page, id: string) =>
  page.evaluate<{ bottom: number; cardH: number; ace: string | null }>(`(() => {
    const el = document.querySelector('[data-stack-id="${id}"] [data-testid="badge-level"]');
    const card = el.closest('.stack-card');
    return {
      bottom: parseFloat(getComputedStyle(el).bottom),
      cardH: card.offsetHeight,
      ace: el.getAttribute('data-ace'),
    };
  })()`);

for (const size of [
  { tag: 'desktop', width: 1440, height: 900 },
  { tag: 'mobile', width: 844, height: 390 },
]) {
  test.describe(`stack count, ${size.tag}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('stacks show +X on both halves (desktop: top card corner, mobile: tab under the top card), hidden on single cards', async ({
      page,
    }) => {
      await loggedIn(page);
      await installColyseusMock(page, scenario('seat'));
      await page.goto(`/game/${GAME_ID}`);
      await expect(stackEl(page, STATE.players[0].battleArea[0]!.id)).toBeVisible();
      await expectSeat(page, 1, size.tag === 'mobile');
      await expectSeat(page, 0, size.tag === 'mobile');
      await page.mouse.move(1, 1);
      await page.screenshot({ path: `${SHOTS}/stack-count-${size.tag}.png` });
    });

    test('ACE chip "-4" on metal in the top-left corner; the level badge stays; name banner only on mobile', async ({
      page,
    }) => {
      await loggedIn(page);
      await installColyseusMock(page, scenario('seat'));
      await page.goto(`/game/${GAME_ID}`);
      const mobile = size.tag === 'mobile';
      for (const seat of [0, 1] as const) {
        const [three, , , aceStack] = STATE.players[seat].battleArea.map((x) => x.id) as [
          string,
          string,
          string,
          string,
        ];
        await expect(stackEl(page, aceStack)).toBeVisible();

        // the chip: flush in its card's top-left corner, top-left / bottom-right rounded, the
        // details' brushed metal, the ACE font, a static glow, under the badges and the "+X"
        const chip = await chipOf(page, aceStack);
        expect([chip.left, chip.top]).toEqual([0, 0]);
        expect(chip.radii).toEqual(['5px', '0px', '5px', '0px']);
        expect(chip.metal).toBe(true);
        expect(chip.font).toContain('Sakana');
        expect(chip.shadow).toContain('rgba(255, 255, 255');
        expect(chip.animation).toBe('none');
        expect(chip.z).toBeLessThan(10);

        // the level badge sits where it sits on every card: no ACE offset any more
        for (const id of [three, aceStack]) {
          const level = await levelOf(page, id);
          expect(level.ace).toBeNull();
          const plain = level.cardH * 0.17 - 3;
          expect(Math.abs(level.bottom - (mobile ? Math.max(plain, 14) : plain))).toBeLessThan(0.6);
        }

        // the name banner: mobile only, along the top card's bottom edge
        const name = stackEl(page, three).getByTestId('stack-name');
        if (!mobile) {
          await expect(name).toBeHidden();
          continue;
        }
        await expect(name).toBeVisible();
        const banner = await bannerOf(page, three);
        expect(banner).toEqual({
          text: 'Guilmon',
          h: 13,
          w: banner.cardW,
          cardW: banner.cardW,
          gap: 0,
          z: 5,
          banners: 1,
        });
      }
      await page.mouse.move(1, 1);
      await page
        .getByTestId('battle-area')
        .screenshot({ path: `${SHOTS}/ace-chip-${size.tag}.png`, scale: 'css' });
    });
  });
}

test.describe('stack count, spectator', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a spectator sees the counts of both seats', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario('spectator'));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    await expectSeat(page, 0);
    await expectSeat(page, 1);
  });
});
