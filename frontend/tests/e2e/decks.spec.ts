import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  FALLBACK_CARD,
  STARTER_DECKS,
  deckStatistics,
  expandDeck,
  indexCards,
  type Card,
  allowedFormats,
} from '@drasil/shared';

const starterName = (id: string) => STARTER_DECKS.find((d) => d.id === id)!.name;
const GALLANTMON = starterName('starter-gallantmon');
const VORTEX = starterName('starter-vortex-warriors');

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

/** Minimal card fixture; fields the deck panel does not read are left out. */
const card = (
  id: string,
  cardType: string,
  color: string[],
  level: number | null,
): Record<string, unknown> => ({
  uniqueCardNumber: id,
  cardNumber: id,
  name: id,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType,
  color,
  level,
});

/**
 * Every card of the "Gallantmon" starter (so it resolves completely); the other starter decks
 * resolve to the fallback card.
 */
const CARDS = [
  card('ST1-16', 'Option', ['Red'], null),
  card('ST7-11', 'Option', ['Red'], null),
  card('ST7-12', 'Tamer', ['Red'], null),
  card('BT1-009', 'Digimon', ['Red'], 3),
  card('ST7-02', 'Digimon', ['Red'], 3),
  card('ST7-03', 'Digimon', ['Red'], 3),
  card('ST7-04', 'Digimon', ['Red'], 4),
  card('BT1-019', 'Digimon', ['Red'], 4),
  card('ST7-05', 'Digimon', ['Red'], 4),
  card('ST7-06', 'Digimon', ['Red'], 5),
  card('BT1-020', 'Digimon', ['Red', 'Blue'], 5),
  card('ST7-07', 'Digimon', ['Red'], 5),
  card('ST7-08', 'Digimon', ['Red'], 6),
  card('ST7-09', 'Digimon', ['Red'], 6),
  card('ST7-10', 'Digimon', ['Red'], 6),
  card('ST7-01', 'Digi-Egg', ['Red'], 2),
];

/** Starter decks as `GET /api/decks/starters` serves them, statistics from the fixture cards. */
const INDEX = indexCards(CARDS.map((c) => ({ ...FALLBACK_CARD, ...c }) as Card));
const STARTERS = STARTER_DECKS.map((deck) => {
  const main = expandDeck(deck.main);
  const egg = expandDeck(deck.egg);
  return {
    id: deck.id,
    ownerId: null,
    name: deck.name,
    main,
    egg,
    coverCardNumber: deck.coverCardNumber,
    mainSleeveId: deck.mainSleeveId,
    eggSleeveId: deck.eggSleeveId,
    statistics: deckStatistics(main, egg, INDEX),
    allowedFormats: allowedFormats({ main, egg }, INDEX),
  };
});

/** Computed style property of a locator's element (the spec tsconfig has no DOM lib). */
const cssOf = (loc: Locator, prop: string) =>
  loc.evaluate(
    (el, p) =>
      (
        globalThis as unknown as { getComputedStyle(e: unknown): Record<string, string> }
      ).getComputedStyle(el)[p]!,
    prop,
  );
const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/**
 * Logged-in session with no own decks and the starter decks; card images are served from the token
 * image. `/decks` must never ask for the card list (asserted below), so `/api/cards` is aborted.
 */
async function loggedIn(page: Page) {
  await page.route('**/api/me', (route) => route.fulfill(json(tamer)));
  await page.route('**/api/cards', (route) => route.abort());
  await page.route('**/api/decks', (route) => route.fulfill(json([])));
  await page.route('**/api/decks/starters', (route) => route.fulfill(json(STARTERS)));
  await page.route('**/api/decks/quota', (route) => route.fulfill(json({ count: 0, max: 32 })));
  await page.route(/\/api\/decks\/browse(\?.*)?$/, (route) =>
    route.fulfill(json({ items: [], total: 0 })),
  );
  await page.route('**/api/decks/traits', (route) => route.fulfill(json([])));
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

/** The view toggle lives in the page bar, next to the back button and the "Decks" title. */
const toggle = (page: Page) =>
  page.getByRole('navigation', { name: 'Page' }).getByRole('switch', { name: 'Browse' });

/**
 * The starter decks sit one slide right of My Decks (human 2026-11-11; the old `?view=starter` is
 * gone): slide over with the side handle.
 */
async function gotoStarters(page: Page) {
  await page.goto('/decks');
  await page.getByRole('button', { name: 'Show starter decks' }).click();
  await expect(page.getByTestId('own-decks-slider')).toHaveAttribute('data-pane', 'starter');
}

test('/decks defaults to own decks: only the new-deck tile when empty', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  await expect(toggle(page)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: 'New deck' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('the starter slide holds every starter panel', async ({ page }) => {
  await loggedIn(page);
  await gotoStarters(page);
  const panels = page.getByRole('article');
  await expect(panels).toHaveCount(STARTER_DECKS.length);
  for (const { name } of STARTER_DECKS) {
    await expect(page.getByRole('article', { name, exact: true })).toBeVisible();
  }
});

test('toggle switches to ?view=browse, and back', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  await toggle(page).click();
  await expect(page).toHaveURL(/\/decks\?view=browse$/);
  await expect(toggle(page)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('search', { name: 'Browse filters' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New deck' })).toHaveCount(0);
  await toggle(page).click();
  await expect(page).toHaveURL(/\/decks\?view=own$/);
  await expect(page.getByRole('button', { name: 'New deck' })).toBeVisible();
});

test('toggle: one control in the Play | Watch look; any spot flips it, pill first, then label', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/decks');
  const sw = toggle(page);
  // one switch, no separate segment buttons
  await expect(page.getByRole('navigation', { name: 'Page' }).getByRole('switch')).toHaveCount(1);
  await expect(sw.getByRole('button')).toHaveCount(0);
  const box = (await sw.boundingBox())!;
  const pill = sw.getByTestId('switch-pill');
  const own = sw.locator('[data-active]').nth(0);
  const starter = sw.locator('[data-active]').nth(1);
  await expect(own).toHaveAttribute('data-active', 'true');

  // a click on the selected ("My Decks") half still flips it
  await sw.click({ position: { x: box.width * 0.25, y: box.height / 2 } });
  await expect(page).toHaveURL(/\/decks\?view=browse$/);
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  // mid-slide: the pill is moving, the new label is not lit yet
  const lit = 'rgb(248, 248, 255)'; // ghostwhite
  await page.waitForTimeout(100);
  expect(await cssOf(starter, 'color')).not.toBe(lit);
  // after the slide the label has faded in and the pill sits on the right half
  await expect.poll(() => cssOf(starter, 'color'), { timeout: 2000 }).toBe(lit);
  const pillBox = (await pill.boundingBox())!;
  expect(pillBox.x).toBeGreaterThan(box.x + box.width / 2 - 2);

  // and the right half flips it back
  await sw.click({ position: { x: box.width * 0.75, y: box.height / 2 } });
  await expect(page).toHaveURL(/\/decks\?view=own$/);
  await expect(own).toHaveAttribute('data-active', 'true');
});

test('toggle: keyboard (Enter / Space), focus stays', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  const sw = toggle(page);
  await sw.focus();
  await page.keyboard.press('Space');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page).toHaveURL(/\/decks\?view=browse$/);
  await page.keyboard.press('Enter');
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page).toHaveURL(/\/decks\?view=own$/);
  await expect(sw).toBeFocused();
});

test('toggle: reduced motion switches at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loggedIn(page);
  await page.goto('/decks');
  const sw = toggle(page);
  await sw.click();
  const starter = sw.locator('[data-active]').nth(1);
  expect(await cssOf(starter, 'transitionDelay')).toBe('0s');
  expect(await cssOf(sw.getByTestId('switch-pill'), 'transitionProperty')).toBe('none');
});

test('a fully resolved panel shows counts, format icons, colour stripe, sleeves and cover', async ({
  page,
}) => {
  await loggedIn(page);
  await gotoStarters(page);
  const panel = page.getByRole('article', { name: GALLANTMON, exact: true });
  await expect(panel.getByTestId('count-digimon')).toHaveText('40');
  await expect(panel.getByTestId('count-tamer')).toHaveText('4');
  await expect(panel.getByTestId('count-option')).toHaveText('6');
  await expect(panel.getByTestId('count-egg')).toHaveText('4');

  // The format icons replace the old ready chip (ADR-080, divergence #116).
  await expect(panel.locator('[data-readiness]')).toHaveCount(0);
  const standard = panel.getByRole('img', { name: 'Standard: allowed' });
  await expect(standard).toHaveAttribute('data-allowed', 'true');
  await expect(standard).toHaveCSS('color', 'rgb(127, 255, 212)');
  // the fixture cards carry no rarity: never Pauper
  await expect(panel.getByRole('img', { name: 'Pauper: not allowed (rare cards)' })).toHaveCSS(
    'color',
    'rgb(255, 127, 80)',
  );

  // Red 54 of 56, Blue 2 (BT1-020 is Red/Blue): hard stop at 96.43%.
  const stripe = panel.getByTestId('color-stripe');
  const background = await stripe.evaluate(
    (el) =>
      (
        globalThis as unknown as {
          getComputedStyle: (e: unknown) => { backgroundImage: string };
        }
      ).getComputedStyle(el).backgroundImage,
  );
  expect(background).toBe(
    'linear-gradient(90deg, rgb(171, 37, 48) 0%, rgb(171, 37, 48) 96.43%, rgb(52, 134, 227) 96.43%, rgb(52, 134, 227) 100%)',
  );

  // sleeves as set in the starter data
  const { mainSleeveId, eggSleeveId } = STARTER_DECKS.find((d) => d.id === 'starter-gallantmon')!;
  await expect(panel.getByRole('img', { name: 'Main deck sleeve' })).toHaveAttribute(
    'src',
    new RegExp(`^/sleeves/main/${mainSleeveId}\\.(png|jpg|webp)$`),
  );
  await expect(panel.getByRole('img', { name: 'Egg deck sleeve' })).toHaveAttribute(
    'src',
    new RegExp(`^/sleeves/egg/${eggSleeveId}\\.(png|jpg|webp)$`),
  );
  await expect(panel.getByRole('img', { name: `${GALLANTMON} cover` })).toHaveAttribute(
    'src',
    'https://web-garage.takaotaku.de/ST7-09.webp',
  );
  await expect(panel.getByRole('img', { name: 'Level distribution' })).toBeVisible();
  await expect(panel.getByText(/missing cards/)).toHaveCount(0);
});

test('unknown cards: counted from the statistics, no missing label, stored cover', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await loggedIn(page);
  await gotoStarters(page);
  const panel = page.getByRole('article', { name: VORTEX, exact: true });
  // Unresolved cards count as Digimon (fallback card), like the old app.
  await expect(panel.getByTestId('count-digimon')).toHaveText('50');
  await expect(panel.getByText(/missing cards/)).toHaveCount(0);
  const cover = STARTER_DECKS.find((d) => d.id === 'starter-vortex-warriors')!.coverCardNumber;
  await expect(panel.getByRole('img', { name: `${VORTEX} cover` })).toHaveAttribute(
    'src',
    `https://web-garage.takaotaku.de/${cover}.webp`,
  );
  await page.goto('/decks');
  await expect(page.getByRole('button', { name: 'New deck' })).toBeVisible();
  expect(requests.filter((url) => url.includes('/api/cards'))).toEqual([]);
});

test('the scroll button opens the starter deck view', async ({ page }) => {
  await loggedIn(page);
  await gotoStarters(page);
  await page.getByRole('button', { name: `See ${GALLANTMON}` }).click();
  await expect(page).toHaveURL(/\/decks\/starter-gallantmon$/);
});

test('503 from /api/decks/starters shows an error with a working retry', async ({ page }) => {
  let status = 503;
  await loggedIn(page);
  await page.route('**/api/decks/starters', (route) =>
    status === 200
      ? route.fulfill(json(STARTERS))
      : route.fulfill(json({ error: 'cards_unavailable' }, status)),
  );
  await gotoStarters(page);
  await expect(page.getByRole('alert')).toHaveText('Starter decks are unavailable right now.', {
    timeout: 15_000,
  });
  status = 200;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    page.getByRole('article', { name: GALLANTMON, exact: true }).getByTestId('count-tamer'),
  ).toHaveText('4');
});

test('a loader with label shows until the decks have arrived', async ({ page }) => {
  await loggedIn(page);
  await page.route('**/api/decks/starters', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill(json(STARTERS));
  });
  await gotoStarters(page);
  const loading = page.getByRole('status').filter({ hasText: 'Loading decks…' });
  await expect(loading).toBeVisible();
  await expect(loading.getByTestId('magic-loader')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expectCentredWithoutScroll(page);
  await expect(page.getByRole('article')).toHaveCount(STARTER_DECKS.length);
  await expect(loading).toHaveCount(0);
});

/**
 * The loader sits in its pane below the page bar (human 2026-11-11: the starter slide), centred both
 * ways in the area below the bar, and the page does not scroll sideways.
 */
async function expectCentredWithoutScroll(page: Page) {
  const viewport = page.viewportSize()!;
  const header = (await page.getByRole('navigation', { name: 'Page' }).boundingBox())!;
  const loader = page.getByRole('status').filter({ hasText: 'Loading decks…' });
  // after the slide (transform) has ended
  await expect
    .poll(async () => {
      const box = (await loader.boundingBox())!;
      return Math.abs(box.x + box.width / 2 - viewport.width / 2) < 2;
    })
    .toBe(true);
  const status = (await loader.boundingBox())!;
  expect(status.y).toBeGreaterThan(header.y + header.height - 1);
  // vertically centred in the area below the page bar (inside the main's 16px padding)
  const areaTop = header.y + header.height + 16;
  const areaBottom = viewport.height - 16;
  expect(Math.abs(status.y + status.height / 2 - (areaTop + areaBottom) / 2)).toBeLessThan(2);
  const width = await page.evaluate(
    () =>
      (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } }).document
        .documentElement.scrollWidth,
  );
  expect(width).toBeLessThanOrEqual(viewport.width);
}

test('My Decks: the loader is centred in the page area while the decks load', async ({ page }) => {
  await loggedIn(page);
  await page.route(/\/api\/decks(\?.*)?$/, () => {}); // never answers
  await page.goto('/decks');
  await expect(
    page.getByRole('status').filter({ hasText: 'Loading decks…' }).first(),
  ).toBeVisible();
  await expectCentredWithoutScroll(page);
});

test.describe('mobile 360x740', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('loading view is centred in its section without sideways scroll', async ({ page }) => {
    await loggedIn(page);
    await page.route('**/api/decks/starters', () => {}); // never answers
    await gotoStarters(page);
    await expect(page.getByRole('status').filter({ hasText: 'Loading decks…' })).toBeVisible();
    await expectCentredWithoutScroll(page);
  });

  test('/decks with the starter decks open has no horizontal scroll', async ({ page }) => {
    await loggedIn(page);
    await gotoStarters(page);
    await expect(page.getByRole('article')).toHaveCount(STARTER_DECKS.length);
    // back + title + toggle in one 44px row; labels hidden, icons stay
    const bar = page.getByRole('navigation', { name: 'Page' });
    const back = await bar.getByRole('button', { name: 'Back' }).boundingBox();
    const sw = await toggle(page).boundingBox();
    expect(Math.abs(back!.y + back!.height / 2 - (sw!.y + sw!.height / 2))).toBeLessThan(1);
    expect(sw!.x + sw!.width).toBeLessThanOrEqual(360);
    await expect(toggle(page).getByText('Browse')).toBeHidden();
    const scrollWidth = await page.evaluate(
      () =>
        (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
          .document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(360);
  });
});

for (const viewport of [
  { width: 360, height: 600 },
  { width: 600, height: 500 },
]) {
  test.describe(`sticky page bar ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('morphs from pill to full-bleed bar on scroll and back', async ({ page }) => {
      await loggedIn(page);
      await gotoStarters(page);
      await expect(page.getByRole('article')).toHaveCount(STARTER_DECKS.length);
      const nav = page.getByRole('navigation', { name: 'Page' });
      const pill = nav.locator(':scope > div');
      const geometry = () =>
        pill.evaluate((el) => {
          const { left, width, top } = el.getBoundingClientRect();
          const css = (
            globalThis as unknown as {
              getComputedStyle: (e: unknown) => { borderTopLeftRadius: string };
            }
          ).getComputedStyle(el);
          return { left, width, top, radius: css.borderTopLeftRadius };
        });
      const position = await nav.evaluate(
        (el) =>
          (
            globalThis as unknown as { getComputedStyle: (e: unknown) => { position: string } }
          ).getComputedStyle(el).position,
      );
      expect(position).toBe('sticky');

      await expect(nav).toHaveAttribute('data-scrolled', 'false');
      const top = await geometry();
      expect(top.left).toBeGreaterThan(0);
      expect(top.width).toBeLessThan(viewport.width);
      expect(top.radius).not.toBe('0px');

      await page.mouse.wheel(0, 300);
      await expect(nav).toHaveAttribute('data-scrolled', 'true');
      await expect
        .poll(geometry)
        .toEqual({ left: 0, width: viewport.width, top: 0, radius: '0px' });

      await page.mouse.wheel(0, -1000);
      await expect(nav).toHaveAttribute('data-scrolled', 'false');
      await expect.poll(geometry).toEqual(top);
    });

    test('1px steps through the transition zone flip data-scrolled exactly once', async ({
      page,
    }) => {
      await loggedIn(page);
      await gotoStarters(page);
      await expect(page.getByRole('article')).toHaveCount(STARTER_DECKS.length);
      const nav = page.getByRole('navigation', { name: 'Page' });
      // The sentinel sits directly above the bar, i.e. at the header's bottom edge.
      const start = Math.round((await nav.boundingBox())!.y) - 20;
      const samples = await page.evaluate(async (from) => {
        const g = globalThis as unknown as {
          scrollTo: (x: number, y: number) => void;
          requestAnimationFrame: (cb: () => void) => void;
          document: {
            documentElement: { scrollHeight: number };
            querySelector: (s: string) => { getAttribute: (n: string) => string | null };
          };
        };
        const frame = () => new Promise<void>((r) => g.requestAnimationFrame(() => r()));
        const out: { scrolled: string | null; height: number }[] = [];
        for (let y = from; y < from + 40; y++) {
          g.scrollTo(0, y);
          await frame();
          await frame();
          out.push({
            scrolled: g.document
              .querySelector('nav[aria-label="Page"]')
              .getAttribute('data-scrolled'),
            height: g.document.documentElement.scrollHeight,
          });
        }
        return out;
      }, start);
      const flips = samples.filter((s, i) => i > 0 && s.scrolled !== samples[i - 1]!.scrolled);
      expect(samples[0]!.scrolled).toBe('false');
      expect(samples.at(-1)!.scrolled).toBe('true');
      expect(flips).toHaveLength(1);
      expect(new Set(samples.map((s) => s.height)).size).toBe(1);
    });
  });
}
