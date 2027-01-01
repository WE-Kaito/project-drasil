import { expect, test, type Page } from '@playwright/test';
import { loggedIn, startGame, type DevGame } from './gameFixtures';

/**
 * Stack sheen (human 2027-01-01): a card placed on top of a stack in the battle area or the
 * breeding area gets a very faint white shimmer, bottom to top, for 0.25 s (`stackSheen.ts`,
 * `.stack-sheen` in game.css). The element lives for a quarter of a second, so a page-side
 * observer records every one that appears. Page-side code goes in as strings (no DOM lib).
 */

type Win = { __drasilGame: DevGame & { relay: { commit: (a: unknown) => boolean } } };
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.sendAction(a), action);
/** The solo opponent (seat 1) only acts on the relay itself; dev hook. */
const commitOpp = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.relay.commit(a), action);

interface Player {
  deck: { uid: string }[];
  hand: { uid: string }[];
  eggDeck: { uid: string }[];
  battleArea: { id: string; cards: { uid: string }[] }[];
  breedingArea: { id: string; cards: { uid: string }[] } | null;
}
const player = (page: Page, seat: 0 | 1) =>
  page.evaluate((n) => {
    const s = (globalThis as unknown as Win).__drasilGame.getState() as unknown as {
      game: { players: Player[] };
    };
    return s.game.players[n]!;
  }, seat);

interface Sheen {
  uid: string;
  box: boolean;
  name: string;
  duration: string;
  image: string;
  from: string;
  events: string;
}
const watch = (page: Page) =>
  page.evaluate(`(() => {
    window.__sheens = [];
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes) {
          if (!(n instanceof HTMLElement) || !n.classList.contains('stack-sheen')) continue;
          const cs = getComputedStyle(n);
          window.__sheens.push({
            // the card image in the same box (own and opponent cards alike)
            uid: n.parentElement.querySelector(':scope > img[data-card-uid]')?.dataset.cardUid,
            box: n.parentElement.classList.contains('stack-card'),
            name: cs.animationName,
            duration: cs.animationDuration,
            image: cs.backgroundImage,
            from: cs.backgroundPositionY,
            events: cs.pointerEvents,
          });
        }
    }).observe(document.body, { childList: true, subtree: true });
  })()`);
const sheens = (page: Page) => page.evaluate<Sheen[]>('window.__sheens');
const onTop = (stackId: string) => ({ kind: 'stack', stackId, position: 'top' });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loggedIn(page);
});

test('a card placed on top of a stack shimmers once for 0.25 s; a new stack does not', async ({
  page,
}) => {
  await startGame(page, 'own');
  await watch(page);
  const deck = (await player(page, 0)).deck;

  // a card played to the battle area: a new stack, nothing under it
  await send(page, { type: 'moveCard', seat: 0, uid: deck[0]!.uid, to: { kind: 'newStack' } });
  await expect(page.getByTestId('board-stack')).toHaveCount(1);
  await page.waitForTimeout(400);
  expect(await sheens(page)).toEqual([]);

  // a card on top of it: the shimmer on that card's own box
  const stackId = (await player(page, 0)).battleArea[0]!.id;
  await send(page, { type: 'moveCard', seat: 0, uid: deck[1]!.uid, to: onTop(stackId) });
  await expect.poll(() => sheens(page)).toHaveLength(1);
  const [sheen] = await sheens(page);
  expect(sheen).toMatchObject({
    uid: deck[1]!.uid,
    box: true,
    name: 'stack-sheen',
    duration: '0.25s',
    events: 'none',
  });
  // very faint white, and it starts below the card (the band moves up)
  expect(sheen!.image).toContain('rgba(255, 255, 255, 0.3)');
  expect(sheen!.from).toBe('0%');
  // gone when the animation is over
  await expect(page.getByTestId('stack-sheen')).toHaveCount(0);

  // a card pushed under the stack: nothing; the next one on top: again
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: deck[2]!.uid,
    to: { kind: 'stack', stackId, position: 'bottom' },
  });
  await expect(page.locator(`[data-stack-id="${stackId}"]`)).toHaveAttribute('data-count', '3');
  await page.waitForTimeout(400);
  expect(await sheens(page)).toHaveLength(1);
  await send(page, { type: 'moveCard', seat: 0, uid: deck[3]!.uid, to: onTop(stackId) });
  await expect
    .poll(async () => (await sheens(page)).map((s) => s.uid))
    .toEqual([deck[1]!.uid, deck[3]!.uid]);
});

test('the breeding area and the opponent stacks shimmer as well', async ({ page }) => {
  await startGame(page, 'own');
  await watch(page);
  const me = await player(page, 0);

  // a hatched egg alone does not; the card placed on it does
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: me.eggDeck[0]!.uid,
    to: { kind: 'breeding' },
  });
  await expect.poll(async () => (await player(page, 0)).breedingArea?.cards.length).toBe(1);
  await page.waitForTimeout(700); // the hatch flight
  expect(await sheens(page)).toEqual([]);
  const breeding = (await player(page, 0)).breedingArea!.id;
  await send(page, { type: 'moveCard', seat: 0, uid: me.deck[0]!.uid, to: onTop(breeding) });
  await expect.poll(async () => (await sheens(page)).map((s) => s.uid)).toEqual([me.deck[0]!.uid]);

  // the opponent's stack
  const them = await player(page, 1);
  await commitOpp(page, {
    type: 'moveCard',
    seat: 1,
    uid: them.hand[0]!.uid,
    to: { kind: 'newStack' },
    faceUp: true,
  });
  // (the solo opponent may start with a stack of its own)
  await expect
    .poll(async () => (await player(page, 1)).battleArea.length)
    .toBe(them.battleArea.length + 1);
  const oppStack = (await player(page, 1)).battleArea.find((stack) =>
    stack.cards.some((card) => card.uid === them.hand[0]!.uid),
  )!.id;
  await commitOpp(page, {
    type: 'moveCard',
    seat: 1,
    uid: them.hand[1]!.uid,
    to: onTop(oppStack),
    faceUp: true,
  });
  await expect
    .poll(async () => (await sheens(page)).map((s) => s.uid))
    .toEqual([me.deck[0]!.uid, them.hand[1]!.uid]);
  expect((await sheens(page)).every((s) => s.box)).toBe(true);
});

test('no shimmer under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startGame(page, 'own');
  await watch(page);
  const deck = (await player(page, 0)).deck;
  await send(page, { type: 'moveCard', seat: 0, uid: deck[0]!.uid, to: { kind: 'newStack' } });
  const stackId = (await player(page, 0)).battleArea[0]!.id;
  await send(page, { type: 'moveCard', seat: 0, uid: deck[1]!.uid, to: onTop(stackId) });
  await expect(page.locator(`[data-stack-id="${stackId}"]`)).toHaveAttribute('data-count', '2');
  await page.waitForTimeout(400);
  expect(await sheens(page)).toEqual([]);
});
