import { expect, test, type Page } from '@playwright/test';
import { loggedIn } from './gameFixtures';

/*
 * Home Discord news feed (ADR-086): `/api/discord/feed` is a page route; avatars and image
 * attachments come from cdn.discordapp.com, answered with a local PNG by `loggedIn`.
 */

const SHOTS = process.env.E2E_SHOTS;
const CHANNEL_URL = 'https://discord.com/channels/111/222';

const post = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  author: { name: 'Wekaito', avatarUrl: 'https://cdn.discordapp.com/avatars/1/abc.png?size=64' },
  content: `Post ${id}`,
  timestamp: '2026-12-02T10:00:00.000+00:00',
  editedTimestamp: null,
  url: `${CHANNEL_URL}/${id}`,
  images: [],
  ...over,
});

const FEED = [
  post('3', {
    content:
      'Patch **1.2** is *live* with `code`! Notes: https://example.com/notes. Thanks <@123> in <#456> <:agumon:789>',
    images: [
      { url: 'https://cdn.discordapp.com/attachments/1/2/shot.png', width: 800, height: 600 },
    ],
  }),
  post('2', { author: { name: 'Bob', avatarUrl: null }, content: 'Second line one\nline two' }),
  ...Array.from({ length: 6 }, (_, i) => post(`x${i}`, { content: `Older news ${i}` })),
  // Before the 1 Dec 2026 cut-off: dropped by the frontend filter.
  post('old', { content: 'Pre-launch news', timestamp: '2026-11-20T10:00:00.000+00:00' }),
];

/** The 1 Dec 2026 cut-off only applies from that day on: by default the clock is past it. */
const AFTER_CUTOFF = new Date('2026-12-03T12:00:00.000+00:00');
const BEFORE_CUTOFF = new Date('2026-11-13T12:00:00.000+00:00');

async function setup(page: Page, feed: unknown = FEED, status = 200, now = AFTER_CUTOFF) {
  await page.clock.setFixedTime(now);
  await loggedIn(page);
  await page.route('**/api/discord/feed', (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(feed) }),
  );
}

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('posts with formatting, links and an image thumbnail, right of the menu', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/');
    const feed = page.getByTestId('discord-feed');
    const items = feed.getByTestId('discord-feed-item');
    await expect(items).toHaveCount(8);
    await expect(feed).not.toContainText('Pre-launch news');
    await expect(feed.getByRole('heading', { name: 'News' })).toBeVisible();
    await expect(feed.getByRole('link', { name: 'Open in Discord' })).toHaveCount(0);
    await expect(feed.locator('a[href*="discord.com/channels"]')).toHaveCount(0);
    await expect(feed.locator('svg[data-icon="discord"]')).toHaveCount(0);

    const first = items.first();
    await expect(first).not.toContainText('Wekaito');
    await expect(first.locator('img[src*="/avatars/"]')).toHaveCount(0);
    const date = first.getByTestId('discord-feed-date');
    // The rule: 1 px, the date's colour at half its opacity (date white/45, rule white/22.5).
    // Tailwind v4 mixes in oklab: compare the alpha only.
    await expect(date).toHaveCSS('color', /[/,] 0\.45\)$/);
    await expect(date).toHaveCSS('border-bottom-width', '1px');
    await expect(date).toHaveCSS('border-bottom-color', /[/,] 0\.225\)$/);
    await expect(first).toContainText('Thanks @user in #channel :agumon:');
    await expect(first.locator('strong')).toHaveText('1.2');
    await expect(first.locator('em')).toHaveText('live');
    await expect(first.locator('code')).toHaveText('code');
    const link = first.getByRole('link', { name: 'https://example.com/notes' });
    await expect(link).toHaveAttribute('href', 'https://example.com/notes');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const thumb = first.locator('img[loading="lazy"][src*="/attachments/"]');
    await expect(thumb).toBeVisible();
    expect((await thumb.boundingBox())!.height).toBeLessThanOrEqual(120);
    await expect(first.locator('a:has(img[src*="/attachments/"])')).toHaveAttribute(
      'href',
      'https://cdn.discordapp.com/attachments/1/2/shot.png',
    );
    await expect(items.nth(1)).toContainText('Second line one');

    // layout: same row as the menu, to its right, exactly as tall (the menu keeps its height)
    const n = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    const f = (await feed.boundingBox())!;
    expect(f.x).toBeGreaterThanOrEqual(n.x + n.width);
    expect(Math.abs(f.y - n.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(f.height - n.height)).toBeLessThanOrEqual(1);
    // … i.e. the posts do not stretch it: it ends with its last tile
    const last = (await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link')
      .last()
      .boundingBox())!;
    expect(Math.abs(n.y + n.height - (last.y + last.height))).toBeLessThanOrEqual(1);
    const w = (await page.getByTestId('chat-window').boundingBox())!;
    expect(Math.abs(f.x + f.width - (w.x + w.width))).toBeLessThanOrEqual(1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-feed-1440.png`, fullPage: true });
  });

  test('before 1 Dec 2026 the cut-off is not active yet: older posts show too', async ({
    page,
  }) => {
    await setup(page, FEED, 200, BEFORE_CUTOFF);
    await page.goto('/');
    const feed = page.getByTestId('discord-feed');
    await expect(feed.getByTestId('discord-feed-item')).toHaveCount(9);
    await expect(feed).toContainText('Pre-launch news');
  });

  test('503 shows "Feed not available"; an empty list "No news yet"', async ({ page }) => {
    await setup(page, { error: 'feed-unavailable' }, 503);
    await page.goto('/');
    await expect(page.getByTestId('discord-feed-error')).toHaveText('Feed not available');
    await expect(page.getByTestId('discord-feed-item')).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-feed-error-1440.png` });

    await page.unroute('**/api/discord/feed');
    await page.route('**/api/discord/feed', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await page.reload();
    await expect(page.getByTestId('discord-feed')).toContainText('No news yet');

    // After the cut-off date, only posts from before it: the same notice.
    await page.unroute('**/api/discord/feed');
    await page.route('**/api/discord/feed', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([post('old', { timestamp: '2026-11-20T10:00:00.000+00:00' })]),
      }),
    );
    await page.reload();
    await expect(page.getByTestId('discord-feed')).toContainText('No news yet');
    await expect(page.getByTestId('discord-feed-item')).toHaveCount(0);
  });
});

test.describe('mobile 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('below the menu, at most 16rem high with its own scroll', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await expect(page.getByTestId('discord-feed-item')).toHaveCount(8);
    const n = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    const f = (await page.getByTestId('discord-feed').boundingBox())!;
    const w = (await page.getByTestId('chat-window').boundingBox())!;
    expect(f.y).toBeGreaterThanOrEqual(n.y + n.height);
    expect(f.height).toBeLessThanOrEqual(256 + 1);
    expect(w.y).toBeGreaterThanOrEqual(f.y + f.height);
    const scrollWidth = await page.evaluate(
      () =>
        (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
          .document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-feed-390.png`, fullPage: true });
  });
});
