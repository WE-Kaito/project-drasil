import { existsSync } from 'node:fs';
import { applyAction, indexCards, resolveCard, type Action, type GameState } from '@drasil/shared';
import { expect, firefox, test, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import { CARDS, FIXTURE_DECK, SHOTS, loggedIn, startGame, type DevGame } from './gameFixtures';

/*
 * Reveal flight back face (human 2026-11-06): during the first half of the flip the sleeve shows,
 * never a blank or the mirrored front. Gecko ignores `backface-visibility` on a child of a 3-D
 * context without a transform of its own, so the untransformed front covered the sleeve there
 * (Chromium honours it either way). The flip is paused in its first half; the back face must be
 * rendered with its sleeve, and what is painted must equal the back alone (front hidden).
 */

/** First-half pause points (rotateY ≈ 163°): deck flip 700 ms, security flip 1000 ms. */
const MID: Record<'deck' | 'security', number> = { deck: 150, security: 200 };

const dev = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getState());

async function send(page: Page, action: Record<string, unknown>) {
  await page.evaluate((a) => {
    (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.sendAction(a);
  }, action);
}

/*
 * The e2e project has no DOM lib: page scripts that touch the DOM are strings (like the other
 * specs' `page.evaluate<T>('…')`).
 */

/** Pauses every animation; the flip at `t` ms. */
async function pauseFlip(page: Page, t: number) {
  await page.evaluate(
    `document.getAnimations().forEach((a) => a.pause());
     document.querySelector('.reveal-flip').getAnimations()[0].currentTime = ${t};`,
  );
}

interface BackFace {
  src: string;
  loaded: boolean;
  opacity: string;
  display: string;
  visibility: string;
  backface: string;
  backTransform: string;
  frontTransform: string;
  frontBackface: string;
  /** In the flip's 3-D context: m33 of (flip × own transform) > 0 = facing the viewer. */
  backFacing: boolean;
  frontFacing: boolean;
}

/** Back face state of the paused flight, read from the DOM and computed styles. */
function backFace(page: Page) {
  return page.evaluate<BackFace>(`(() => {
    const fl = document.querySelector('[data-testid="reveal-flight"]');
    const back = fl.querySelector('img[data-face="back"]');
    const front = fl.querySelector('img[data-face="front"]');
    const css = getComputedStyle(back);
    const flip = getComputedStyle(fl.querySelector('.reveal-flip')).transform;
    const facing = (img) => {
      const own = getComputedStyle(img).transform;
      return new DOMMatrix(flip).multiply(new DOMMatrix(own === 'none' ? undefined : own)).m33 > 0;
    };
    return {
      src: back.getAttribute('src') ?? '',
      loaded: back.complete && back.naturalWidth > 0,
      opacity: css.opacity,
      display: css.display,
      visibility: css.visibility,
      backface: css.backfaceVisibility,
      backTransform: css.transform,
      frontTransform: getComputedStyle(front).transform,
      frontBackface: getComputedStyle(front).backfaceVisibility,
      backFacing: facing(back),
      frontFacing: facing(front),
    };
  })()`);
}

/**
 * The painted card equals the back face alone: a screenshot of the card's inner area, once as is
 * and once with the front face hidden. A leaking front (mirrored) makes them differ.
 */
async function paintsBackOnly(page: Page) {
  const box = (await page.getByTestId('reveal-flight').boundingBox())!;
  const clip = {
    x: box.x + box.width * 0.3,
    y: box.y + box.height * 0.25,
    width: box.width * 0.4,
    height: box.height * 0.5,
  };
  const painted = await page.screenshot({ clip });
  const style = await page.addStyleTag({
    content: '[data-testid="reveal-flight"] img[data-face="front"] { visibility: hidden }',
  });
  const backOnly = await page.screenshot({ clip });
  await style.evaluate((s) => (s as unknown as { remove(): void }).remove());
  return painted.equals(backOnly);
}

async function expectBackShown(page: Page, sleeve: RegExp) {
  const s = await backFace(page);
  expect(s.src).toMatch(sleeve);
  expect(s.loaded).toBe(true);
  expect(s.opacity).toBe('1');
  expect(s.display).not.toBe('none');
  expect(s.visibility).toBe('visible');
  expect(s.backface).toBe('hidden');
  expect(s.backTransform).not.toBe('none');
  // the front carries a transform of its own (else Gecko ignores its backface-visibility)
  expect(s.frontTransform).not.toBe('none');
  expect(s.frontBackface).toBe('hidden');
  expect(s.backFacing).toBe(true);
  expect(s.frontFacing).toBe(false);
  expect(await paintsBackOnly(page)).toBe(true);
}

/** Lets the paused flight finish (flip, linger, flight into the overlay). */
async function resume(page: Page) {
  await page.evaluate('document.getAnimations().forEach((a) => a.play())');
  await expect(page.getByTestId('reveal-flight')).toHaveCount(0, { timeout: 5000 });
}

for (const [w, h] of [
  [1440, 900],
  [667, 375],
] as const)
  test(`/test ${w}×${h}: own deck and security reveal show the sleeve mid-flip`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await loggedIn(page);
    await startGame(page, 'own');
    const { seat } = await dev(page);
    const flight = page.getByTestId('reveal-flight');

    await send(page, { type: 'revealFromDeck', seat, position: 'top' });
    await expect(flight).toHaveAttribute('data-source', 'deck');
    await pauseFlip(page, MID.deck);
    await expectBackShown(page, /\/sleeves\/main\//);
    await page.screenshot({ path: `${SHOTS}/reveal-flip-back-deck-${w}.png` });
    await resume(page);

    await send(page, { type: 'securityTopToReveal', seat });
    await expect(flight).toHaveAttribute('data-source', 'security');
    await pauseFlip(page, MID.security);
    await expectBackShown(page, /\/sleeves\/main\//);
    await page.screenshot({ path: `${SHOTS}/reveal-flip-back-security-${w}.png` });
    await resume(page);
  });

test('online 1440: the opponent reveal shows her sleeve mid-flip', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const main = [...FIXTURE_DECK.main];
  const egg = [...FIXTURE_DECK.egg];
  const ctx = { catalog: (id: string) => resolveCard(indexCards(CARDS), id) };
  const state = (
    [
      { type: 'dealSecurity', seat: 0 },
      { type: 'dealSecurity', seat: 1 },
      { type: 'setBootStage', seat: 0, stage: 3 },
    ] as Action[]
  ).reduce<GameState>((st, a) => applyAction(st, a, ctx).state, startedGame(main, egg, main, egg));
  const amy = seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck", {
    main: 'default-black',
    egg: 'koromon',
  });
  const me = seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck', {
    main: 'default-white',
    egg: 'tsunomon',
  });
  const scenario: GameScenario = {
    gameId: 'g-test-1',
    rps: RPS_DECIDED,
    snapshot: { seq: 9, state },
    info: {
      gameId: 'g-test-1',
      format: 'standard',
      spectators: 0,
      seats: [
        { ...amy, mulliganDecided: true },
        { ...me, mulliganDecided: true },
      ],
    },
  };
  await loggedIn(page);
  await installColyseusMock(page, scenario);
  await page.goto('/game/g-test-1');
  await expect(page.getByTestId('game-board')).toBeVisible();
  await expect.poll(async () => ((await dev(page)) as unknown as { seq: number }).seq).toBe(9);
  const roomAction = (action: Record<string, unknown>) =>
    page.evaluate((a) => {
      (
        globalThis as unknown as { __drasilGameRoom: { handlers: { onAction(a: unknown): void } } }
      ).__drasilGameRoom.handlers.onAction(a);
    }, action);
  const flight = page.getByTestId('reveal-flight');

  await roomAction({ type: 'revealFromDeck', seat: 0, position: 'top', seq: 10 });
  await expect(flight).toHaveAttribute('data-side', 'opp');
  await pauseFlip(page, MID.deck);
  await expectBackShown(page, /default-black/);
  await resume(page);

  await roomAction({ type: 'securityTopToReveal', seat: 0, seq: 11 });
  await expect(flight).toHaveAttribute('data-source', 'security');
  await pauseFlip(page, MID.security);
  await expectBackShown(page, /default-black/);
  await page.screenshot({ path: `${SHOTS}/reveal-flip-back-opp-security-1440.png` });
  await resume(page);
});

/** The draw / hatch flight's faces follow the same rule (`.card-flight-face`, game.css). */
test('draw flight faces carry a transform of their own', async ({ page }) => {
  await loggedIn(page);
  await startGame(page, 'own');
  const t = await page.evaluate<string[]>(`(() => {
    const face = document.createElement('img');
    face.className = 'card-flight-face';
    const back = document.createElement('img');
    back.className = 'card-flight-face card-flight-back';
    document.body.append(face, back);
    const r = [getComputedStyle(face).transform, getComputedStyle(back).transform];
    face.remove();
    back.remove();
    return r;
  })()`);
  expect(t[0]).not.toBe('none');
  // the back keeps its half turn (`.card-flight-back` wins over the face's own transform)
  expect(t[1]).toMatch(/^matrix3d\(-1, /);
});

/*
 * The engine the bug showed in: Gecko (Playwright's Firefox build). Skipped where that browser is
 * not installed (`npx playwright install firefox`).
 */
test('Firefox 1440: the deck reveal paints the sleeve, not the mirrored front', async () => {
  test.skip(!existsSync(firefox.executablePath()), 'Playwright Firefox not installed');
  const browser = await firefox.launch();
  try {
    const page = await browser.newPage({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    });
    await loggedIn(page);
    await startGame(page, 'own');
    const { seat } = await dev(page);
    await send(page, { type: 'revealFromDeck', seat, position: 'top' });
    await expect(page.getByTestId('reveal-flight')).toHaveAttribute('data-source', 'deck');
    await pauseFlip(page, MID.deck);
    await expectBackShown(page, /\/sleeves\/main\//);
    await page.screenshot({ path: `${SHOTS}/reveal-flip-back-firefox-1440.png` });
    await resume(page);
  } finally {
    await browser.close();
  }
});
