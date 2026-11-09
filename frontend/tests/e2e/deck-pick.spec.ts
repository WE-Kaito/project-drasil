import {
  STARTER_MATCHUPS,
  createInitialState,
  type Card,
  type DeckPickStatus,
  type StarterDeckId,
} from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { RPS_OPEN, installColyseusMock, seatInfo, type GameScenario } from './colyseusMock';
import { CARDS, SHOTS, loggedIn } from './gameFixtures';

/*
 * Starter Quick Play deck-pick stage (human 2026-11-07, ADR-066), before rock-paper-scissors. The
 * room is the adapter's DEV mock; the real room is covered by backend/tests/GameRoom.test.ts.
 * The signed-in fixture user ("Tamer", u1) plays seat 1, Amy seat 0.
 */

const GAME_ID = 'g-starter-1';
// ST-7 vs ST-8 (the list runs newest first, so not by index).
const [LEFT, RIGHT] = STARTER_MATCHUPS.find(([l]) => l === 'starter-gallantmon')! as readonly [
  StarterDeckId,
  StarterDeckId,
];

const OPEN: DeckPickStatus = {
  matchup: [LEFT, RIGHT],
  chosen: [null, null],
  ready: [false, false],
  reroll: [false, false],
  rerolled: false,
  resolved: null,
};

// ST-8 cards in blue, so the right deck has a primary colour of its own (ST-7 is red already).
const BLUE: Card[] = ['ST8-02', 'ST8-03', 'ST8-06', 'ST8-07', 'ST8-08', 'ST8-09'].map((id) => ({
  ...CARDS.find((c) => c.cardType === 'Digimon')!,
  uniqueCardNumber: id,
  cardNumber: id,
  name: `Card ${id}`,
  color: ['Blue'],
}));

function scenario(me: 'seat' | 'spectator', deckPick: DeckPickStatus = OPEN): GameScenario {
  return {
    gameId: GAME_ID,
    rps: RPS_OPEN,
    deckPick,
    snapshot: { seq: 0, state: createInitialState() },
    info: {
      gameId: GAME_ID,
      format: 'starter',
      spectators: me === 'spectator' ? 1 : 0,
      seats: [
        seatInfo('u-amy', 'Amy', 'elizamon', ''),
        me === 'seat'
          ? seatInfo('u1', 'Tamer', 'pteromon', '')
          : seatInfo('u-bob', 'Bob', 'pteromon', ''),
      ],
    },
  };
}

async function open(page: Page, me: 'seat' | 'spectator' = 'seat', status = OPEN) {
  await loggedIn(page);
  await page.route('**/api/cards', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([...CARDS, ...BLUE]),
    }),
  );
  await installColyseusMock(page, scenario(me, status));
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.getByTestId('deck-pick-stage')).toBeVisible();
}

const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

const played = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { __drasilSfx?: { played: string[] } }).__drasilSfx?.played ?? [],
  );

/** The mock room sends one deck-pick status. */
const roomPick = (page: Page, status: DeckPickStatus) =>
  page.evaluate((st) => {
    (
      globalThis as unknown as {
        __drasilGameRoom: { handlers: { onDeckPick(s: unknown): void } };
      }
    ).__drasilGameRoom.handlers.onDeckPick(st);
  }, status);

const card = (page: Page, slot: 0 | 1) => page.getByTestId(`deck-pick-card-${slot}`);
const readyButton = (page: Page) => page.getByTestId('deck-pick-ready');
const rerollButton = (page: Page) => page.getByTestId('deck-pick-reroll');

test.describe('deck-pick stage (ADR-066)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('renders headline, VS, the two decks, Ready / Reroll; no RPS, no board yet', async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByRole('heading', { name: 'Choose your deck' })).toHaveCSS(
      'font-family',
      /Pixel Digivolve/,
    );
    await expect(page.getByTestId('deck-pick-vs')).toHaveText('VS');
    await expect(page.getByTestId('deck-pick-vs')).toHaveCSS('text-shadow', /rgba?\(255, 168, 40/);
    await expect(card(page, 0)).toHaveAttribute('data-deck-id', LEFT);
    await expect(card(page, 1)).toHaveAttribute('data-deck-id', RIGHT);
    await expect(page.getByRole('article', { name: 'Gallantmon (ST-7)' })).toBeVisible();
    await expect(page.getByRole('article', { name: 'UlforceVeedramon (ST-8)' })).toBeVisible();
    // side by side, VS between
    const l = (await card(page, 0).boundingBox())!;
    const r = (await card(page, 1).boundingBox())!;
    const vs = (await page.getByTestId('deck-pick-vs').boundingBox())!;
    expect(l.x + l.width).toBeLessThanOrEqual(vs.x);
    expect(vs.x + vs.width).toBeLessThanOrEqual(r.x);
    await expect(readyButton(page)).toBeDisabled();
    await expect(rerollButton(page)).toHaveAccessibleName('Reroll (0/2)');
    await expect(page.getByTestId('rps-stage')).toHaveCount(0);
    await expect(page.getByTestId('game-board')).toHaveCount(0);
    // nothing chosen yet: both dimmed, no glow
    for (const slot of [0, 1] as const) {
      await expect(card(page, slot)).toHaveAttribute('data-dim', 'true');
      await expect(card(page, slot)).toHaveCSS('filter', 'brightness(0.85)');
    }
    // no status text under the headline (human 2026-11-07)
    await expect(page.getByTestId('deck-pick-status')).toHaveCount(0);
    await expect(page.getByTestId('deck-pick-stage').getByRole('status')).toHaveCount(0);
    // 48 px between the cards and the buttons, and between the two buttons
    const cards = (await page.getByTestId('deck-pick-cards').boundingBox())!;
    const ready = (await readyButton(page).boundingBox())!;
    const reroll = (await rerollButton(page).boundingBox())!;
    expect(Math.round(ready.y - (cards.y + cards.height))).toBe(48);
    expect(Math.round(reroll.x - (ready.x + ready.width))).toBe(48);
    // Ready green, Reroll yellow (filled like the end screen); disabled Ready dimmed
    await expect(readyButton(page)).toHaveCSS('background-image', /rgba\(52, 211, 153/);
    await expect(rerollButton(page)).toHaveCSS('background-image', /rgba\(252, 211, 77/);
    await expect(readyButton(page)).toHaveCSS('opacity', '0.5');
    await expect(rerollButton(page)).toHaveCSS('opacity', '1');
    await page.screenshot({ path: `${SHOTS}/deck-pick-open-1440.png` });
  });

  test('hover lifts, brightens and glows an enabled card; a press shrinks it; keyboard ring', async ({
    page,
  }) => {
    await open(page);
    await card(page, 1).hover();
    await expect(card(page, 1)).toHaveCSS('filter', 'brightness(0.97)');
    await expect(card(page, 1)).toHaveCSS('translate', '0px -3px');
    await expect(card(page, 1)).toHaveCSS('box-shadow', /rgba\(148, 224, 255, 0\.3\)/);
    await expect(card(page, 0)).toHaveCSS('filter', 'brightness(0.85)');
    await page.mouse.down();
    await expect(card(page, 1)).toHaveCSS('scale', '0.98');
    await page.mouse.up();
    // keyboard: a visible focus ring on the card button
    await page.mouse.move(0, 0);
    await page.getByTestId('deck-pick-choose-0').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('deck-pick-choose-0')).toHaveCSS('outline-style', 'solid');
  });

  test('reduced motion: hover brightens, but no lift and no press', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await card(page, 1).hover();
    await expect(card(page, 1)).toHaveCSS('filter', 'brightness(0.97)');
    await expect(card(page, 1)).toHaveCSS('translate', 'none');
    await page.mouse.down();
    await expect(card(page, 1)).toHaveCSS('scale', 'none');
    await page.mouse.up();
  });

  test('choose: sent to the room; the confirmed choice glows, the other dims; OPP tag live', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Choose Gallantmon (ST-7)' }).click();
    await expect.poll(() => sent(page)).toEqual([{ deckPick: { kind: 'choose', deckId: LEFT } }]);
    // no prediction: nothing lit before the room confirms
    await expect(card(page, 0)).toHaveAttribute('data-chosen', 'false');
    await roomPick(page, { ...OPEN, chosen: [null, LEFT] });
    await page.mouse.move(0, 0); // off the card: no hover state
    await expect(card(page, 0)).toHaveAttribute('data-chosen', 'true');
    await expect(card(page, 0)).toHaveAttribute('data-deck-color', 'red');
    await expect(card(page, 0)).toHaveCSS('filter', 'brightness(1)');
    await expect(card(page, 0)).toHaveCSS('box-shadow', /rgb\(255, 170, 176\)/);
    await expect(card(page, 1)).toHaveCSS('filter', 'brightness(0.85)');
    await expect(page.getByRole('button', { name: 'Choose Gallantmon (ST-7)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // the opponent logs in the other deck: OPP above it, none above mine
    await roomPick(page, { ...OPEN, chosen: [RIGHT, LEFT] });
    await expect(page.getByTestId('deck-pick-tags-1').getByTestId('deck-pick-opp')).toHaveText(
      'Opp',
    );
    await expect(page.getByTestId('deck-pick-tags-0').getByTestId('deck-pick-opp')).toHaveCount(0);
    // same style as the chat's sender label (bold, upper case, pink)
    const opp = page.getByTestId('deck-pick-opp');
    await expect(opp).toHaveCSS('text-transform', 'uppercase');
    await expect(opp).toHaveCSS('font-weight', '700');
    // ...and switches over to mine: both tags move live
    await roomPick(page, { ...OPEN, chosen: [LEFT, LEFT] });
    await expect(page.getByTestId('deck-pick-tags-0').getByTestId('deck-pick-opp')).toBeVisible();
    await expect(page.getByTestId('deck-pick-tags-1').getByTestId('deck-pick-opp')).toHaveCount(0);
    await roomPick(page, { ...OPEN, chosen: [RIGHT, LEFT] });

    // Ready locks
    await expect(readyButton(page)).toBeEnabled();
    await readyButton(page).click();
    await expect.poll(() => sent(page)).toContainEqual({ deckPick: { kind: 'ready' } });
    await roomPick(page, { ...OPEN, chosen: [RIGHT, LEFT], ready: [false, true] });
    await expect(readyButton(page)).toBeDisabled();
    await expect(readyButton(page)).toHaveText('Locked');
    await expect(
      page.getByRole('button', { name: 'Choose UlforceVeedramon (ST-8)' }),
    ).toBeDisabled();
    // locked: no hover or press effect any more
    await card(page, 0).hover();
    await expect(card(page, 0)).toHaveCSS('filter', 'brightness(1)');
    await expect(card(page, 0)).toHaveCSS('translate', 'none');
    await page.screenshot({ path: `${SHOTS}/deck-pick-chosen-1440.png` });
  });

  test('Reroll: a toggle with the vote counter; after the one reroll it is disabled', async ({
    page,
  }) => {
    await open(page);
    await rerollButton(page).click();
    await expect.poll(() => sent(page)).toEqual([{ deckPick: { kind: 'reroll' } }]);
    await roomPick(page, { ...OPEN, reroll: [false, true] });
    await expect(rerollButton(page)).toHaveAccessibleName('Reroll (1/2)');
    await expect(rerollButton(page)).toHaveAttribute('aria-pressed', 'true');
    await roomPick(page, { ...OPEN, reroll: [true, true] });
    await expect(rerollButton(page)).toHaveAccessibleName('Reroll (2/2)');
    // the room drew another matchup: votes reset, the button is spent
    const [l2, r2] = STARTER_MATCHUPS[3]!;
    await roomPick(page, { ...OPEN, matchup: [l2, r2], rerolled: true });
    await expect(card(page, 0)).toHaveAttribute('data-deck-id', l2);
    await expect(rerollButton(page)).toBeDisabled();
    await expect(rerollButton(page)).toHaveText('Rerolled');
    // spent: still yellow, dimmed
    await expect(rerollButton(page)).toHaveCSS('background-image', /rgba\(252, 211, 77/);
    await expect(rerollButton(page)).toHaveCSS('opacity', '0.5');
    await rerollButton(page).click({ force: true });
    expect((await sent(page)).filter((m) => JSON.stringify(m).includes('reroll'))).toHaveLength(1);
  });

  test('forced: the coin-flip sound, the assignment held ~2.5 s, then rock-paper-scissors', async ({
    page,
  }) => {
    await open(page);
    await roomPick(page, { ...OPEN, chosen: [LEFT, LEFT], ready: [true, true] });
    const t0 = Date.now();
    // both chose the left deck; the coin gave it to Amy (seat 0), so Tamer plays the right one
    await roomPick(page, {
      ...OPEN,
      chosen: [LEFT, LEFT],
      ready: [true, true],
      resolved: { decks: [LEFT, RIGHT], forced: true },
    });
    await expect.poll(() => played(page)).toContain('coin-flip');
    await expect(page.getByTestId('deck-pick-stage')).toHaveAttribute('data-forced', 'true');
    await expect(card(page, 1)).toHaveAttribute('data-chosen', 'true');
    await expect(card(page, 0)).toHaveAttribute('data-dim', 'true');
    await expect(page.getByTestId('deck-pick-tags-0').getByTestId('deck-pick-opp')).toBeVisible();
    await expect(readyButton(page)).toBeDisabled();
    await expect(rerollButton(page)).toBeDisabled();
    await page.screenshot({ path: `${SHOTS}/deck-pick-forced-1440.png` });
    await expect(page.getByTestId('rps-stage')).toBeVisible({ timeout: 4000 });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(2300);
    await expect(page.getByTestId('deck-pick-stage')).toHaveCount(0);
    expect((await played(page)).filter((id) => id === 'coin-flip')).toHaveLength(1);
  });

  test('not forced: straight to rock-paper-scissors, no sound', async ({ page }) => {
    await open(page);
    await roomPick(page, {
      ...OPEN,
      chosen: [RIGHT, LEFT],
      ready: [true, true],
      resolved: { decks: [RIGHT, LEFT], forced: false },
    });
    await expect(page.getByTestId('rps-stage')).toBeVisible({ timeout: 1000 });
    expect(await played(page)).not.toContain('coin-flip');
  });

  test('reload after a forced resolution: no hold, no sound', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(
      page,
      scenario('seat', {
        ...OPEN,
        chosen: [LEFT, LEFT],
        ready: [true, true],
        resolved: { decks: [LEFT, RIGHT], forced: true },
      }),
    );
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('rps-stage')).toBeVisible();
    await expect(page.getByTestId('deck-pick-stage')).toHaveCount(0);
    expect(await played(page)).not.toContain('coin-flip');
  });

  test('spectator: read-only, both choices with the seat names', async ({ page }) => {
    await open(page, 'spectator', { ...OPEN, chosen: [LEFT, RIGHT], ready: [true, false] });
    await expect(readyButton(page)).toHaveCount(0);
    await expect(rerollButton(page)).toHaveCount(0);
    await expect(page.getByTestId('deck-pick-tags-0').getByTestId('deck-pick-name-0')).toHaveText(
      'Amy',
    );
    await expect(page.getByTestId('deck-pick-tags-1').getByTestId('deck-pick-name-1')).toHaveText(
      'Bob',
    );
    await expect(page.getByRole('button', { name: 'Choose Gallantmon (ST-7)' })).toBeDisabled();
    // nothing is the spectator's own: no dimming
    await expect(card(page, 0)).toHaveCSS('filter', 'brightness(1)');
    // read-only: no hover effect
    await card(page, 0).hover();
    await expect(card(page, 0)).toHaveCSS('translate', 'none');
  });

  test('a standard game has no deck stage', async ({ page }) => {
    await loggedIn(page);
    const standard = scenario('seat');
    delete standard.deckPick;
    standard.info.format = 'standard';
    await installColyseusMock(page, standard);
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('rps-stage')).toBeVisible();
    await expect(page.getByTestId('deck-pick-stage')).toHaveCount(0);
  });

  for (const vp of [
    { width: 667, height: 375 },
    { width: 390, height: 844 },
  ]) {
    test(`phone ${vp.width}×${vp.height}: everything visible, no rotate screen, no horizontal scroll`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await open(page, 'seat', { ...OPEN, chosen: [RIGHT, LEFT], reroll: [true, false] });
      await expect(page.getByTestId('rotate-screen')).toHaveCount(0);
      const overflow = await page.evaluate<number>(
        'document.documentElement.scrollWidth - window.innerWidth',
      );
      expect(overflow).toBeLessThanOrEqual(0);
      for (const id of [
        'deck-pick-card-0',
        'deck-pick-card-1',
        'deck-pick-ready',
        'deck-pick-reroll',
      ]) {
        const box = (await page.getByTestId(id).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
        expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
      }
      await page.screenshot({ path: `${SHOTS}/deck-pick-${vp.width}x${vp.height}.png` });
    });
  }
});

test.describe('lobby (ADR-066)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a Starter search carries no deck', async ({ page }) => {
    await loggedIn(page);
    await installColyseusMock(page, null);
    await page.goto('/game');
    await page.getByRole('combobox', { name: 'Mode' }).click();
    await page
      .getByRole('listbox')
      .getByRole('option')
      .filter({ hasText: 'Starter Matchups' })
      .click();
    await page.getByRole('button', { name: 'Find Game' }).click();
    await expect(page.getByRole('button', { name: 'Cancel search' })).toBeVisible();
    const options = await page.evaluate(
      () =>
        (globalThis as unknown as { __drasilQueue: { options: unknown } }).__drasilQueue.options,
    );
    expect(options).toEqual({ format: 'starter' });
  });
});
