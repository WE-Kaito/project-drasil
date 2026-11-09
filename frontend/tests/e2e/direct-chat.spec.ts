import { expect, test, type Page } from '@playwright/test';
import {
  friend,
  installFriendsApi,
  installPresenceMock,
  presenceSent,
  pushFriendsEvent,
  pushPresenceEvent,
  type PresenceEntry,
} from './friendsMock';
import { SHOTS, loggedIn, startGame } from './gameFixtures';

/*
 * Private chat between friends (ADR-079): the friends panel's Chat button opens a docked window;
 * sends go over the presence connection (recorded by the `joinPresence` mock), the spec plays the
 * room's part (echo, live message, queued + delivered, errors). History lives in localStorage
 * (`drasil.dm.<userId>`), 3 days / 200 per friend.
 */

const ME = 'u1';
const amy = friend('u-amy', 'Amy', 'coronamon');
const bob = friend('u-bob', 'Bob', 'dorumon');
const KEY = `drasil.dm.${ME}`;
const DAY = 24 * 60 * 60 * 1000;

const ONLINE: PresenceEntry[] = [
  { id: 'u-amy', displayName: 'Amy', inGame: false },
  { id: ME, displayName: 'Tamer', inGame: false },
];

interface Msg {
  id: string;
  fromUserId: string;
  toUserId: string;
  body: string;
  createdAt: number;
  queued: boolean;
}

const msg = (
  id: string,
  fromUserId: string,
  toUserId: string,
  body: string,
  over: Partial<Msg> = {},
): Msg => ({ id, fromUserId, toUserId, body, createdAt: Date.now(), queued: false, ...over });

async function setup(page: Page, presence: PresenceEntry[] = ONLINE) {
  await loggedIn(page);
  await installPresenceMock(page, presence);
  return installFriendsApi(page, { friends: [amy, bob] });
}

/** Waits until the presence mock was joined, so the spec can play the room. */
const presenceReady = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          (globalThis as unknown as { __drasilPresence?: { handlers: unknown } }).__drasilPresence
            ?.handlers != null,
      ),
    )
    .toBe(true);

const deliver = (page: Page, messages: Msg[]) =>
  pushPresenceEvent(page, 'onDirectMessages', { messages });

const panel = (page: Page) => page.getByTestId('friends-panel');
const chatWindow = (page: Page) => page.getByTestId('dm-window');
const composer = (page: Page) => chatWindow(page).getByRole('textbox');

async function openChat(page: Page, name: string, scope = page.locator('body')) {
  await scope.getByTestId('friends-button').first().click();
  await panel(page)
    .getByRole('button', { name: new RegExp(`^Chat with ${name}`) })
    .click();
  await expect(chatWindow(page)).toBeVisible();
}

const stored = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY) as Promise<{
    convos: Record<string, Array<{ id: string; queued: boolean }>>;
    readAt: Record<string, number>;
  } | null>;

test.describe('desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Chat opens a docked window; sending goes to the room, echo and replies show live', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/');
    await presenceReady(page);
    await openChat(page, 'Amy');
    // Opening the chat closes the panel; the window sits bottom-right.
    await expect(panel(page)).toBeHidden();
    await expect(chatWindow(page).getByTestId('dm-peer-name')).toHaveText('Amy');
    await expect(chatWindow(page).getByTestId('dm-peer-status')).toHaveText('Online');
    await expect(chatWindow(page)).toContainText('No messages yet');
    const box = (await chatWindow(page).boundingBox())!;
    expect(box.x + box.width).toBeCloseTo(1440 - 16, 0);
    expect(box.y + box.height).toBeCloseTo(900 - 16, 0);
    // Desktop: the composer has focus right away.
    await expect(composer(page)).toBeFocused();

    await composer(page).fill('  hi Amy  ');
    await composer(page).press('Enter');
    await expect(composer(page)).toHaveValue('');
    expect(await presenceSent(page)).toEqual([
      { type: 'dm_send', payload: { to: 'u-amy', body: '  hi Amy  ' } },
    ]);
    // The room echoes my message (trimmed) and Amy answers.
    await deliver(page, [msg('m1', ME, 'u-amy', 'hi Amy')]);
    await deliver(page, [msg('m2', 'u-amy', ME, 'hey!\nhow are you?')]);
    const rows = chatWindow(page).getByTestId('dm-message');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute('data-mine', 'true');
    await expect(rows.nth(1)).toHaveAttribute('data-mine', 'false');
    await expect(rows.nth(1).getByTestId('dm-body')).toHaveText('hey!\nhow are you?');
    // Read while open: no badge.
    await expect(page.getByTestId('friends-badge')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/dm-window-1440.png` });

    // One glass layer: the window frame blurs, nothing inside it does.
    const blurred = await page.evaluate<number>(
      `[...document.querySelectorAll('[data-testid="dm-window"] > * *')].filter((el) => {
        const f = getComputedStyle(el).backdropFilter;
        return f && f !== 'none';
      }).length`,
    );
    expect(blurred).toBe(0);

    // A rejected send shows its reason in the window.
    await pushPresenceEvent(page, 'onDirectMessageError', {
      code: 'rate_limited',
      to: 'u-amy',
      message: 'x',
    });
    await expect(chatWindow(page).getByTestId('dm-notice')).toHaveText(
      'Slow down: one message per second.',
    );

    // Escape closes.
    await composer(page).press('Escape');
    await expect(chatWindow(page)).toHaveCount(0);
  });

  test('offline friend: the queued hint shows until the delivered event', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await presenceReady(page);
    await openChat(page, 'Bob');
    await expect(chatWindow(page).getByTestId('dm-peer-status')).toHaveText('Offline');
    await composer(page).fill('see you later');
    await composer(page).press('Enter');
    expect((await presenceSent(page)).at(-1)).toEqual({
      type: 'dm_send',
      payload: { to: 'u-bob', body: 'see you later' },
    });
    await deliver(page, [msg('q1', ME, 'u-bob', 'see you later', { queued: true })]);
    const hint = chatWindow(page).getByTestId('dm-queued-hint');
    await expect(hint).toHaveText('Delivered when Bob comes online');
    await expect(hint).toHaveCSS('color', /0\.45\)$/);
    await page.screenshot({ path: `${SHOTS}/dm-offline-hint.png` });
    await pushPresenceEvent(page, 'onDirectMessagesDelivered', { toUserId: 'u-bob', ids: ['q1'] });
    await expect(hint).toHaveCount(0);
    expect((await stored(page))!.convos['u-bob']).toMatchObject([{ id: 'q1', queued: false }]);
  });

  test('a hint left from an earlier session clears when the join says it is no longer queued', async ({
    page,
  }) => {
    await setup(page);
    await page.addInitScript(
      ([key, entry]) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem(key, JSON.stringify({ convos: { 'u-bob': [entry] }, readAt: {} }));
      },
      [
        KEY,
        { id: 'q9', mine: true, body: 'old queued', createdAt: Date.now() - 1000, queued: true },
      ] as const,
    );
    await page.goto('/');
    await presenceReady(page);
    await openChat(page, 'Bob');
    await expect(chatWindow(page).getByTestId('dm-queued-hint')).toBeVisible();
    await pushPresenceEvent(page, 'onDirectMessagesPending', { ids: [] });
    await expect(chatWindow(page).getByTestId('dm-queued-hint')).toHaveCount(0);
  });

  test('unread: badge and per-friend dot; opening the chat marks them read', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await presenceReady(page);
    await expect(page.getByTestId('friends-badge')).toHaveCount(0);
    // Two messages while the chat is closed (one queued delivery batch, as on a join).
    await deliver(page, [
      msg('a1', 'u-amy', ME, 'ping', { createdAt: Date.now() - 2000 }),
      msg('a2', 'u-amy', ME, 'are you there?', { createdAt: Date.now() - 1000 }),
    ]);
    const button = page.getByRole('banner').getByTestId('friends-button');
    await expect(page.getByTestId('friends-badge')).toHaveText('2');
    await expect(button).toHaveAccessibleName('Friends, 2 unread messages');
    await button.click();
    const amyChat = panel(page).getByRole('button', { name: 'Chat with Amy, 2 unread' });
    await expect(amyChat.getByTestId('friend-unread-dot')).toBeVisible();
    await expect(
      panel(page).getByRole('button', { name: 'Chat with Bob' }).getByTestId('friend-unread-dot'),
    ).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/dm-unread-badge.png` });
    await amyChat.click();
    await expect(chatWindow(page).getByTestId('dm-message')).toHaveCount(2);
    await expect(page.getByTestId('friends-badge')).toHaveCount(0);
    await expect(button).toHaveAccessibleName('Friends');
    // Read state survives a reload.
    await page.reload();
    await presenceReady(page);
    await expect(page.getByTestId('friends-button').first()).toHaveAccessibleName('Friends');
  });

  test('history persists across a reload; older than 3 days is pruned', async ({ page }) => {
    await setup(page);
    const now = Date.now();
    await page.addInitScript(
      ([key, convos]) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem(key, JSON.stringify({ convos, readAt: { 'u-amy': Date.now() } }));
      },
      [
        KEY,
        {
          'u-amy': [
            {
              id: 'old',
              mine: false,
              body: 'four days ago',
              createdAt: now - 4 * DAY,
              queued: false,
            },
            { id: 'new', mine: false, body: 'yesterday', createdAt: now - DAY, queued: false },
          ],
          'u-bob': [
            { id: 'gone', mine: true, body: 'last week', createdAt: now - 7 * DAY, queued: false },
          ],
        },
      ] as const,
    );
    await page.goto('/');
    await presenceReady(page);
    await openChat(page, 'Amy');
    await expect(chatWindow(page).getByTestId('dm-body')).toHaveText(['yesterday']);
    // Pruned in storage too (on load): Bob's conversation is gone entirely.
    const book = (await stored(page))!;
    expect(Object.keys(book.convos)).toEqual(['u-amy']);
    expect(book.convos['u-amy']!.map((e) => e.id)).toEqual(['new']);

    await composer(page).fill('today');
    await composer(page).press('Enter');
    await deliver(page, [msg('t1', ME, 'u-amy', 'today')]);
    await expect(chatWindow(page).getByTestId('dm-body')).toHaveText(['yesterday', 'today']);
    await page.reload();
    await presenceReady(page);
    await openChat(page, 'Amy');
    await expect(chatWindow(page).getByTestId('dm-body')).toHaveText(['yesterday', 'today']);
  });

  test('after an unfriend the window stays readable but sending is disabled', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/');
    await presenceReady(page);
    await openChat(page, 'Amy');
    await expect(composer(page)).toBeEnabled();
    api.state.friends.splice(
      api.state.friends.findIndex((u) => u.id === 'u-amy'),
      1,
    );
    await pushFriendsEvent(page, { kind: 'removed', userId: 'u-amy' });
    await expect(composer(page)).toBeDisabled();
    await expect(composer(page)).toHaveAttribute('placeholder', 'You are no longer friends.');
  });
});

test.describe('game shell', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the chat opens over the board from the page bar and never renders a card', async ({
    page,
  }) => {
    await setup(page);
    await startGame(page);
    await presenceReady(page);
    const renderTotal = () =>
      page.evaluate<number>(
        `[...document.querySelectorAll('[data-render-count]')].reduce((sum, el) => sum + Number(el.dataset.renderCount), 0)`,
      );
    await page.waitForTimeout(300);
    const before = await renderTotal();
    expect(before).toBeGreaterThan(0);
    const bar = page.getByRole('navigation', { name: 'Page' });
    await openChat(page, 'Amy', bar);
    await composer(page).fill('gg');
    await composer(page).press('Enter');
    await deliver(page, [msg('g1', ME, 'u-amy', 'gg')]);
    await deliver(page, [msg('g2', 'u-amy', ME, 'gg wp')]);
    await expect(chatWindow(page).getByTestId('dm-message')).toHaveCount(2);
    // Let the opening hand's draw flights land before the shot.
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${SHOTS}/dm-window-game.png` });
    await chatWindow(page).getByRole('button', { name: 'Close chat' }).click();
    await expect(chatWindow(page)).toHaveCount(0);
    expect(await renderTotal()).toBe(before);
  });
});

test.describe('mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the chat is a full-width bottom sheet', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await presenceReady(page);
    await openChat(page, 'Amy');
    await deliver(page, [
      msg('m1', 'u-amy', ME, 'hello from the phone', { createdAt: Date.now() - 1000 }),
      msg('m2', ME, 'u-amy', 'hi!'),
    ]);
    const box = (await chatWindow(page).boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.width).toBe(390);
    expect(Math.round(box.y + box.height)).toBe(844);
    // No keyboard popping up on open.
    await expect(composer(page)).not.toBeFocused();
    await page.screenshot({ path: `${SHOTS}/dm-window-390.png` });
  });
});
