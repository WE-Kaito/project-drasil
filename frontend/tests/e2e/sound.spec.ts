import { expect, test, type Page } from '@playwright/test';
import { loggedIn, startGame, type DevGame } from './gameFixtures';

// Playwright never makes a sound: `sfx.ts` records each play in `__drasilSfx.played` instead.
const played = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { __drasilSfx?: { played: string[] } }).__drasilSfx?.played ?? [],
  );
const clearPlayed = (page: Page) =>
  page.evaluate(() => {
    const hook = (globalThis as unknown as { __drasilSfx?: { played: string[] } }).__drasilSfx;
    if (hook) hook.played.length = 0;
  });
const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a),
    action,
  );
const dev = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

const enableSfx = (page: Page) =>
  page.addInitScript(() => {
    // Only on the first load of the test: a later reload keeps what the test toggled.
    if (sessionStorage.getItem('sfx-seeded')) return;
    sessionStorage.setItem('sfx-seeded', '1');
    localStorage.setItem('drasil.sfxEnabled', 'true');
  });

test.describe('sound effects', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await loggedIn(page);
  });

  test('on by default (human 2026-10-29): nothing stored → the toggle is on and sounds play', async ({
    page,
  }) => {
    await startGame(page, 'own');
    const toggle = page.getByTestId('sfx-toggle');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('deck').click();
    await expect.poll(() => played(page)).toEqual(['draw-card']);
  });

  test('a stored "off" mutes from the start', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('drasil.sfxEnabled', 'false'));
    await startGame(page, 'own');
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('deck').click();
    await expect(page.getByTestId('deck-count')).toHaveText('39');
    expect(await played(page)).toEqual([]);
  });

  test('new game setup and the mulligan "keep" are silent; Rematch plays only the rematch sound', async ({
    page,
  }) => {
    await enableSfx(page);
    await startGame(page, 'own');
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'true');
    expect(await played(page)).toEqual([]);
    await page.getByRole('button', { name: 'Rematch' }).click();
    await page
      .getByRole('dialog', { name: 'Keep this hand?' })
      .getByRole('button', { name: 'Keep' })
      .click();
    await expect(page.getByTestId('phase')).toContainText('BREEDING');
    // The setup stays silent; the click sound (rule 6) is paused (human 2026-11-03); the restart
    // plays the rematch sound once (human 2026-11-07, ADR-063).
    expect(await played(page)).toEqual(['rematch']);
  });

  test('board interactions record the legacy sounds', async ({ page }) => {
    await enableSfx(page);
    await startGame(page, 'own');

    await page.getByTestId('deck').click();
    await expect.poll(() => played(page)).toEqual(['draw-card']);

    // hatch: draw sound, then the BREEDING automation's phase change
    await page.getByTestId('egg-deck').click();
    await expect(page.getByTestId('phase')).toContainText('MAIN');
    await expect.poll(() => played(page)).toEqual(['draw-card', 'draw-card', 'next-phase']);

    await clearPlayed(page);
    await page.getByRole('button', { name: 'Memory -2' }).click();
    await expect.poll(() => played(page)).toEqual(['memory-minus']);
    await page.getByRole('button', { name: 'Memory 2', exact: true }).click();
    await expect.poll(() => played(page)).toEqual(['memory-minus', 'memory-plus']);
    await page.getByRole('button', { name: 'Memory -2' }).click();
    await expect.poll(() => played(page)).toEqual(['memory-minus', 'memory-plus', 'memory-minus']);

    // a card into the battle area, suspend by double click, attack indicator
    const s = await dev(page);
    await clearPlayed(page);
    await send(page, {
      type: 'moveCard',
      seat: 0,
      uid: s.hand[0]!.uid,
      to: { kind: 'newStack' },
    });
    await expect.poll(() => played(page)).toEqual(['place-card']);
    const stack = page.getByTestId('battle-row').locator(':scope > [data-stack-id]').first();
    await clearPlayed(page);
    await stack.locator('[data-uid]').first().dblclick();
    await expect(stack).toHaveAttribute('data-suspended', 'true');
    await expect.poll(() => played(page)).toEqual(['suspend']);

    await clearPlayed(page);
    const top = (await dev(page)).battleArea[0]!.cards.at(-1)!.uid;
    await send(page, {
      type: 'addIndicator',
      seat: 0,
      fromCardId: top,
      toCardId: 'zone:1:security',
      kind: 'attack',
    });
    await expect.poll(() => played(page)).toEqual(['attack']);

    // pass the turn: pass-turn, then the solo opponent's steps (next phases, memory, pass)
    await clearPlayed(page);
    await page.getByTestId('phase').click();
    await expect
      .poll(async () => (await played(page)).filter((x) => x === 'pass-turn').length, {
        timeout: 5000,
      })
      .toBe(2);
    await expect(page.getByTestId('phase')).toHaveAttribute('data-state', 'mine');
    const sounds = await played(page);
    expect(sounds[0]).toBe('pass-turn');
    expect(sounds).toContain('next-phase');
    // the solo opponent leaves me 3 memory: a gain from my side
    expect(sounds).toContain('memory-plus');
  });

  test('choose mode (ADR-052): a batch from the trash dialog plays its sound once, no clicks', async ({
    page,
  }) => {
    await enableSfx(page);
    await startGame(page, 'own');
    const hand = (await dev(page)).hand.slice(0, 3).map((c) => c.uid);
    await send(page, {
      type: 'moveCards',
      seat: 0,
      uids: hand,
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
    await expect.poll(() => played(page)).toEqual(['trash-card']);
    await page.getByTestId('trash').click();
    await page.getByRole('button', { name: 'Move cards…' }).click();
    const bar = page.getByRole('toolbar', { name: 'Actions for the selected cards' });
    await page.getByRole('button', { name: 'Select All' }).click();
    await clearPlayed(page);
    await bar.getByRole('button', { name: 'To Hand' }).click();
    await expect(page.getByTestId('trash-count')).toHaveText('0');
    await page.waitForTimeout(100);
    expect(await played(page)).toEqual(['card-to-hand']);
  });

  test('mute silences and is remembered across reloads', async ({ page }) => {
    await enableSfx(page);
    await startGame(page, 'own');
    const toggle = page.getByTestId('sfx-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('deck').click();
    await expect(page.getByTestId('deck-count')).toHaveText('39');
    expect(await played(page)).toEqual([]);

    await page.reload();
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('sfx-toggle').click();
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'true');
  });

  // UI click sound paused (human 2026-11-03), see main.tsx.
  test.skip('app header toggle and the back button click', async ({ page }) => {
    await enableSfx(page);
    await page.goto('/decks');
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => played(page)).toEqual(['button-press-new']);
  });

  // UI click sound paused (human 2026-11-03), see main.tsx.
  test.skip('rule 6: buttons outside the board click, board controls do not', async ({ page }) => {
    await enableSfx(page);
    await startGame(page, 'own');
    expect(await played(page)).toEqual([]);

    // Board controls: only their action sound.
    await page.getByTestId('deck').click();
    await expect.poll(() => played(page)).toEqual(['draw-card']);
    await page.getByTestId('phase').click();
    await expect(page.getByTestId('phase')).toContainText('MAIN');
    await expect.poll(() => played(page)).toEqual(['draw-card', 'next-phase']);
    // A board context menu (portalled outside the board) is a board control too.
    await page.getByTestId('deck').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Shuffle Deck' }).click();
    await expect.poll(() => played(page)).toEqual(['draw-card', 'next-phase', 'shuffle-deck']);

    // Page bar: the deck dropdown and its option click; turning SFX off is silent, on clicks.
    await clearPlayed(page);
    await page.getByRole('combobox', { name: 'Deck' }).click();
    await expect.poll(() => played(page)).toEqual(['button-press-new']);
    await page.keyboard.press('Escape');
    await clearPlayed(page);
    await page.getByTestId('sfx-toggle').click();
    await expect(page.getByTestId('sfx-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect(await played(page)).toEqual([]);
    await page.getByTestId('sfx-toggle').click();
    await expect.poll(() => played(page)).toEqual(['button-press-new']);
  });

  // UI click sound paused (human 2026-11-03), see main.tsx.
  test.skip('rule 6 on the other pages: header, home tiles, own-sound buttons only once', async ({
    page,
  }) => {
    await enableSfx(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Decks' }).click();
    await expect(page).toHaveURL(/\/decks$/);
    await expect.poll(() => played(page)).toEqual(['button-press-new']);
    await clearPlayed(page);
    // Opening a deck plays its own sound (draw-card), no click on top.
    await page.getByRole('button', { name: 'Open Fixture Deck' }).click();
    await expect(page).toHaveURL(/\/decks\/d1$/);
    await expect.poll(() => played(page)).toEqual(['draw-card']);
  });

  test('opt-in real audio: files load and decode without errors', async ({ page }) => {
    await enableSfx(page);
    await page.addInitScript(() => {
      (globalThis as unknown as { __drasilSfxAudio: boolean }).__drasilSfxAudio = true;
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const loaded = page.waitForResponse((r) => r.url().endsWith('/sounds/draw-card.mp3'));
    await startGame(page, 'own');
    await page.getByTestId('deck').click();
    expect((await loaded).status()).toBe(200);
    // The decoded buffer plays: the context runs after the gesture.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const res = await fetch('/sounds/draw-card.mp3');
          const Ctor = (
            globalThis as unknown as {
              AudioContext: new () => {
                decodeAudioData(b: ArrayBuffer): Promise<{ duration: number }>;
              };
            }
          ).AudioContext;
          const ctx = new Ctor();
          const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
          return buffer.duration > 0;
        }),
      )
      .toBe(true);
    expect(errors).toEqual([]);
  });
});
