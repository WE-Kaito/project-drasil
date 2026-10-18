import { expect, test, type Page } from '@playwright/test';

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
 * Every card of "Gallantmon" (so it resolves completely); the other three starter decks
 * resolve to the fallback card and show "missing cards".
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

/** Logged-in session with a mocked card list; card images are served from the token image. */
async function loggedIn(page: Page, cardsStatus = 200) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tamer) }),
  );
  await page.route('**/api/cards', (route) =>
    cardsStatus === 200
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CARDS) })
      : route.fulfill({
          status: cardsStatus,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'cards_unavailable' }),
        }),
  );
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

/** The view toggle lives in the page bar, next to the back button and the "Decks" title. */
const toggle = (page: Page) =>
  page.getByRole('navigation', { name: 'Page' }).getByRole('switch', { name: 'Starter decks' });

test('/decks defaults to own decks with the empty state', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  await expect(toggle(page)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('No decks yet')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('toggle switches to ?view=starter with four starter panels, and back', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks');
  await toggle(page).click();
  await expect(page).toHaveURL(/\/decks\?view=starter$/);
  await expect(toggle(page)).toHaveAttribute('aria-checked', 'true');
  const panels = page.getByRole('article');
  await expect(panels).toHaveCount(4);
  for (const name of ['Gallantmon', 'Beelzemon', 'Dragon Of Courage', 'Vortex Warriors']) {
    await expect(page.getByRole('article', { name })).toBeVisible();
  }
  await toggle(page).click();
  await expect(page).toHaveURL(/\/decks\?view=own$/);
  await expect(page.getByText('No decks yet')).toBeVisible();
});

test('a fully resolved panel shows counts, ready chip, colour stripe, sleeves and cover', async ({
  page,
}) => {
  await loggedIn(page);
  await page.goto('/decks?view=starter');
  const panel = page.getByRole('article', { name: 'Gallantmon' });
  await expect(panel.getByTestId('count-digimon')).toHaveText('40');
  await expect(panel.getByTestId('count-tamer')).toHaveText('4');
  await expect(panel.getByTestId('count-option')).toHaveText('6');
  await expect(panel.getByTestId('count-egg')).toHaveText('4');

  const chip = panel.getByRole('img', { name: 'Ready to play.' });
  await expect(chip).toHaveAttribute('data-readiness', 'ready');
  await expect(chip).toHaveCSS('background-color', 'rgb(48, 96, 62)');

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

  await expect(panel.getByRole('img', { name: 'Main deck sleeve' })).toHaveAttribute(
    'src',
    '/sleeves/main/guilmon.png',
  );
  await expect(panel.getByRole('img', { name: 'Egg deck sleeve' })).toHaveAttribute(
    'src',
    '/sleeves/egg/default.jpg',
  );
  await expect(panel.getByRole('img', { name: 'Gallantmon cover' })).toHaveAttribute(
    'src',
    'https://web-garage.takaotaku.de/ST7-09.webp',
  );
  await expect(panel.getByRole('img', { name: 'Level distribution' })).toBeVisible();
  await expect(panel.getByText(/missing cards/)).toHaveCount(0);
});

test('unknown cards: crimson "missing cards" label and Hackmon cover', async ({ page }) => {
  await loggedIn(page);
  await page.goto('/decks?view=starter');
  const panel = page.getByRole('article', { name: 'Vortex Warriors' });
  const label = panel.getByText('54 missing cards');
  await expect(label).toBeVisible();
  await expect(label).toHaveCSS('color', 'rgb(220, 20, 60)');
  await expect(panel.getByRole('img', { name: 'Vortex Warriors cover' })).toHaveAttribute(
    'src',
    '/cards/hackmon.webp',
  );
  // Unresolved cards count as Digimon (fallback card), like the old app.
  await expect(panel.getByTestId('count-digimon')).toHaveText('50');
});

test('the scroll button logs the resolved starter deck', async ({ page }) => {
  const lines: string[] = [];
  page.on('console', (message) => lines.push(message.text()));
  await loggedIn(page);
  await page.goto('/decks?view=starter');
  await page.getByRole('button', { name: 'Use Gallantmon' }).click();
  await expect.poll(() => lines.find((line) => line.startsWith('[starter deck]'))).toBeDefined();
  expect(lines.find((line) => line.startsWith('[starter deck]'))).toContain('Gallantmon');
});

test('503 from /api/cards shows an error with a working retry', async ({ page }) => {
  let status = 503;
  await loggedIn(page);
  await page.route('**/api/cards', (route) =>
    status === 200
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CARDS) })
      : route.fulfill({ status, contentType: 'application/json', body: '{}' }),
  );
  await page.goto('/decks?view=starter');
  await expect(page.getByRole('alert')).toHaveText('Card data is unavailable right now.', {
    timeout: 15_000,
  });
  status = 200;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    page.getByRole('article', { name: 'Gallantmon' }).getByTestId('count-tamer'),
  ).toHaveText('4');
});

test('a loader with label shows until the card data has arrived', async ({ page }) => {
  await loggedIn(page);
  await page.route('**/api/cards', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(CARDS),
    });
  });
  await page.goto('/decks?view=starter');
  const loading = page.getByRole('status').filter({ hasText: 'Loading cards…' });
  await expect(loading).toBeVisible();
  await expect(loading.getByTestId('magic-loader')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expectCentredWithoutScroll(page);
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(loading).toHaveCount(0);
});

/**
 * The loader sits in the middle of the area between the page bar and the viewport bottom (minus
 * the main's 16px padding), both ways, and the page does not scroll.
 */
async function expectCentredWithoutScroll(page: Page) {
  const viewport = page.viewportSize()!;
  const bar = (await page.getByRole('navigation', { name: 'Page' }).boundingBox())!;
  const status = (await page
    .getByRole('status')
    .filter({ hasText: 'Loading cards…' })
    .boundingBox())!;
  const areaTop = bar.y + bar.height + 16;
  const areaBottom = viewport.height - 16;
  expect(Math.abs(status.y + status.height / 2 - (areaTop + areaBottom) / 2)).toBeLessThan(2);
  expect(Math.abs(status.x + status.width / 2 - viewport.width / 2)).toBeLessThan(2);
  const scroll = await page.evaluate(() => {
    const el = (
      globalThis as unknown as {
        document: { documentElement: { scrollWidth: number; scrollHeight: number } };
      }
    ).document.documentElement;
    return { width: el.scrollWidth, height: el.scrollHeight };
  });
  expect(scroll.width).toBeLessThanOrEqual(viewport.width);
  expect(scroll.height).toBeLessThanOrEqual(viewport.height);
}

test.describe('mobile 360x740', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('loading view is centred without scroll', async ({ page }) => {
    await loggedIn(page);
    await page.route('**/api/cards', () => {}); // never answers
    await page.goto('/decks?view=starter');
    await expect(page.getByRole('status').filter({ hasText: 'Loading cards…' })).toBeVisible();
    await expectCentredWithoutScroll(page);
  });

  test('/decks?view=starter has no horizontal scroll', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/decks?view=starter');
    await expect(page.getByRole('article')).toHaveCount(4);
    // back + title + toggle in one 44px row; labels hidden, icons stay
    const bar = page.getByRole('navigation', { name: 'Page' });
    const back = await bar.getByRole('button', { name: 'Back' }).boundingBox();
    const sw = await toggle(page).boundingBox();
    expect(Math.abs(back!.y + back!.height / 2 - (sw!.y + sw!.height / 2))).toBeLessThan(1);
    expect(sw!.x + sw!.width).toBeLessThanOrEqual(360);
    await expect(toggle(page).getByText('Starter decks')).toBeHidden();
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
      await page.goto('/decks?view=starter');
      await expect(page.getByRole('article')).toHaveCount(4);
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
      await page.goto('/decks?view=starter');
      await expect(page.getByRole('article')).toHaveCount(4);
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
