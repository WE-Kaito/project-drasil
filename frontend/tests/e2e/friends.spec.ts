import { expect, test, type Page } from '@playwright/test';
import {
  CHAT_ME,
  RPS_DECIDED,
  installColyseusMock,
  installGlobalChatMock,
  seatInfo,
  startedGame,
} from './colyseusMock';
import {
  friend,
  installFriendsApi,
  installPresenceMock,
  pushFriendsEvent,
  pushPresence,
  type PresenceEntry,
} from './friendsMock';
import { FIXTURE_DECK, SHOTS, loggedIn, startGame } from './gameFixtures';

/*
 * Friends and blocks (ADR-075 / ADR-076): the header panel, the chat menu, the opponent avatar
 * menu and the game-shell placement. REST is the stateful fake in friendsMock.ts, presence the
 * `joinPresence` mock.
 */

const amy = friend('u-amy', 'Amy', 'coronamon');
const bob = friend('u-bob', 'Bob', 'dorumon');
const cat = friend('u-cat', 'Cat', 'elizamon');
const dan = friend('u-dan', 'Dan', 'guilmon');
const eve = friend('u-eve', 'Eve', 'renamon');
const neo = friend('u-neo', 'Neo', 'terriermon');
const zed = friend('u-zed', 'Zed', 'impmon');

const ME_ONLINE: PresenceEntry = { id: 'u1', displayName: 'Tamer', inGame: false };
const ONLINE: PresenceEntry[] = [
  { id: 'u-amy', displayName: 'Amy', inGame: false },
  { id: 'u-cat', displayName: 'Cat', inGame: true },
  ME_ONLINE,
];

async function setup(page: Page, presence: PresenceEntry[] = ONLINE) {
  await loggedIn(page);
  await installPresenceMock(page, presence);
  return installFriendsApi(page, {
    friends: [amy, bob, cat],
    incoming: [dan, eve],
    outgoing: [zed],
    blocked: [friend('u-x', 'Xeno', 'elecmon')],
    directory: [neo],
  });
}

const panel = (page: Page) => page.getByTestId('friends-panel');
const friendRow = (page: Page, id: string) =>
  panel(page).locator(`[data-testid="friend-row"][data-user-id="${id}"]`);

async function openPanel(page: Page) {
  await page.getByTestId('friends-button').first().click();
  await expect(panel(page)).toBeVisible();
}

test.describe('header friends panel, desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the bell is gone; the friends button shows the incoming-request count', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByRole('button', { name: 'Notifications' })).toHaveCount(0);
    await expect(header.getByTestId('friends-button')).toHaveAccessibleName(
      'Friends, 2 new requests',
    );
    await expect(header.getByTestId('friends-badge')).toHaveText('2');
  });

  test('lists requests, friends (offline greyed, online first) and the blocked accordion', async ({
    page,
  }) => {
    await setup(page);
    await page.goto('/');
    await openPanel(page);
    const requests = panel(page).getByTestId('friend-requests');
    await expect(requests.getByTestId('incoming-request')).toHaveText(['Dan', 'Eve']);
    await expect(requests.getByTestId('outgoing-request')).toContainText(['Zed']);
    // Online first (Amy, Cat), then offline Bob, greyed.
    await expect(panel(page).getByTestId('friend-row').getByTestId('friend-name')).toHaveText([
      'Amy',
      'Cat',
      'Bob',
    ]);
    await expect(friendRow(page, 'u-bob')).toHaveAttribute('data-online', 'false');
    await expect(friendRow(page, 'u-amy')).toHaveAttribute('data-online', 'true');
    const bobAvatar = friendRow(page, 'u-bob').locator('img');
    await expect(bobAvatar).toHaveCSS('filter', /grayscale\(1\)/);
    await expect(friendRow(page, 'u-bob').getByTestId('friend-name')).toHaveCSS(
      'color',
      /\/ 0\.45\)$|, 0\.45\)$/,
    );
    // Chat works (ADR-079, direct-chat.spec.ts); Invite works (ADR-078, custom-rooms.spec.ts);
    // Cat plays → Watch.
    const chatAmy = panel(page).getByRole('button', { name: 'Chat with Amy' });
    await expect(chatAmy).not.toHaveAttribute('aria-disabled');
    await expect(chatAmy).toHaveAttribute('title', 'Chat');
    const inviteAmy = panel(page).getByRole('button', { name: 'Invite Amy' });
    await expect(inviteAmy).not.toHaveAttribute('aria-disabled');
    await expect(inviteAmy).toHaveAttribute('title', 'Invite to a room');
    await expect(panel(page).getByRole('button', { name: 'Invite Cat' })).toHaveCount(0);
    await expect(panel(page).getByRole('button', { name: 'Spectate Cat' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    // Offline: Chat stays available (the message waits on the server), Unfriend active.
    await expect(panel(page).getByRole('button', { name: 'Chat with Bob' })).not.toHaveAttribute(
      'aria-disabled',
    );
    await expect(panel(page).getByRole('button', { name: 'Remove Bob' })).not.toHaveAttribute(
      'aria-disabled',
    );
    // Blocked: collapsed accordion.
    const blocked = panel(page).getByTestId('blocked-accordion');
    await expect(blocked).toContainText('Blocked (1)');
    await page.screenshot({ path: `${SHOTS}/friends-panel-1440.png` });
    await blocked.getByRole('button', { name: /Blocked/ }).click();
    await expect(blocked.getByTestId('blocked-row')).toHaveText(/Xeno/);
    await page.screenshot({ path: `${SHOTS}/friends-blocked-accordion.png` });
    // One glass layer: nothing inside the popover has a backdrop blur of its own.
    // String function: the e2e tsconfig has no DOM lib.
    const blurred = await page.evaluate<number>(
      `[...document.querySelectorAll('[data-testid="friends-panel"] *')].filter((el) => {
        const f = getComputedStyle(el).backdropFilter;
        return f && f !== 'none';
      }).length`,
    );
    expect(blurred).toBe(0);
  });

  test('add by name (Enter): success text, outgoing list updates; errors inline', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/');
    await openPanel(page);
    const input = panel(page).getByRole('textbox', { name: 'Player name' });
    await input.fill('neo');
    await input.press('Enter');
    await expect(panel(page).getByTestId('friends-status')).toHaveText('Request sent to Neo.');
    expect(api.calls.at(-1)).toEqual({ method: 'POST', path: '/requests', body: { name: 'neo' } });
    await expect(panel(page).getByTestId('outgoing-request')).toContainText(['Neo', 'Zed']);
    await expect(input).toHaveValue('');

    await input.fill('Ghost');
    await panel(page).getByRole('button', { name: 'Send friend request' }).click();
    await expect(panel(page).getByTestId('friends-status')).toHaveText('No player with that name.');
    await expect(panel(page).getByTestId('friends-status')).toHaveAttribute('data-tone', 'error');
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await input.fill('amy');
    await input.press('Enter');
    await expect(panel(page).getByTestId('friends-status')).toHaveText('You are already friends.');
  });

  test('requests: accept and decline update the lists and the badge', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/');
    await openPanel(page);
    await panel(page).getByRole('button', { name: 'Accept Dan' }).click();
    await expect(friendRow(page, 'u-dan')).toBeVisible();
    await expect(page.getByTestId('friends-badge')).toHaveText('1');
    await page.screenshot({ path: `${SHOTS}/friends-requests.png` });
    await panel(page).getByRole('button', { name: 'Decline Eve' }).click();
    await expect(panel(page).getByTestId('incoming-request')).toHaveCount(0);
    await expect(page.getByTestId('friends-badge')).toHaveCount(0);
    await panel(page).getByRole('button', { name: 'Cancel request to Zed' }).click();
    await expect(panel(page).getByTestId('friend-requests')).toHaveCount(0);
    expect(api.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /requests/u-dan/accept',
      'POST /requests/u-eve/decline',
      'DELETE /requests/u-zed',
    ]);
  });

  test('unfriend asks first; No keeps, Yes removes; the panel stays open', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/');
    await openPanel(page);
    await panel(page).getByRole('button', { name: 'Remove Amy' }).click();
    const dialog = page.getByTestId('confirm-user-dialog');
    await expect(dialog).toContainText('Remove Amy from your friends?');
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(dialog).toBeHidden();
    expect(api.calls).toEqual([]);
    await panel(page).getByRole('button', { name: 'Remove Amy' }).click();
    await page.getByTestId('confirm-user-dialog').getByRole('button', { name: 'Yes' }).click();
    await expect(friendRow(page, 'u-amy')).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    expect(api.calls).toEqual([{ method: 'DELETE', path: '/u-amy', body: null }]);
  });

  test('block by name and unblock from the accordion', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/');
    await openPanel(page);
    await panel(page).getByRole('textbox', { name: 'Player name' }).fill('Bob');
    await panel(page).getByRole('button', { name: 'Block player' }).click();
    await expect(panel(page).getByTestId('friends-status')).toHaveText('Bob is blocked.');
    await expect(friendRow(page, 'u-bob')).toHaveCount(0);
    const blocked = panel(page).getByTestId('blocked-accordion');
    await expect(blocked).toContainText('Blocked (2)');
    await blocked.getByRole('button', { name: /Blocked/ }).click();
    await blocked.getByRole('button', { name: 'Unblock Xeno' }).click();
    await expect(blocked).toContainText('Blocked (1)');
    expect(api.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /blocks',
      'DELETE /blocks/u-x',
    ]);
  });

  test('live: a friends event refetches (new request → badge); presence updates online state', async ({
    page,
  }) => {
    const api = await setup(page);
    await page.goto('/');
    await expect(page.getByTestId('friends-badge')).toHaveText('2');
    api.state.incoming.push(neo);
    await pushFriendsEvent(page, { kind: 'request', userId: 'u-neo' });
    await expect(page.getByTestId('friends-badge')).toHaveText('3');
    await openPanel(page);
    await expect(friendRow(page, 'u-bob')).toHaveAttribute('data-online', 'false');
    await pushPresence(page, [...ONLINE, { id: 'u-bob', displayName: 'Bob', inGame: true }]);
    await expect(friendRow(page, 'u-bob')).toHaveAttribute('data-online', 'true');
    await expect(panel(page).getByRole('button', { name: 'Spectate Bob' })).toBeVisible();
  });

  test('while I am seated in a game, Invite and Spectate are disabled for that reason', async ({
    page,
  }) => {
    await setup(page, [
      { id: 'u-amy', displayName: 'Amy', inGame: false },
      { id: 'u-cat', displayName: 'Cat', inGame: true },
      { ...ME_ONLINE, inGame: true },
    ]);
    await page.goto('/');
    await openPanel(page);
    await expect(panel(page).getByRole('button', { name: 'Invite Amy' })).toHaveAttribute(
      'title',
      'Not available during a game',
    );
    await expect(panel(page).getByRole('button', { name: 'Spectate Cat' })).toHaveAttribute(
      'title',
      'Not available during a game',
    );
    await expect(panel(page).getByRole('button', { name: 'Invite Amy' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });
});

test.describe('mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the panel fits the viewport', async ({ page }) => {
    await setup(page);
    await page.goto('/');
    await openPanel(page);
    const box = (await panel(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.screenshot({ path: `${SHOTS}/friends-panel-390.png` });
  });
});

test.describe('game shell', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('on /playground the friends button sits in the pinned page bar; no opponent menu', async ({
    page,
  }) => {
    await setup(page);
    await startGame(page);
    const bar = page.getByRole('navigation', { name: 'Page' });
    await expect(bar.getByTestId('friends-button')).toBeVisible();
    await expect(bar.getByTestId('friends-badge')).toHaveText('2');
    await bar.getByTestId('friends-button').click();
    await expect(panel(page)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/friends-game-shell.png` });
    await page.keyboard.press('Escape');
    // The solo opponent has no menu.
    await expect(page.getByTestId('opp-avatar-button')).toHaveCount(0);
  });
});

test.describe('global chat menu', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const T0 = Date.UTC(2026, 10, 8, 10, 0, 0);
  const author = (u: { id: string; displayName: string; avatarId: string }) => ({
    ...u,
    discordAvatarUrl: null,
  });
  const HISTORY = [
    {
      id: 'm1',
      parentId: null,
      body: 'Hi from Neo',
      createdAt: T0,
      author: author(neo),
      replyCount: 0,
    },
    {
      id: 'm2',
      parentId: null,
      body: 'Amy here',
      createdAt: T0 + 1000,
      author: author(amy),
      replyCount: 0,
    },
    {
      id: 'm3',
      parentId: null,
      body: 'My post',
      createdAt: T0 + 2000,
      author: CHAT_ME,
      replyCount: 0,
    },
    {
      id: 'm4',
      parentId: null,
      body: 'Neo again',
      createdAt: T0 + 3000,
      author: author(neo),
      replyCount: 0,
    },
  ];

  async function chatSetup(page: Page) {
    const api = await setup(page);
    await installGlobalChatMock(page, { messages: HISTORY, hasMore: false });
    await page.route('https://discord.com/**', (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto('/');
    await expect(page.getByTestId('chat-message')).toHaveCount(4);
    return api;
  }

  const openMenu = async (page: Page, id: string) => {
    await page
      .locator(`[data-testid="chat-message"][data-id="${id}"]`)
      .getByRole('button', { name: 'Message options' })
      .click();
    return page.getByRole('menu', { name: 'Message options' });
  };

  test('Add friend sends a request; afterwards the menu shows "Request sent"', async ({ page }) => {
    const api = await chatSetup(page);
    let menu = await openMenu(page, 'm1');
    await expect(menu.getByRole('menuitem', { name: 'Add friend' })).toBeEnabled();
    await expect(menu.getByRole('menuitem', { name: 'Block' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/friends-chat-menu.png` });
    await menu.getByRole('menuitem', { name: 'Add friend' }).click();
    await expect.poll(() => api.calls.length).toBe(1);
    expect(api.calls[0]).toEqual({ method: 'POST', path: '/requests', body: { userId: 'u-neo' } });
    menu = await openMenu(page, 'm4');
    await expect(menu.getByRole('menuitem', { name: 'Request sent' })).toBeDisabled();
    await page.keyboard.press('Escape');
    // A friend's message shows the state; my own message has neither entry.
    menu = await openMenu(page, 'm2');
    await expect(menu.getByRole('menuitem', { name: 'Friends' })).toBeDisabled();
    await page.keyboard.press('Escape');
    menu = await openMenu(page, 'm3');
    await expect(menu.getByRole('menuitem', { name: /friend/i })).toHaveCount(0);
    await expect(menu.getByRole('menuitem', { name: 'Block' })).toHaveCount(0);
    await expect(menu.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
  });

  test("Block asks first, then hides that user's messages (also new live ones)", async ({
    page,
  }) => {
    const api = await chatSetup(page);
    const menu = await openMenu(page, 'm1');
    await menu.getByRole('menuitem', { name: 'Block' }).click();
    const dialog = page.getByTestId('confirm-user-dialog');
    await expect(dialog).toContainText('Block Neo?');
    await dialog.getByRole('button', { name: 'Yes' }).click();
    await expect(page.getByTestId('chat-message')).toHaveCount(2);
    await expect(page.getByTestId('global-chat')).not.toContainText('Neo');
    expect(api.calls).toEqual([{ method: 'POST', path: '/blocks', body: { userId: 'u-neo' } }]);
    // A new message from Neo arrives live: hidden too.
    await page.evaluate(
      (m) => {
        (
          globalThis as unknown as {
            __drasilGlobalChat: { handlers: Record<string, (m: unknown) => void> };
          }
        ).__drasilGlobalChat.handlers.onMessage!(m);
      },
      { ...HISTORY[0]!, id: 'm5', body: 'Still here', createdAt: T0 + 9000 },
    );
    await page.waitForTimeout(100);
    await expect(page.getByTestId('chat-message')).toHaveCount(2);
  });
});

test.describe('opponent avatar menu (online game)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const GAME_ID = 'g-friends';
  const main = [...FIXTURE_DECK.main];
  const egg = [...FIXTURE_DECK.egg];

  test('click on the opponent avatar: Add friend and Block; own avatar has no menu', async ({
    page,
  }) => {
    const api = await setup(page);
    await installColyseusMock(page, {
      gameId: GAME_ID,
      rps: RPS_DECIDED,
      snapshot: { seq: 9, state: { ...startedGame(main, egg, main, egg), bootStage: 3 } },
      info: {
        gameId: GAME_ID,
        format: 'standard',
        spectators: 0,
        seats: [
          { ...seatInfo('u-neo', 'Neo', 'terriermon', "Neo's deck"), mulliganDecided: true },
          { ...seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'), mulliganDecided: true },
        ],
      },
    });
    // The game mock replaced the seam object: install presence again on top of it.
    await installPresenceMock(page, ONLINE);
    await page.goto(`/game/${GAME_ID}`);
    const button = page.getByTestId('opp-avatar-button');
    await expect(button).toBeVisible();
    await expect(page.getByTestId('player-badge').getByRole('button')).toHaveCount(0);
    await button.click();
    const menu = page.getByRole('menu', { name: 'Player options for Neo' });
    await expect(menu.getByRole('menuitem', { name: 'Add friend' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Block' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/friends-opponent-menu.png` });
    await menu.getByRole('menuitem', { name: 'Add friend' }).click();
    await expect.poll(() => api.calls.length).toBe(1);
    expect(api.calls[0]).toEqual({ method: 'POST', path: '/requests', body: { userId: 'u-neo' } });
    await button.click();
    await expect(
      page
        .getByRole('menu', { name: 'Player options for Neo' })
        .getByRole('menuitem', { name: 'Request sent' }),
    ).toBeDisabled();
    await page.keyboard.press('Escape');
    // Seated in this game: the page-bar panel disables Invite for that reason.
    await pushPresence(page, [
      ...ONLINE.filter((u) => u.id !== 'u1'),
      { ...ME_ONLINE, inGame: true },
    ]);
    await page.getByRole('navigation', { name: 'Page' }).getByTestId('friends-button').click();
    await expect(panel(page).getByRole('button', { name: 'Invite Amy' })).toHaveAttribute(
      'title',
      'Not available during a game',
    );
  });
});
