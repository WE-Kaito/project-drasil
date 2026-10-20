import { expect, test, type Page } from '@playwright/test';

const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };
const SHOTS = process.env.E2E_SHOTS ?? 'test-results/shots';

async function loggedIn(page: Page) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tamer) }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

interface Sample {
  /** Font families of the Digicode glyphs currently visible (opacity > 0). */
  shownGlyphFonts: string[];
  /** Font families of the final letters (they hold the layout the whole time). */
  finalFonts: string[];
  /** Final letters still transparent (not yet decoded). */
  hiddenFinals: number;
  /** Left edge of the first and right edge of the last character. */
  left: number;
  right: number;
  width: number;
}

// Runs in the page (string expression: the e2e tsconfig has no DOM lib).
const PROBE = `(h1) => {
  const cells = [...h1.querySelectorAll('[data-decoded-title] > span')];
  const first = cells[0].getBoundingClientRect();
  const last = cells[cells.length - 1].getBoundingClientRect();
  const glyphs = [...h1.querySelectorAll('[data-decode-glyph]')].map((el) => getComputedStyle(el));
  const finals = [...h1.querySelectorAll('[data-decode-final]')].map((el) => getComputedStyle(el));
  return {
    shownGlyphFonts: glyphs.filter((g) => Number(g.opacity) > 0).map((g) => g.fontFamily),
    finalFonts: finals.map((f) => f.fontFamily),
    hiddenFinals: finals.filter((f) => Number(f.opacity) === 0).length,
    left: first.left,
    right: last.right,
    width: h1.getBoundingClientRect().width,
  };
}`;

/**
 * Home first (the wave loads Digicode), then a client-side navigation to /lobby. A
 * MutationObserver records the letter fonts and the title width in the first frame after the
 * page bar title appears. String expressions: the e2e tsconfig has no DOM lib.
 */
async function openLobby(page: Page): Promise<Sample> {
  await loggedIn(page);
  await page.goto('/');
  await page.waitForFunction(`document.fonts.check("16px 'Digicode'")`);
  await page.evaluate(`
    window.__first = null;
    new MutationObserver((_, observer) => {
      const h1 = document.querySelector('nav[aria-label="Page"] h1');
      if (!h1) return;
      observer.disconnect();
      requestAnimationFrame(() => {
        window.__first = (${PROBE})(h1);
      });
    }).observe(document.body, { childList: true, subtree: true });
  `);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Lobby' }).click();
  await page.waitForFunction('window.__first !== null');
  return (await page.evaluate('window.__first')) as Sample;
}

const settled = (page: Page) =>
  page.evaluate(
    `(${PROBE})(document.querySelector('nav[aria-label="Page"] h1'))`,
  ) as Promise<Sample>;

test('page title decodes from Digicode to League Spartan without moving the bar', async ({
  page,
}) => {
  const first = await openLobby(page);
  await page.screenshot({
    path: `${SHOTS}/title-decode-early.png`,
    clip: { x: 0, y: 56, width: 1280, height: 70 },
  });
  expect(first.shownGlyphFonts.length).toBeGreaterThan(0);
  for (const font of first.shownGlyphFonts) expect(font).toMatch(/^"?Digicode/);
  expect(first.hiddenFinals).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Lobby' })).toBeVisible();

  await page.waitForTimeout(1500);
  const end = await settled(page);
  expect(end.shownGlyphFonts).toEqual([]);
  expect(end.hiddenFinals).toBe(0);
  expect(end.finalFonts).toHaveLength(5);
  for (const font of end.finalFonts) expect(font).toMatch(/^"?League Spartan/);
  // Letters flip in place: same start position, same extent, same title width.
  expect(Math.abs(end.left - first.left)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(end.right - first.right)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(end.width - first.width)).toBeLessThanOrEqual(0.5);
});

test('reduced motion: the title never shows Digicode', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const first = await openLobby(page);
  expect(first.shownGlyphFonts).toEqual([]);
  expect(first.hiddenFinals).toBe(0);
  for (const font of first.finalFonts) expect(font).toMatch(/^"?League Spartan/);
});
