import {
  applyAction,
  indexCards,
  redactForSpectator,
  resolveCard,
  type GameState,
} from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import { CARDS, FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';

/*
 * "Look at top card" online (human 2026-11-12, divergence #125, ADR-085), through the adapter's
 * DEV mock: the own look is sent to the room (`sendPilePeek`, open with the top uid / close); the
 * room's `PilePeekStatus` shows another seat's look face down — the opponent's sleeve one card
 * height + 5 px below their pile (towards the middle line), never a card identity; spectators see
 * both seats' looks. A look the room still holds for the own seat while this client has none is
 * closed.
 */

const GAME_ID = 'g-peek-1';
const main = [...FIXTURE_DECK.main];
const egg = [...FIXTURE_DECK.egg];
const index = indexCards(CARDS);
const ctx = { catalog: (id: string) => resolveCard(index, id) };

/** Boot stage 3 (the game runs); seat 0 Amy, seat 1 the signed-in "Tamer" unless spectating. */
function running(): GameState {
  return applyAction(
    startedGame(main, egg, main, egg, 0),
    { type: 'setBootStage', seat: 0, stage: 3 },
    ctx,
  ).state;
}

function scenario(spectating = false) {
  const state = running();
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: { seq: 9, state: spectating ? redactForSpectator(state, ctx) : state },
    info: {
      gameId: GAME_ID,
      format: 'standard' as const,
      spectators: spectating ? 1 : 0,
      seats: [
        { ...seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"), mulliganDecided: true },
        spectating
          ? { ...seatInfo('u-bob', 'Bob', 'gabumon', "Bob's deck"), mulliganDecided: true }
          : { ...seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'), mulliganDecided: true },
      ] as [ReturnType<typeof seatInfo>, ReturnType<typeof seatInfo>],
    },
  };
}

type Flags = { deck: boolean; eggDeck: boolean };
const NONE: Flags = { deck: false, eggDeck: false };

const status = (page: Page, seats: [Flags, Flags]) =>
  page.evaluate(
    (seats) =>
      (
        globalThis as unknown as {
          __drasilGameRoom: { handlers: Record<string, (p: unknown) => void> };
        }
      ).__drasilGameRoom.handlers.onPilePeek!({ seats }),
    seats,
  );
const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

async function openGame(page: Page, spectating = false) {
  await loggedIn(page);
  await installColyseusMock(page, scenario(spectating));
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.getByTestId('game-players')).toBeVisible();
}

async function settled(page: Page, testId: string) {
  const el = page.getByTestId(testId);
  await expect(el).toBeVisible();
  await expect.poll(() => el.evaluate((e) => e.getAnimations().length)).toBe(0);
  return (await el.boundingBox())!;
}

test.describe('online look', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('the own look is sent to the room: open with the top card, close', async ({ page }) => {
    await openGame(page);
    const top = running().players[1].deck[0]!;
    await page.getByTestId('deck').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Look at top card' }).click();
    await expect(page.getByTestId('deck-peek')).toHaveAttribute('data-uid', top.uid);
    await expect
      .poll(() => sent(page))
      .toContainEqual({ pilePeek: { pile: 'deck', open: true, uid: top.uid } });
    await page.getByTestId('deck').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Stop looking' }).click();
    await expect.poll(() => sent(page)).toContainEqual({ pilePeek: { pile: 'deck', open: false } });
  });

  test("the opponent's look: their sleeve, face down, below their piles; gone when it ends", async ({
    page,
  }) => {
    await openGame(page);
    await status(page, [{ deck: true, eggDeck: true }, NONE]);
    const deckPeek = page.getByTestId('opp-deck-peek');
    const eggPeek = page.getByTestId('opp-eggDeck-peek');
    await expect(deckPeek).toBeVisible();
    await expect(eggPeek).toBeVisible();
    // a sleeve only: no card identity, not a board card
    await expect(deckPeek).toHaveAttribute('src', /sleeve|card-back/);
    for (const el of [deckPeek, eggPeek]) {
      await expect(el).not.toHaveAttribute('data-uid');
      await expect(el).not.toHaveAttribute('data-card-id');
    }
    // mirrored: one card height + 5 px below the opponent's pile, same column
    const pile = (await page.getByTestId('opp-deck').boundingBox())!;
    const box = await settled(page, 'opp-deck-peek');
    expect(Math.abs(box.x - pile.x)).toBeLessThan(2);
    expect(Math.abs(box.height - pile.height)).toBeLessThan(2);
    expect(Math.abs(box.y - (pile.y + pile.height) - 5)).toBeLessThan(2);
    const eggPile = (await page.getByTestId('opp-eggDeck').boundingBox())!;
    const eggBox = await settled(page, 'opp-eggDeck-peek');
    expect(Math.abs(eggBox.x - eggPile.x)).toBeLessThan(2);
    expect(Math.abs(eggBox.y - (eggPile.y + eggPile.height) - 5)).toBeLessThan(2);
    // the own half shows nothing for it
    await expect(page.getByTestId('deck-peek')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/pile-peek-opponent-1920.png` });

    await status(page, [{ deck: false, eggDeck: true }, NONE]);
    await expect(deckPeek).toHaveCount(0);
    await expect(eggPeek).toBeVisible();
    await status(page, [NONE, NONE]);
    await expect(eggPeek).toHaveCount(0);
  });

  test('a look the room still holds for the own seat (reload) is closed', async ({ page }) => {
    await openGame(page);
    await status(page, [NONE, { deck: true, eggDeck: false }]);
    await expect.poll(() => sent(page)).toContainEqual({ pilePeek: { pile: 'deck', open: false } });
    // never shown as the opponent's
    await expect(page.getByTestId('opp-deck-peek')).toHaveCount(0);
  });

  test("spectators see both seats' looks face down", async ({ page }) => {
    await openGame(page, true);
    await status(page, [
      { deck: true, eggDeck: false },
      { deck: false, eggDeck: true },
    ]);
    // seat 0 at the bottom (own orientation): above its pile
    const spec = await settled(page, 'spec-deck-peek');
    const pile = (await page.getByTestId('spec-deck').boundingBox())!;
    expect(Math.abs(spec.x - pile.x)).toBeLessThan(2);
    expect(Math.abs(pile.y - (spec.y + spec.height) - 5)).toBeLessThan(2);
    await expect(page.getByTestId('opp-eggDeck-peek')).toBeVisible();
    await expect(page.getByTestId('spec-eggDeck-peek')).toHaveCount(0);
    await expect(page.getByTestId('opp-deck-peek')).toHaveCount(0);
  });
});

test("compact 667×375: the opponent's looks lie in their battle area's top-right corner (#135)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openGame(page);
  await status(page, [{ deck: true, eggDeck: true }, NONE]);
  const egg = await settled(page, 'opp-eggDeck-peek');
  const deck = await settled(page, 'opp-deck-peek');
  const battle = (await page.locator('[data-opp-cell="battle"]').boundingBox())!;
  // inside the (projected) battle area, near its top-right corner, next to their piles (the
  // columns swapped, human 2026-11-15, #135); deck left of egg deck like the piles
  const battleRight = battle.x + battle.width;
  expect(egg.x + egg.width).toBeLessThanOrEqual(battleRight + 2);
  expect(battleRight - (egg.x + egg.width)).toBeLessThan(20);
  expect(egg.y - battle.y).toBeGreaterThanOrEqual(-2);
  expect(egg.y - battle.y).toBeLessThan(20);
  expect(egg.x).toBeGreaterThan(deck.x + deck.width - 2);
});
