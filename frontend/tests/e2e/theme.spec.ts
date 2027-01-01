import { expect, test, type Locator, type Page } from '@playwright/test';
import { STARTER_MATCHUPS, createInitialState, type DeckPickStatus } from '@drasil/shared';
import {
  RPS_DECIDED,
  RPS_OPEN,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import { FIXTURE_DECK, SHOTS, deckButton, loggedIn, startGame } from './gameFixtures';
import { installLobbyMock, lobbyStatus } from './lobbyMock';

/*
 * Themes (human 2027-01-01): `digital` = dark mode (default), `nature` = light mode; the page
 * background per theme and scene, the theme button in the header and the game page bars, the light
 * mode's solid dark glass and the shadow of its loose labels.
 */

/** Light mode's navy layer over every glass surface: denser over the playmat than in the menus. */
const navy = (alpha: number) =>
  `linear-gradient(rgba(8, 18, 42, ${alpha}), rgba(8, 18, 42, ${alpha}))`;
const SHADE = navy(0.62);
const SHADE_GAME = navy(0.68);
/** The dark mode's surfaces as they were before the themes. */
const BLUE =
  'linear-gradient(135deg, rgba(87, 171, 255, 0.125) 0%, rgba(93, 159, 236, 0.125) 70%, rgba(94, 187, 245, 0.125) 98%, rgba(94, 187, 245, 0.1) 100%)';
const CLEAR =
  'linear-gradient(135deg, rgba(87, 171, 255, 0.07) 0%, rgba(93, 159, 236, 0.05) 70%, rgba(94, 187, 245, 0.06) 100%)';
const WINDOW =
  'linear-gradient(135deg, rgba(70, 96, 128, 0.18) 0%, rgba(66, 88, 116, 0.18) 70%, rgba(72, 100, 130, 0.16) 100%)';
const DECK =
  'linear-gradient(20deg, rgba(87, 171, 255, 0.12) 0%, rgba(93, 159, 236, 0.12) 70%, rgba(94, 187, 245, 0.22) 100%)';

type Mode = 'dark' | 'light';
const MODES: Mode[] = ['dark', 'light'];
const themeOf = { dark: 'digital', light: 'nature' } as const;
const surface = (mode: Mode, gradient: string) =>
  mode === 'light' ? `${SHADE}, ${gradient}` : `none, ${gradient}`;

/** Light mode stored before the first load; the app's own later writes stay. */
const storeLight = (page: Page) =>
  page.addInitScript(() => {
    if (sessionStorage.getItem('theme-seeded')) return;
    sessionStorage.setItem('theme-seeded', '1');
    localStorage.setItem('drasil.theme', 'nature');
  });

/** Names of the background images requested so far. */
function requested(page: Page) {
  const files: string[] = [];
  page.on('request', (r) => {
    const m = /\/backgrounds\/((?:digital|nature)[^/?]*)/.exec(r.url());
    if (m) files.push(m[1]!);
  });
  return files;
}

const pageBackground = (page: Page) =>
  page.evaluate<string>("getComputedStyle(document.body, '::before').backgroundImage");
const expectBackground = (page: Page, file: string) =>
  expect.poll(() => pageBackground(page)).toMatch(new RegExp(`/backgrounds/${file}"\\)$`));

const PICK_OPEN: DeckPickStatus = {
  matchup: STARTER_MATCHUPS[0]!,
  chosen: [null, null],
  ready: [false, false],
  reroll: [false, false],
  rerolled: false,
  resolved: null,
};

/** An online game of the signed-in user against Amy, before or after the board appears. */
function online(stage: 'deckPick' | 'board'): GameScenario {
  const main = [...FIXTURE_DECK.main];
  const egg = [...FIXTURE_DECK.egg];
  const board = stage === 'board';
  return {
    gameId: 'g-theme',
    rps: board ? RPS_DECIDED : RPS_OPEN,
    ...(!board && { deckPick: PICK_OPEN }),
    snapshot: board
      ? { seq: 8, state: startedGame(main, egg, main, egg) }
      : { seq: 0, state: createInitialState() },
    info: {
      gameId: 'g-theme',
      format: board ? 'standard' : 'starter',
      spectators: 0,
      seats: [
        seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"),
        seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'),
      ],
    },
  };
}

/** The mock room calls one handler of the adapter. */
const room = (page: Page, handler: string, payload: unknown) =>
  page.evaluate(
    ([name, value]) => {
      (
        globalThis as unknown as {
          __drasilGameRoom: { handlers: Record<string, (v: unknown) => void> };
        }
      ).__drasilGameRoom.handlers[name as string]!(value);
    },
    [handler, payload] as const,
  );

/** A label straight on the image: stacked dark shadows out to 20 px in light mode only. */
async function expectLoose(label: Locator, mode: Mode) {
  await expect(label).toBeVisible();
  const shadow = await label.evaluate((el) => {
    const g = globalThis as unknown as {
      getComputedStyle: (e: unknown) => { textShadow: string };
    };
    return g.getComputedStyle(el).textShadow;
  });
  if (mode === 'light') expect(shadow).toMatch(/rgba\(0, 0, 0, 0\.7\) 0px 0px 20px$/);
  else expect(shadow).not.toContain('20px');
}

/** Game page bars: the theme button directly right of the sound button, the same size. */
async function rightOfSound(page: Page) {
  const sound = (await page.getByTestId('sound-button').boundingBox())!;
  const own = (await button(page).boundingBox())!;
  const friends = (await page.getByTestId('friends-button').boundingBox())!;
  expect([own.width, own.height, own.y]).toEqual([sound.width, sound.height, sound.y]);
  // nothing in between: one 36 px button and the bar's 8 px gap
  expect(own.x - sound.x).toBeCloseTo(sound.width + 8, 1);
  expect(friends.x).toBeGreaterThan(own.x);
}

const button = (page: Page) => page.getByTestId('theme-button');
const html = (page: Page) => page.locator('html');

test('dark mode is the default; the button is directly left of the logout button', async ({
  page,
}) => {
  const files = requested(page);
  await loggedIn(page);
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-theme', 'digital');
  await expect(html(page)).toHaveClass(/dark/);
  await expectBackground(page, 'digital-bg.jpg');

  await expect(button(page)).toHaveAttribute('aria-label', 'Switch to light mode');
  await expect(button(page)).toHaveAttribute('title', 'Switch to light mode');
  const friends = (await page.getByTestId('friends-button').boundingBox())!;
  const own = (await button(page).boundingBox())!;
  const logout = (await page.getByTestId('logout-button').boundingBox())!;
  expect([own.width, own.height, own.y]).toEqual([logout.width, logout.height, logout.y]);
  // the same gap on both sides: friends, theme, logout
  expect(logout.x - own.x).toBeCloseTo(own.x - friends.x, 1);
  expect(files).toEqual(['digital-bg.jpg']);
});

test('a click switches at once (moon → sun, background, name) and a reload keeps it', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/');
  const icon = button(page).locator('svg');
  await expect(icon).toHaveAttribute('data-icon', 'moon');
  await expect(icon).toHaveCSS('filter', 'drop-shadow(rgba(170, 200, 255, 0.6) 0px 0px 4px)');

  await button(page).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'nature');
  // Tailwind's own scheme stays dark
  await expect(html(page)).toHaveClass(/dark/);
  await expect(icon).toHaveAttribute('data-icon', 'sun');
  await expect(icon).toHaveCSS('filter', 'drop-shadow(rgba(255, 200, 70, 0.6) 0px 0px 4px)');
  await expect(button(page)).toHaveAttribute('aria-label', 'Switch to dark mode');
  await expectBackground(page, 'nature-bg.jpg');

  const files = requested(page);
  await page.reload();
  await expect(button(page)).toHaveAttribute('aria-label', 'Switch to dark mode');
  await expectBackground(page, 'nature-bg.jpg');
  await page.waitForLoadState('networkidle');
  expect(files.every((f) => f === 'nature-bg.jpg')).toBe(true);

  await button(page).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'digital');
  await expectBackground(page, 'digital-bg.jpg');
});

test('a stored light mode is on <html> before React renders anything', async ({ page }) => {
  await storeLight(page);
  await page.addInitScript(`
    window.__first = null;
    new MutationObserver(() => {
      const root = document.getElementById('root');
      if (window.__first === null && root && root.childElementCount > 0)
        window.__first = document.documentElement.dataset.theme || 'none';
    }).observe(document, { childList: true, subtree: true });
  `);
  await loggedIn(page);
  await page.goto('/');
  await expect(button(page)).toBeVisible();
  expect(await page.evaluate<string>('window.__first')).toBe('nature');
});

for (const mode of MODES) {
  const theme = themeOf[mode];
  const menu = mode === 'dark' ? 'digital-bg.jpg' : 'nature-bg.jpg';
  test.describe(`${mode} mode`, () => {
    test.beforeEach(async ({ page }) => {
      if (mode === 'light') await storeLight(page);
      await loggedIn(page);
    });

    test('the playground shows the playmat, menu pages the normal image', async ({ page }) => {
      const files = requested(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await startGame(page, 'own');
      await expectBackground(page, `${theme}-bg-playmat.jpg`);
      expect(new Set(files)).toEqual(new Set([`${theme}-bg-playmat.jpg`]));
      // the button sits in the page bar, directly right of the sound button
      const bar = page.getByRole('navigation', { name: 'Page' });
      await expect(bar.getByTestId('theme-button')).toHaveCount(1);
      await expect(button(page)).toHaveCount(1);
      await rightOfSound(page);
      // a zone pane (GlassTile)
      const pane = page.locator('.security-pane-own').first();
      const bg = await pane.evaluate(css);
      expect(bg.image.startsWith(mode === 'light' ? SHADE_GAME : 'none, linear-gradient')).toBe(
        true,
      );
      // the battle areas (both seats): nearly see-through in light mode, the neutral glass in dark
      for (const area of await page.locator('.battle-pane').all()) {
        const battle = await area.evaluate(css);
        if (mode === 'light') {
          expect(battle.image).toBe(
            'linear-gradient(rgba(8, 18, 42, 0.16), rgba(8, 18, 42, 0.16))',
          );
          expect(battle.color).toBe('rgba(0, 0, 0, 0)');
        } else
          expect(battle.image.startsWith('none, linear-gradient(135deg, rgba(18, 20, 24')).toBe(
            true,
          );
      }
      expect(await page.locator('.battle-pane').count()).toBe(2);
      // the hands (both seats): lighter than the other panes in light mode
      for (const hand of await page.locator('.hand-pane').all()) {
        const pane = await hand.evaluate(css);
        if (mode === 'light')
          expect(pane.image).toBe('linear-gradient(rgba(8, 18, 42, 0.4), rgba(8, 18, 42, 0.4))');
        else
          expect(pane.image.startsWith('none, linear-gradient(135deg, rgba(18, 20, 24')).toBe(true);
      }
      expect(await page.locator('.hand-pane').count()).toBe(2);
      // a control that is no glass
      expect((await page.getByTestId('phase').evaluate(css)).color).toBe(
        mode === 'light' ? 'rgba(8, 18, 42, 0.76)' : 'rgba(0, 0, 0, 0.6)',
      );
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-playground-1440.png` });
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-playground-844.png` });

      // client-side navigation back to a menu page
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate("history.pushState(null, '', '/decks'), history.go(0)");
      await expect(button(page)).toBeVisible();
      await expectBackground(page, menu);
      await page.getByRole('banner').getByRole('link', { name: 'Edit profile' }).click();
      await expectBackground(page, menu);
    });

    test('an online game: the menu image on deck pick and RPS, the playmat on the board', async ({
      page,
    }) => {
      const files = requested(page);
      await installColyseusMock(page, online('deckPick'));
      await page.goto('/game/g-theme');
      await expect(page.getByTestId('deck-pick-stage')).toBeVisible();
      await expect(html(page)).toHaveAttribute('data-scene', 'menu');
      await expectBackground(page, menu);
      await rightOfSound(page);
      await expectLoose(page.getByRole('heading', { name: 'Choose your deck' }), mode);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-deck-pick.png` });

      // the decks are resolved: rock-paper-scissors
      await room(page, 'onDeckPick', { ...PICK_OPEN, resolved: PICK_OPEN.matchup });
      await expect(page.getByTestId('rps-stage')).toBeVisible();
      await expect(html(page)).toHaveAttribute('data-scene', 'menu');
      await expectBackground(page, menu);
      await expectLoose(page.getByTestId('rps-status'), mode);
      await expectLoose(page.getByTestId('rps-stage').getByText('Amy', { exact: true }), mode);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-online-rps.png` });
      expect(new Set(files)).toEqual(new Set([menu]));
    });

    test('an online board shows the playmat; leaving it, the menu image', async ({ page }) => {
      await installColyseusMock(page, online('board'));
      await page.goto('/game/g-theme');
      await expect(page.getByTestId('game-board')).toBeVisible();
      await expect(html(page)).toHaveAttribute('data-scene', 'game');
      await expectBackground(page, `${theme}-bg-playmat.jpg`);
      await rightOfSound(page);
      const names = page.getByTestId('game-board').getByText('Amy', { exact: true });
      await expectLoose(names.first(), mode);
      // the switch works in the running game
      await button(page).click();
      await expectBackground(
        page,
        mode === 'light' ? 'digital-bg-playmat.jpg' : 'nature-bg-playmat.jpg',
      );
    });

    test('the lobby of a room shows the menu image', async ({ page }) => {
      await installLobbyMock(page, { lobbies: [lobbyStatus('g-lobby')] });
      await page.goto('/game/g-lobby');
      await expect(page.getByRole('list', { name: 'Participants' })).toBeVisible();
      await expect(html(page)).toHaveAttribute('data-scene', 'menu');
      await expectBackground(page, menu);
      await rightOfSound(page);
    });

    test('glass surfaces of the menu pages', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      const image = async (l: Locator) => (await l.evaluate(css)).image;
      await expect(button(page)).toBeVisible();
      expect(await image(page.getByRole('banner'))).toBe(surface(mode, BLUE));
      expect(await image(button(page))).toBe(surface(mode, BLUE));
      const row = page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link')
        .locator('> div')
        .first();
      expect(await image(row)).toBe(surface(mode, CLEAR));
      // solid coloured controls do not change
      expect(await image(page.getByTestId('logout-button'))).toBe(
        'linear-gradient(135deg, rgba(239, 68, 68, 0.55), rgba(153, 27, 27, 0.5))',
      );
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-home-1440.png` });

      // the popover panel
      await page.getByTestId('sound-button').click();
      const panel = page.getByTestId('sound-popover').locator('> div').first();
      expect(await image(panel)).toBe(surface(mode, BLUE));

      // a glass dialog
      await page.keyboard.press('Escape');
      await page.getByTestId('manual-tile').getByRole('button', { name: 'Manual' }).click();
      const dialog = page.getByRole('dialog', { name: /manual/i });
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-dialog-1440.png` });

      await page.goto('/decks');
      await expect(page.getByText('Fixture Deck').first()).toBeVisible();
      expect(await image(page.getByRole('button', { name: 'New deck' }))).toBe(surface(mode, DECK));
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/theme-${mode}-decks-1440.png` });

      await page.goto('/decks/new');
      const frames = await page.evaluate<string[]>(
        "[...document.querySelectorAll('div')].map((e) => getComputedStyle(e).backgroundImage)",
      );
      await expect(page.getByRole('navigation', { name: 'Page' })).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate<string[]>(
            "[...document.querySelectorAll('div')].map((e) => getComputedStyle(e).backgroundImage)",
          ),
        )
        .toContain(surface(mode, WINDOW));
      expect(frames).not.toContain(WINDOW);
    });

    test.describe('phone', () => {
      test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

      test('390: the same tint, the shade over it', async ({ page }) => {
        await page.goto('/');
        await expect(button(page)).toBeVisible();
        const header = await page.getByRole('banner').evaluate(css);
        expect(header.color).toBe('rgba(30, 80, 140, 0.55)');
        expect(header.image).toBe(surface(mode, BLUE));
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${SHOTS}/theme-${mode}-home-390.png` });
      });
    });
  });
}

test('/login uses the menu image of the theme', async ({ page }) => {
  await storeLight(page);
  await page.route('**/api/me', (route) => route.fulfill({ status: 401, body: '' }));
  await page.goto('/login');
  await expect(html(page)).toHaveAttribute('data-scene', 'menu');
  await expectBackground(page, 'nature-bg.jpg');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/theme-light-login.png` });
});

test.describe('narrow phones: the header with the theme button', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  for (const [width, isAdmin] of [
    [320, false],
    [360, false],
    [360, true],
    [375, true],
    [390, true],
    [414, true],
  ] as const)
    test(`${width}${isAdmin ? ', admin' : ''}: every control fits beside the avatar`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await loggedIn(page, { isAdmin });
      await page.goto('/');
      const banner = page.getByRole('banner');
      await expect(button(page)).toBeVisible();
      await page.screenshot({
        path: `${SHOTS}/theme-header-${isAdmin ? 'admin' : 'user'}-${width}.png`,
        clip: { x: 0, y: 0, width, height: 70 },
      });
      const logout = (await page.getByTestId('logout-button').boundingBox())!;
      expect(logout.x + logout.width).toBeLessThanOrEqual(width);
      const avatar = (await banner.getByRole('img', { name: 'Tamer' }).boundingBox())!;
      const status = (await banner.getByRole('status').boundingBox())!;
      expect(avatar.x).toBeGreaterThanOrEqual(0);
      expect(avatar.x + avatar.width).toBeLessThanOrEqual(status.x);
    });
});

test.describe('the game page bar with the theme button', () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [844, 390],
    [390, 844],
  ] as const)
    for (const where of ['playground', 'online'] as const)
      test(`${where} ${width}×${height}: back, centre and every action fit`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await loggedIn(page);
        if (where === 'online') {
          await installColyseusMock(page, online('board'));
          await page.goto('/game/g-theme');
        } else await page.goto('/playground');
        await expect(html(page)).toHaveAttribute('data-scene', 'game');
        const bar = page.getByRole('navigation', { name: 'Page' });
        await expect(bar.getByTestId('rematch-button')).toBeAttached();
        if (height < 600) {
          await page.getByTestId('page-bar-handle').click();
          await page.waitForTimeout(400);
        }
        await page.screenshot({
          path: `${SHOTS}/theme-bar-${where}-${width}.png`,
          clip: { x: 0, y: 0, width, height: 64 },
        });
        const controls = [
          bar.getByRole('button', { name: 'Back' }),
          ...(where === 'playground' ? [deckButton(page)] : []),
          bar.getByTestId('sound-button'),
          button(page),
          bar.getByTestId('rematch-button'),
        ];
        const boxes = await Promise.all(controls.map(async (c) => (await c.boundingBox())!));
        boxes.sort((a, b) => a.x - b.x);
        expect(boxes[0]!.x).toBeGreaterThanOrEqual(0);
        for (let i = 1; i < boxes.length; i++)
          expect(boxes[i]!.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width);
        expect(boxes.at(-1)!.x + boxes.at(-1)!.width).toBeLessThanOrEqual(width);
      });
});

/** Computed surface of an element (in the page; the test tsconfig has no DOM lib). */
function css(el: unknown) {
  const s = (
    globalThis as unknown as {
      getComputedStyle: (e: unknown) => { backgroundImage: string; backgroundColor: string };
    }
  ).getComputedStyle(el);
  return { image: s.backgroundImage, color: s.backgroundColor };
}
