import { expect, test, type Page } from '@playwright/test';
import { CHAT_ME, installGlobalChatMock } from './colyseusMock';
import { DISCORD_AVATAR_URL, SHOTS, loggedIn } from './gameFixtures';

/*
 * Home page: own Discord bar (ADR-072) and the global chat window (ADR-071). The chat room is the
 * `joinGlobalChat` mock (colyseusMock.ts); REST pages / threads and widget.json are page routes.
 */

const T0 = Date.UTC(2026, 10, 8, 10, 0, 0);
const amy = {
  id: 'u-amy',
  displayName: 'Amy',
  avatarId: 'agumon',
  discordAvatarUrl: DISCORD_AVATAR_URL,
};
const bob = { id: 'u-bob', displayName: 'Bob', avatarId: 'coronamon', discordAvatarUrl: null };

const msg = (id: string, i: number, over: Record<string, unknown> = {}) => ({
  id,
  parentId: null,
  body: `Message ${id}`,
  createdAt: T0 + i * 60_000,
  author: i % 2 ? amy : bob,
  replyCount: 0,
  ...over,
});

const HISTORY = Array.from({ length: 30 }, (_, i) => msg(`m${i}`, i));
HISTORY[27] = msg('m27', 27, { body: 'Thread with three', replyCount: 3 });
HISTORY[28] = msg('m28', 28, { body: 'Thread with one', replyCount: 1 });
HISTORY[29] = msg('m29', 29, {
  body: 'Latest line one\nline two Supercalifragilisticexpialidocious'.padEnd(120, 'x'),
});

const REPLIES: Record<string, unknown[]> = {
  m27: [
    msg('r1', 27.1, { parentId: 'm27', body: 'first reply', author: amy }),
    msg('r2', 27.2, { parentId: 'm27', body: 'second reply', author: bob }),
    msg('r3', 27.3, { parentId: 'm27', body: 'third reply', author: amy }),
  ],
  m28: [msg('r4', 28.1, { parentId: 'm28', body: 'only reply', author: bob })],
};

const OLDER = Array.from({ length: 5 }, (_, i) => msg(`o${i}`, i - 10));

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function setup(page: Page, widget: 'ok' | 'fail' = 'ok') {
  await loggedIn(page);
  await installGlobalChatMock(page, { messages: HISTORY, hasMore: true });
  await page.route(/\/api\/chat\/messages\/[^/]+\/replies$/, (route) => {
    const id = /messages\/([^/]+)\/replies/.exec(route.request().url())![1]!;
    return route.fulfill(json({ messages: REPLIES[id] ?? [] }));
  });
  await page.route(/\/api\/chat\/messages\?before=/, (route) =>
    route.fulfill(json({ messages: OLDER, hasMore: false })),
  );
  await page.route('https://discord.com/api/guilds/1150647855426568224/widget.json', (route) =>
    widget === 'ok'
      ? route.fulfill(
          json({ id: '1150647855426568224', name: 'Project Drasil', presence_count: 42 }),
        )
      : route.fulfill({ status: 500, body: '' }),
  );
}

const sent = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilChatSent: unknown[] }).__drasilChatSent);

const row = (page: Page, id: string) =>
  page.locator(`[data-testid="chat-message"][data-id="${id}"]`);

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Discord bar: name, online count, Join link', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    const bar = page.getByRole('region', { name: 'Discord' });
    await expect(bar.getByTestId('discord-name')).toHaveText('Project Drasil');
    await expect(bar.getByTestId('discord-online')).toHaveText('42 online');
    const join = bar.getByRole('link', { name: 'Join' });
    await expect(join).toHaveAttribute('href', 'https://discord.gg/sBdByGAh2y');
    await expect(join).toHaveAttribute('target', '_blank');
    await expect(join).toHaveAttribute('rel', /noopener/);
    await expect(page.locator('iframe')).toHaveCount(0);
    await bar.screenshot({ path: `${SHOTS}/home-discord-bar.png` });
  });

  test('Discord bar falls back to "Discord" + Join when widget.json fails', async ({ page }) => {
    await setup(page, 'fail');
    await page.goto('/');
    const bar = page.getByRole('region', { name: 'Discord' });
    await expect(bar.getByTestId('discord-name')).toHaveText('Discord');
    await expect(bar.getByRole('link', { name: 'Join' })).toBeVisible();
    await expect(bar.getByTestId('discord-online')).toHaveCount(0);
  });

  test('chat window below menu and bar; history oldest → newest, scrolled to the bottom', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/');
    const window = page.getByTestId('chat-window');
    await expect(window.getByText('Global Chat')).toBeVisible();
    await expect(window.getByTestId('chat-status')).toHaveText('Live');
    const rows = window.getByTestId('chat-message');
    await expect(rows).toHaveCount(30);
    await expect(rows.first()).toHaveAttribute('data-id', 'm0');
    await expect(rows.last()).toHaveAttribute('data-id', 'm29');
    await expect(row(page, 'm29')).toBeInViewport();

    const nav = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    const bar = (await page.getByTestId('discord-bar').boundingBox())!;
    const box = (await window.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(nav.y + nav.height);
    expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(bar.x).toBeGreaterThan(nav.x + nav.width);

    // Line breaks kept, long words wrap inside the row.
    const body = row(page, 'm29').getByTestId('chat-body');
    await expect(body).toHaveCSS('white-space', 'pre-wrap');
    const b = (await body.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
    // Discord avatar (round) for Amy, sprite for Bob.
    await expect(row(page, 'm29').locator('img')).toHaveAttribute('src', DISCORD_AVATAR_URL);
    await expect(row(page, 'm28').locator('img')).toHaveAttribute('src', /avatars\/coronamon/);
    await page.screenshot({ path: `${SHOTS}/home-chat-1440.png` });
  });

  test('"N replies": hidden at 0, singular at 1, plural above', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await expect(row(page, 'm27').getByTestId('chat-reply-count')).toHaveText('3 replies');
    await expect(row(page, 'm28').getByTestId('chat-reply-count')).toHaveText('1 reply');
    await expect(row(page, 'm29').getByTestId('chat-reply-count')).toHaveCount(0);
    // Left-aligned with the text column.
    const count = (await row(page, 'm27').getByTestId('chat-reply-count').boundingBox())!;
    const text = (await row(page, 'm27').getByTestId('chat-body').boundingBox())!;
    expect(Math.abs(count.x - text.x)).toBeLessThanOrEqual(1);
  });

  test('send: Enter sends, Shift+Enter adds a line, the Send button sends', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    const input = page.getByRole('textbox', { name: 'Chat message' });
    await expect(input).toBeEnabled();
    await input.fill('hello');
    await input.press('Shift+Enter');
    await input.pressSequentially('world');
    await expect(input).toHaveValue('hello\nworld');
    await input.press('Enter');
    await expect(input).toHaveValue('');
    expect(await sent(page)).toEqual([{ body: 'hello\nworld' }]);
    const mine = row(page, 'sent-1');
    await expect(mine.getByTestId('chat-body')).toHaveText('hello\nworld');
    await expect(mine).toContainText(CHAT_ME.displayName);
    await expect(mine).toBeInViewport();

    // Client-side 2 s limit: the text stays and a notice shows briefly.
    await input.fill('too fast');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByTestId('chat-notice')).toHaveText(/one message every 2 seconds/);
    await expect(input).toHaveValue('too fast');
    await page.waitForTimeout(2100);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(input).toHaveValue('');
    expect(await sent(page)).toEqual([{ body: 'hello\nworld' }, { body: 'too fast' }]);
  });

  test('a server error shows briefly', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await expect(page.getByTestId('chat-status')).toHaveText('Live');
    await page.evaluate(() => {
      const chat = (
        globalThis as unknown as {
          __drasilGlobalChat: { handlers: Record<string, (e: unknown) => void> };
        }
      ).__drasilGlobalChat;
      chat.handlers.onError!({ code: 'rate_limited', message: 'Slow down please.' });
    });
    await expect(page.getByTestId('chat-notice')).toHaveText('Slow down please.');
    await expect(page.getByTestId('chat-notice')).toHaveText('', { timeout: 4000 });
  });

  test('clicking a message expands its replies and a reply input; again collapses', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/');
    const target = row(page, 'm27');
    const toggle = target.getByRole('button', { name: 'Message from Amy' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await target.getByTestId('chat-body').click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const thread = target.getByTestId('chat-thread');
    await expect(thread.getByTestId('chat-reply')).toHaveText([
      /first reply/,
      /second reply/,
      /third reply/,
    ]);
    const reply = thread.getByRole('textbox', { name: 'Reply' });
    await expect(reply).toBeVisible();
    // Typing in the thread does not collapse it.
    await reply.fill('my answer');
    await reply.press('Enter');
    await expect(thread.getByTestId('chat-reply')).toHaveCount(4);
    await expect(thread.getByTestId('chat-reply').last()).toContainText('my answer');
    await expect(target.getByTestId('chat-reply-count')).toHaveText('4 replies');
    expect(await sent(page)).toEqual([{ body: 'my answer', parentId: 'm27' }]);
    // Replies have no reply input / expand of their own.
    await expect(
      thread
        .getByTestId('chat-reply')
        .first()
        .getByRole('button', { name: /Message from/ }),
    ).toHaveCount(0);
    await target.screenshot({ path: `${SHOTS}/home-chat-thread.png` });

    await toggle.click({ position: { x: 4, y: 4 } });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(target.getByTestId('chat-thread')).toHaveCount(0);

    // A message without replies expands to an empty thread with the input; keyboard works too.
    const plain = row(page, 'm29').getByRole('button', { name: /Message from/ });
    await plain.focus();
    await page.keyboard.press('Enter');
    await expect(row(page, 'm29').getByRole('textbox', { name: 'Reply' })).toBeVisible();
    await expect(row(page, 'm29').getByTestId('chat-reply')).toHaveCount(0);
  });

  test('a live reply to a collapsed message bumps its count', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await expect(row(page, 'm29')).toBeVisible();
    await page.evaluate(
      ({ bob }) => {
        const chat = (
          globalThis as unknown as {
            __drasilGlobalChat: { handlers: Record<string, (m: unknown) => void> };
          }
        ).__drasilGlobalChat;
        chat.handlers.onMessage!({
          id: 'live-1',
          parentId: 'm29',
          body: 'live reply',
          createdAt: Date.now(),
          author: bob,
          replyCount: 0,
        });
      },
      { bob },
    );
    await expect(row(page, 'm29').getByTestId('chat-reply-count')).toHaveText('1 reply');
    await expect(page.getByTestId('chat-message')).toHaveCount(30);
  });

  test('ellipsis menu: Report and Add friend, both inert', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    const target = row(page, 'm28');
    await target.getByRole('button', { name: 'Message options' }).click();
    const menu = page.getByRole('menu', { name: 'Message options' });
    await expect(menu.getByRole('menuitem')).toHaveText(['Report', 'Add friend']);
    // The ellipsis click does not toggle the thread.
    await expect(target.locator('[role=button][aria-expanded]')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await page.screenshot({ path: `${SHOTS}/home-chat-menu.png` });
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await menu.getByRole('menuitem', { name: 'Report' }).click();
    await expect(menu).toHaveCount(0);
    await target.getByRole('button', { name: 'Message options' }).click();
    await page.getByRole('menuitem', { name: 'Add friend' }).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await sent(page)).toEqual([]);
    expect(requests.filter((u) => u.includes('/api/'))).toEqual([]);
    await expect(target.getByTestId('chat-thread')).toHaveCount(0);
  });

  test('scrolling to the top loads older messages in front, keeping the view', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    const log = page.getByRole('log', { name: 'Global chat messages' });
    await expect(page.getByTestId('chat-message')).toHaveCount(30);
    const older = page.waitForRequest(/\/api\/chat\/messages\?before=/);
    await log.evaluate((el: unknown) => ((el as { scrollTop: number }).scrollTop = 0));
    const request = await older;
    expect(new URL(request.url()).searchParams.get('before')).toBe(`${T0}_m0`);
    await expect(page.getByTestId('chat-message')).toHaveCount(35);
    await expect(page.getByTestId('chat-message').first()).toHaveAttribute('data-id', 'o0');
    // The view stayed on the former first message instead of jumping to the new top.
    await expect(row(page, 'm0')).toBeInViewport();
  });

  test('leaves the chat room when the home page unmounts', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await expect(page.getByTestId('chat-status')).toHaveText('Live');
    await page.getByRole('link', { name: 'Decks' }).click();
    await expect(page).toHaveURL(/\/decks$/);
    const chat = () =>
      page.evaluate(
        () =>
          (globalThis as unknown as { __drasilGlobalChat: { joins: number; leaves: number } })
            .__drasilGlobalChat,
      );
    await expect.poll(async () => (await chat()).leaves).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const { joins, leaves } = await chat();
        return leaves === joins;
      })
      .toBe(true);
  });
});

test.describe('mobile 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('stacked: menu, divider, Discord bar, chat; no horizontal overflow', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    const nav = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
    const divider = (await page.getByTestId('home-divider').boundingBox())!;
    const bar = (await page.getByTestId('discord-bar').boundingBox())!;
    const window = page.getByTestId('chat-window');
    await expect(page.getByTestId('chat-message')).toHaveCount(30);
    const box = (await window.boundingBox())!;
    expect(nav.y + nav.height).toBeLessThanOrEqual(divider.y);
    expect(divider.y + divider.height).toBeLessThanOrEqual(bar.y);
    expect(bar.y + bar.height).toBeLessThanOrEqual(box.y);
    expect(box.width).toBeLessThanOrEqual(390 - 32 + 1);
    const scrollWidth = await page.evaluate(
      () =>
        (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
          .document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({ path: `${SHOTS}/home-chat-390.png`, fullPage: true });
  });
});
