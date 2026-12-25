import { applyAction, indexCards, resolveCard, type GameState } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import {
  CARDS,
  DISCORD_AVATAR_URL,
  FIXTURE_DECK,
  SHOTS,
  loggedIn,
  startGame,
  type DevGame,
} from './gameFixtures';

/*
 * Game end and rematch (human 2026-11-07, ADR-063): the finishing blow on the empty security
 * ("GAME" marker), the end screen (fireball, headline, Leave / Rematch? / Close), Surrender, and
 * the online parts through the adapter's DEV mock (defender dialog, static end state from a
 * snapshot, rematch votes).
 */

type Game = DevGame;

const game = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: Game }).__drasilGame.getState());
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: Game }).__drasilGame.sendAction(a),
    action,
  );
const played = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { __drasilSfx?: { played: string[] } }).__drasilSfx?.played ?? [],
  );

/** The end screen's avatars stand 280 px apart, inner edge to inner edge (human 2026-11-07). */
async function expectAvatarGap(page: Page) {
  const left = (await page.getByTestId('game-end-avatar-left').boundingBox())!;
  const right = (await page.getByTestId('game-end-avatar-right').boundingBox())!;
  expect(Math.abs(right.x - (left.x + left.width) - 280)).toBeLessThanOrEqual(1);
}

const oppSecurityCell = (page: Page) => page.locator('[data-opp-cell="security"]');

test.describe('game end in /playground', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('finishing blow → GAME marker → win screen → Rematch; Surrender → Game Over; Close keeps the board playable', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('drasil.sfxEnabled', 'true'));
    await loggedIn(page);
    await startGame(page, 'own');
    const hand = (await game(page)).hand;
    await send(page, { type: 'moveCard', seat: 0, uid: hand[0]!.uid, to: { kind: 'newStack' } });
    await expect(page.getByTestId('board-stack')).toHaveCount(1);

    // The solo opponent starts without security (human 2026-11-07, #60).
    await expect(page.getByTestId('opp-security-count')).toHaveText('0');
    const marker = page.getByTestId('finishing-marker');
    // Hidden outside the attack targeting mode.
    await expect(marker).toBeHidden();
    await page.locator(`[data-uid="${hand[0]!.uid}"]`).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Attack…' }).click();
    await expect(marker).toBeVisible();
    await expect(marker).toHaveText('GAME');
    // Just the letters (follow-up 2026-11-07): no chip, the rose glow on the outline.
    await expect(marker).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(marker).toHaveCSS('border-top-width', '0px');
    await expect(marker).not.toHaveCSS('text-shadow', 'none');
    await expect(marker).toHaveCSS('font-family', /Pixel Digivolve/);
    // Centred on the zone.
    const cell = (await oppSecurityCell(page).boundingBox())!;
    const m = (await marker.boundingBox())!;
    expect(Math.abs(m.x + m.width / 2 - (cell.x + cell.width / 2))).toBeLessThanOrEqual(3);
    expect(Math.abs(m.y + m.height / 2 - (cell.y + cell.height / 2))).toBeLessThanOrEqual(3);
    await page.screenshot({ path: `${SHOTS}/finishing-marker-1440.png` });

    // The blow: indicator + finishingBlow, the solo opponent admits at once → you win.
    await oppSecurityCell(page).click();
    const end = page.getByTestId('game-end');
    await expect(end).toBeVisible();
    const ball = page.getByTestId('game-end-fireball');
    await expect(ball).toBeVisible();
    expect((await ball.boundingBox())!.height).toBeGreaterThanOrEqual(64);
    await expect(end).toHaveAttribute('data-stage', 'done', { timeout: 5000 });
    await expect(page.getByTestId('game-end-headline')).toHaveText('You win!');
    await expect(page.getByTestId('game-end-avatar-right')).toHaveAttribute('data-lost', 'true');
    // 64×64 avatars, the loser at 50 % brightness; 48 px between the buttons.
    // 280 px between the avatars (human 2026-11-07).
    await expectAvatarGap(page);
    for (const side of ['left', 'right']) {
      const box = (await page.getByTestId(`game-end-avatar-${side}`).boundingBox())!;
      expect([box.width, box.height]).toEqual([64, 64]);
    }
    await expect(page.getByTestId('game-end-avatar-right')).toHaveCSS('filter', 'brightness(0.5)');
    const leave = (await page.getByTestId('game-end-leave').boundingBox())!;
    const again = (await end.getByRole('button', { name: 'Rematch' }).boundingBox())!;
    expect(Math.round(again.x - (leave.x + leave.width))).toBe(48);
    await expect(page.getByTestId('game-end-avatar-left')).toHaveAttribute('data-lost', 'false');
    const kinds = (await game(page)).log.map((l) => l.entry.kind);
    expect(kinds).toEqual(expect.arrayContaining(['indicator', 'finishingBlow', 'admitDefeat']));
    await page.screenshot({ path: `${SHOTS}/game-end-win-1440.png` });

    // Rematch? restarts with the selected deck: fresh game, mulligan again, the rematch sound.
    await end.getByRole('button', { name: 'Rematch' }).click();
    await expect(end).toHaveCount(0);
    const keep = page.getByRole('dialog', { name: 'Keep this hand?' });
    await expect(keep).toBeVisible();
    await expect.poll(() => played(page)).toContain('rematch');
    await keep.getByRole('button', { name: 'Keep' }).click();
    await expect(page.getByTestId('opp-security-count')).toHaveText('0');

    // Surrender → Game Over (no fireball wait needed for the headline at the end). /playground has no
    // Surrender button (human 2026-11-15), so the action goes in directly.
    await expect(page.getByRole('button', { name: 'Surrender' })).toHaveCount(0);
    await send(page, { type: 'surrender', seat: 0 });
    await expect(end).toHaveAttribute('data-stage', 'done', { timeout: 5000 });
    await expect(page.getByTestId('game-end-headline')).toHaveText('Game Over');
    await expect(page.getByTestId('game-end-avatar-left')).toHaveAttribute('data-lost', 'true');
    // Surrender is gone once the game has a result.
    await expect(page.getByRole('button', { name: 'Surrender' })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/game-end-lose-1440.png` });

    // Close: the overlay goes, the board stays playable.
    await end.getByRole('button', { name: 'Close' }).click();
    await expect(end).toHaveCount(0);
    const before = (await game(page)).hand.length;
    await page.getByTestId('deck').click();
    await expect.poll(async () => (await game(page)).hand.length).toBe(before + 1);
    await expect(end).toHaveCount(0);
  });

  test('after a result: no GAME marker, a plain attack, no end screen again; back after Rematch', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await startGame(page, 'own');
    const attack = async (uid: string) => {
      await page.locator(`[data-uid="${uid}"]`).first().click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Attack…' }).click();
    };
    const marker = page.getByTestId('finishing-marker');
    const end = page.getByTestId('game-end');
    const first = (await game(page)).hand[0]!.uid;
    await send(page, { type: 'moveCard', seat: 0, uid: first, to: { kind: 'newStack' } });
    await attack(first);
    await expect(marker).toBeVisible();
    await oppSecurityCell(page).click();
    await expect(end).toHaveAttribute('data-stage', 'done');
    await end.getByRole('button', { name: 'Close' }).click();
    await expect(end).toHaveCount(0);

    // The game has a result: attacking the empty security is a plain attack.
    await attack(first);
    await expect(page.getByTestId('targeting-chip')).toBeVisible();
    await expect(page.locator('[data-opp-cell="security"]')).toHaveAttribute(
      'data-target-id',
      'zone:1:security',
    );
    await expect(marker).toHaveCount(0);
    await oppSecurityCell(page).click();
    // The attack arrow is drawn (the earlier one may still be fading out).
    await expect
      .poll(async () => (await game(page)).log.filter((l) => l.entry.kind === 'indicator').length)
      .toBe(2);
    await expect(page.getByTestId('indicator-path').first()).toBeVisible();
    await page.waitForTimeout(300);
    await expect(end).toHaveCount(0);
    const kinds = (await game(page)).log.map((l) => l.entry.kind);
    expect(kinds.filter((k) => k === 'finishingBlow')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'admitDefeat')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'indicator')).toHaveLength(2);

    // Rematch: a fresh game without a result, the marker is back.
    await page.getByRole('navigation', { name: 'Page' }).getByTestId('rematch-button').click();
    await page
      .getByRole('dialog', { name: 'Keep this hand?' })
      .getByRole('button', { name: 'Keep' })
      .click();
    const again = (await game(page)).hand[0]!.uid;
    await send(page, { type: 'moveCard', seat: 0, uid: again, to: { kind: 'newStack' } });
    await attack(again);
    await expect(marker).toBeVisible();
  });

  test('reduced motion: the end state at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await startGame(page, 'own');
    await send(page, { type: 'surrender', seat: 0 }); // /playground: no Surrender button
    const end = page.getByTestId('game-end');
    await expect(end).toHaveAttribute('data-stage', 'done');
    await expect(page.getByTestId('game-end-fireball')).toHaveCount(0);
  });
});

test.describe('game end in /playground, compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('the avatars stand 280 px apart', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loggedIn(page);
    await startGame(page, 'own');
    // Compact: the page bar hides behind its tab; the surrender goes straight to the relay.
    await send(page, { type: 'surrender', seat: 0 });
    await expect(page.getByTestId('game-end')).toHaveAttribute('data-stage', 'done');
    await expectAvatarGap(page);
    await page.screenshot({ path: `${SHOTS}/game-end-compact-667.png` });
  });
});

// ---------------------------------------------------------------------------------- online

const GAME_ID = 'g-end-1';
const main = [...FIXTURE_DECK.main];
const egg = [...FIXTURE_DECK.egg];
const index = indexCards(CARDS);
const ctx = { catalog: (id: string) => resolveCard(index, id) };

/** Seat 0 = Amy, seat 1 = the signed-in "Tamer"; the game runs (boot stage 3), Amy's turn. */
function running(result: GameState['result'] = null): GameState {
  let s = startedGame(main, egg, main, egg, 0);
  for (const a of [{ type: 'setBootStage', seat: 0, stage: 3 }] as const)
    s = applyAction(s, a, ctx).state;
  return { ...s, result };
}

function scenario(state: GameState, discord: [string | null, string | null] = [null, null]) {
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: { seq: 9, state },
    info: {
      gameId: GAME_ID,
      format: 'standard' as const,
      spectators: 0,
      seats: [
        {
          ...seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck", undefined, discord[0]),
          mulliganDecided: true,
        },
        {
          ...seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck', undefined, discord[1]),
          mulliganDecided: true,
        },
      ] as [ReturnType<typeof seatInfo>, ReturnType<typeof seatInfo>],
    },
  };
}

type Handlers = Record<string, (payload: unknown) => void>;
const room = (page: Page, handler: string, payload: unknown) =>
  page.evaluate(
    ({ handler, payload }) =>
      (globalThis as unknown as { __drasilGameRoom: { handlers: Handlers } }).__drasilGameRoom
        .handlers[handler]!(payload),
    { handler, payload },
  );
const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

test.describe('game end online', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the defender's dialog: No objects, Yes admits → Game Over; rematch votes", async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario(running()));
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('game-players')).toHaveText('Tamer vs Amy');
    await expect(page.getByRole('button', { name: 'Surrender' })).toBeVisible();

    // Amy attacks the empty security: the dialog opens from the live action.
    await room(page, 'onAction', { type: 'finishingBlow', seat: 0, seq: 10 });
    const dialog = page.getByTestId('finishing-blow-dialog');
    await expect(dialog).toContainText(
      'Your opponent is attempting a finishing blow. Admit defeat?',
    );
    const no = (await dialog.getByRole('button', { name: 'No' }).boundingBox())!;
    const yes = (await dialog.getByRole('button', { name: 'Yes' }).boundingBox())!;
    expect(Math.round(yes.x - (no.x + no.width))).toBe(48);
    await page.screenshot({ path: `${SHOTS}/finishing-blow-dialog-1440.png` });
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => sent(page))
      .toContainEqual({ action: { type: 'objectFinishingBlow', seat: 1 } });

    await room(page, 'onAction', { type: 'finishingBlow', seat: 0, seq: 11 });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Yes' }).click();
    await expect
      .poll(() => sent(page))
      .toContainEqual({ action: { type: 'admitDefeat', seat: 1 } });
    await room(page, 'onAction', { type: 'admitDefeat', seat: 1, seq: 12 });
    const end = page.getByTestId('game-end');
    await expect(end).toHaveAttribute('data-stage', 'done', { timeout: 5000 });
    await expect(page.getByTestId('game-end-headline')).toHaveText('Game Over');
    await expect(page.getByTestId('game-end-avatar-left')).toHaveAttribute('data-lost', 'true');

    // Rematch? votes (header and end screen share the state): own vote, counter from the room.
    const voteButton = end.getByRole('button', { name: /Rematch/ });
    await expect(voteButton).toHaveAccessibleName('Rematch (0/2)');
    await voteButton.click();
    await expect.poll(() => sent(page)).toContainEqual({ rematch: true });
    await room(page, 'onRematch', { votes: [false, true] });
    await expect(voteButton).toHaveAccessibleName('Rematch (1/2)');
    await expect(voteButton).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('navigation', { name: 'Page' }).getByTestId('rematch-button'),
    ).toHaveAccessibleName('Rematch (1/2)');

    // The opponent leaves: Rematch? is disabled.
    const info = scenario(running()).info;
    info.seats[0] = { ...info.seats[0], connected: false };
    await room(page, 'onInfo', info);
    await expect(voteButton).toBeDisabled();
  });

  test('a snapshot with a result shows the static end state; Close stays closed', async ({
    page,
  }) => {
    await loggedIn(page);
    await installColyseusMock(page, scenario(running({ winner: 1, reason: 'surrendered' })));
    await page.goto(`/game/${GAME_ID}`);
    const end = page.getByTestId('game-end');
    await expect(end).toHaveAttribute('data-stage', 'done');
    await expect(page.getByTestId('game-end-fireball')).toHaveCount(0);
    await expect(page.getByTestId('game-end-headline')).toHaveText('You win!');
    await expect(page.getByRole('button', { name: 'Surrender' })).toHaveCount(0);
    await end.getByRole('button', { name: 'Close' }).click();
    await expect(end).toHaveCount(0);
    // A resync snapshot of the same result does not reopen it.
    await room(page, 'onSnapshot', {
      seq: 13,
      state: running({ winner: 1, reason: 'surrendered' }),
    });
    await page.waitForTimeout(200);
    await expect(end).toHaveCount(0);
  });

  test('"Attack…" only during the own turn', async ({ page }) => {
    await loggedIn(page);
    // Amy's turn (seat 0); Tamer (seat 1) has a battle-area stack.
    let s: GameState = { ...running(), phase: 'MAIN' };
    const uid = s.players[1].hand[0]!.uid;
    s = applyAction(s, { type: 'moveCard', seat: 1, uid, to: { kind: 'newStack' } }, ctx).state;
    await installColyseusMock(page, scenario(s));
    await page.goto(`/game/${GAME_ID}`);
    await page.locator(`[data-uid="${uid}"]`).first().click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Use effect on…' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Attack…' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Amy passes: Tamer's turn.
    await room(page, 'onAction', { type: 'setMemory', seat: 0, value: -1, seq: 10 });
    await room(page, 'onAction', { type: 'nextPhase', seat: 0, seq: 11 });
    await expect.poll(async () => (await game(page)).phase).toBe('UNSUSPEND');
    await page.locator(`[data-uid="${uid}"]`).first().click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Attack…' })).toBeVisible();
  });
});

// ------------------------------------------------------------- Discord avatar (ADR-065, #103)

/** An end-screen avatar shows the round Discord image with the 5 px ring, never mirrored. */
async function expectRoundEnd(page: Page, side: 'left' | 'right', url: string, name: string) {
  const img = page.getByTestId(`game-end-avatar-${side}`).locator('img');
  await expect(img).toHaveAttribute('src', url);
  await expect(img).toHaveAttribute('alt', name);
  await expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(img).toHaveCSS('scale', 'none');
  await expect(img).toHaveCSS('transform', 'none');
  await expect(img).toHaveCSS('border-top-width', '5px');
  const b = (await img.boundingBox())!;
  expect(b.width).toBe(64);
  expect(b.height).toBe(64);
  const radius = await img.evaluate((el) =>
    parseFloat(
      (
        globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
      ).getComputedStyle(el).borderTopLeftRadius,
    ),
  );
  expect(radius).toBeGreaterThanOrEqual(32);
}

test.describe('game end with the Discord avatar', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('/playground: the own Discord avatar on the end screen; fireball and pixel explosion still play', async ({
    page,
  }) => {
    await loggedIn(page, {
      useDiscordAvatar: true,
      discordAvatarUnlocked: true,
      discordAvatarUrl: DISCORD_AVATAR_URL,
    });
    await startGame(page, 'own');
    // The fireball and the 400 ms burst are in the DOM only for their stage: an observer records
    // them, a polling assertion can fall between two stages (page-side: the specs have no DOM lib).
    await page.evaluate(`(() => {
      const seen = (globalThis.__endSeen = { fireball: false, burst: false });
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="game-end-fireball"]')) seen.fireball = true;
        if (document.querySelector('[data-testid="game-end-avatar-left"] .pixel-burst')) seen.burst = true;
      }).observe(document.body, { childList: true, subtree: true });
    })()`);
    await send(page, { type: 'surrender', seat: 0 }); // /playground: no Surrender button
    // the opponent (right) wins: the fireball flies to the own round avatar, which bursts
    await expect
      .poll(() => page.evaluate<{ fireball: boolean; burst: boolean }>('globalThis.__endSeen'))
      .toEqual({ fireball: true, burst: true });
    await expect(page.getByTestId('game-end')).toHaveAttribute('data-stage', 'done');
    await expect(page.getByTestId('game-end-avatar-left')).toHaveAttribute('data-lost', 'true');
    await expectRoundEnd(page, 'left', DISCORD_AVATAR_URL, 'Tamer');
    // the solo opponent keeps its sprite
    await expect(page.getByTestId('game-end-avatar-right').locator('img')).toHaveAttribute(
      'src',
      '/avatars/elizamon.png',
    );
    await expectAvatarGap(page);
    await page.screenshot({ path: `${SHOTS}/game-end-discord-avatar-1440.png` });
  });

  test('online: seats with discordAvatarUrl show it on the end screen', async ({ page }) => {
    await loggedIn(page);
    const amyUrl = 'https://cdn.discordapp.com/avatars/2/amy.png?size=128';
    await installColyseusMock(
      page,
      scenario(running({ winner: 1, reason: 'surrendered' }), [amyUrl, DISCORD_AVATAR_URL]),
    );
    await page.goto(`/game/${GAME_ID}`);
    await expect(page.getByTestId('game-end')).toHaveAttribute('data-stage', 'done');
    await expectRoundEnd(page, 'left', DISCORD_AVATAR_URL, 'Tamer');
    await expectRoundEnd(page, 'right', amyUrl, 'Amy');
    await expectAvatarGap(page);
  });
});
