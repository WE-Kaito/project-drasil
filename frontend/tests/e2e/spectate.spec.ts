import {
  applyAction,
  indexCards,
  redactForSpectator,
  resolveCard,
  type GameState,
  type SpectateListing,
  type SpectatorChatMessage,
  type SpectatorUpdate,
} from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import {
  RPS_DECIDED,
  installColyseusMock,
  seatInfo,
  startedGame,
  type GameScenario,
} from './colyseusMock';
import { friend, installFriendsApi, installPresenceMock } from './friendsMock';
import { CARDS, FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';
import { installLobbyMock, pushGames } from './lobbyMock';

/*
 * Spectating (human 2026-11-09, ADR-081): the Spectate window on /game (format filter, rows,
 * password, live list), the friends panel's Spectate button, and the spectator view of a game —
 * both halves read-only opponent-style, "Swap perspective", the ghost count with its list and the
 * chat channels. The room is the colyseus mock; its snapshot is redacted like the server's.
 */

const GAME_ID = 'g-spec';
const ctx = (() => {
  const index = indexCards(CARDS);
  return { catalog: (id: string) => resolveCard(index, id) };
})();

/** Both seats with one face-up stack each and a face-down card under seat 0's; redacted. */
function spectatorState(): GameState {
  let s = startedGame(FIXTURE_DECK.main, FIXTURE_DECK.egg, FIXTURE_DECK.main, FIXTURE_DECK.egg);
  for (const seat of [0, 1] as const) {
    const [a, b] = s.players[seat].hand;
    s = applyAction(
      s,
      { type: 'moveCard', seat, uid: a!.uid, to: { kind: 'newStack' }, faceUp: true },
      ctx,
    ).state;
    if (seat === 0)
      s = applyAction(
        s,
        { type: 'moveCard', seat, uid: b!.uid, to: { kind: 'newStack' }, faceUp: false },
        ctx,
      ).state;
  }
  s = applyAction(s, { type: 'setBootStage', seat: 0, stage: 3 }, ctx).state;
  return redactForSpectator(s, ctx);
}

const spectators = [
  { userId: 'u1', displayName: 'Tamer', avatarId: 'pteromon', discordAvatarUrl: null },
  { userId: 'u-dan', displayName: 'Dan', avatarId: 'guilmon', discordAvatarUrl: null },
];

function scenario(): GameScenario {
  return {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: {
      seq: 10,
      state: spectatorState(),
      log: [],
      chat: [{ id: 'c1', seat: 0, text: 'gl hf', at: Date.UTC(2026, 10, 9, 12, 0) }],
      spectatorChat: [
        {
          id: 's1',
          userId: 'u-dan',
          displayName: 'Dan',
          text: 'Amy is ahead',
          at: Date.UTC(2026, 10, 9, 12, 1),
        },
      ],
    } as GameScenario['snapshot'],
    info: {
      gameId: GAME_ID,
      format: 'standard',
      spectators: 2,
      spectatorList: spectators,
      seats: [
        { ...seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"), mulliganDecided: true },
        { ...seatInfo('u-bob', 'Bob', 'coronamon', "Bob's deck"), mulliganDecided: true },
      ],
    },
  };
}

const player = (userId: string, displayName: string, avatarId: string) => ({
  userId,
  displayName,
  avatarId,
  discordAvatarUrl: null,
});

const GAMES: SpectateListing[] = [
  {
    gameId: GAME_ID,
    title: null,
    format: 'standard',
    players: [player('u-amy', 'Amy', 'elizamon'), player('u-bob', 'Bob', 'coronamon')],
    spectators: 2,
    hasPassword: false,
  },
  {
    gameId: 'g-locked',
    title: "Cat's pauper night",
    format: 'pauper',
    players: [player('u-cat', 'Cat', 'coronamon'), player('u-eve', 'Eve', 'renamon')],
    spectators: 0,
    hasPassword: true,
  },
  {
    gameId: 'g-starter',
    title: null,
    format: 'starter',
    players: [player('u-neo', 'Neo', 'terriermon'), player('u-zed', 'Zed', 'impmon')],
    spectators: 5,
    hasPassword: false,
  },
];

async function openSpectator(page: Page) {
  await loggedIn(page);
  await installColyseusMock(page, scenario());
  await page.goto(`/game/${GAME_ID}`);
  await expect(page.getByTestId('game-board')).toBeVisible();
  await expect(page.getByTestId('spectator-badge')).toBeVisible();
}

const room = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drasilGameSent: unknown[] }).__drasilGameSent);

test.describe('Spectate window on /game', () => {
  for (const width of [1440, 390] as const) {
    test(`lists running games with format, contestants and a lock; filters by format (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await loggedIn(page);
      await installColyseusMock(page, scenario());
      await installLobbyMock(page, { games: GAMES, passwords: { 'g-locked': 'pw' } });
      await page.goto('/game');
      const play = (await page.getByTestId('play-cards').boundingBox())!;
      // the page bar switch: Play | Spectate
      await page.getByRole('switch').first().click();
      await expect(page).toHaveURL(/view=spectate/);
      const window = page.getByTestId('spectate-window');
      await expect(window).toBeVisible();
      // as wide as the Play cards, centred like them (human 2026-11-09)
      const box = (await window.boundingBox())!;
      expect(Math.abs(box.x - play.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.width - play.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(8);
      const rows = window.getByTestId('spectate-row');
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0).getByTestId('spectate-title')).toHaveText('Quick Play');
      await expect(rows.nth(0).getByTestId('spectate-format-label')).toHaveText('Standard');
      await expect(rows.nth(0).getByTestId('spectate-player')).toHaveText(['Amy', 'Bob']);
      await expect(rows.nth(1).getByTestId('spectate-title')).toHaveText("Cat's pauper night");
      await expect(rows.nth(1).getByTestId('spectate-lock')).toBeVisible();
      await expect(rows.nth(2).getByTestId('spectate-format-label')).toHaveText('Starter Matchups');
      // human 2026-11-11: rows 4.5rem; the list area at least 10 rows tall (3 rows here)
      for (const h of await rows.evaluateAll((els) =>
        els.map((e) => e.getBoundingClientRect().height),
      ))
        expect(h).toBeCloseTo(72, 0);
      const area = await window
        .locator('ul')
        .evaluate((ul) => ul.parentElement!.getBoundingClientRect().height);
      expect(Math.abs(area - (10 * 72 + 8))).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${SHOTS}/spectate-window-${width}.png` });

      // the format filter in the title bar
      const filter = window.getByTestId('spectate-format');
      await filter.selectOption('starter');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toHaveAttribute('data-game-id', 'g-starter');
      await filter.selectOption('highlander');
      await expect(window.getByTestId('spectate-empty')).toHaveText(
        'No Highlander games to spectate right now.',
      );
      await filter.selectOption('all');
      // live: the list follows the room list pushes
      await pushGames(page, GAMES.slice(0, 2));
      await expect(rows).toHaveCount(2);

      // a password game asks first, then opens with the password
      await rows
        .nth(1)
        .getByRole('button', { name: /Spectate/ })
        .click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Room password').fill('pw');
      await dialog.getByRole('button', { name: 'Spectate' }).click();
      await expect(page).toHaveURL(/\/game\/g-locked$/);
    });
  }

  test('Spectate opens the game as a spectator', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await installColyseusMock(page, scenario());
    await installLobbyMock(page, { games: GAMES });
    await page.goto('/game?view=spectate');
    await page
      .getByTestId('spectate-row')
      .first()
      .getByRole('button', { name: 'Spectate Quick Play' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`));
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
  });
});

test.describe('spectator view, desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('both halves read-only opponent-style; hidden cards stay backs; no menus, no drags', async ({
    page,
  }) => {
    await openSpectator(page);
    // no own (interactive) zones at all
    for (const id of ['hand', 'deck', 'security', 'battle-area', 'breeding-area'])
      await expect(page.getByTestId(id)).toHaveCount(0);
    for (const prefix of ['opp', 'spec']) {
      await expect(page.getByTestId(`${prefix}-hand`)).toBeVisible();
      await expect(page.getByTestId(`${prefix}-security-count`)).toHaveText('5');
    }
    // the bottom seat (Amy, seat 0): a face-up and a face-down stack; hand cards are backs
    const bottomStacks = page.getByTestId('spec-stack');
    await expect(bottomStacks).toHaveCount(2);
    await expect(bottomStacks.nth(0).locator('img[data-card-id]')).toHaveCount(1);
    await expect(bottomStacks.nth(1).locator('img[data-card-id]')).toHaveCount(0);
    await expect(page.getByTestId('spec-hand').locator('img[data-card-id]')).toHaveCount(0);
    await expect(page.getByTestId('spec-name')).toHaveText('Amy');
    await expect(page.getByTestId('opp-name')).toHaveText('Bob');
    // the memory gauge and the phase take no clicks
    await expect(page.getByRole('button', { name: 'Memory 3' }).first()).toBeDisabled();
    await expect(page.getByTestId('phase')).toBeDisabled();
    // no context menu
    await bottomStacks.nth(0).locator('img').first().click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    // no Surrender / Rematch for spectators
    await expect(page.getByRole('button', { name: /Surrender/ })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/spectator-board.png` });
  });

  test('a redacted update moves a card; the trash opens read-only for both seats', async ({
    page,
  }) => {
    await openSpectator(page);
    const state = spectatorState();
    const card = state.players[1].hand[0]!;
    const update: SpectatorUpdate = {
      seq: 11,
      action: { type: 'moveCard', seat: 1, uid: card.uid, to: { kind: 'newStack' }, faceUp: true },
      patch: {
        players: [
          {},
          {
            hand: state.players[1].hand.slice(1),
            battleArea: [
              ...state.players[1].battleArea,
              {
                id: 'st-new',
                cards: [{ ...card, cardId: 'BT1-009', faceUp: true }],
                linked: [],
                suspended: false,
              },
            ],
          },
        ],
        rest: {},
      },
      entry: null,
    };
    await page.evaluate(
      (u) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSpectate(u: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSpectate(u),
      update,
    );
    await expect(page.getByTestId('opp-stack')).toHaveCount(2);
    await page.getByTestId('spec-trash').click();
    await expect(page.getByTestId('spec-trash-list')).toBeVisible();
  });

  test('Swap perspective flips the seats; the ghost count opens the spectator list', async ({
    page,
  }) => {
    await openSpectator(page);
    await expect(page.getByTestId('game-players')).toHaveText('Amy vs Bob');
    await page.getByTestId('swap-perspective').click();
    await expect(page.getByTestId('game-players')).toHaveText('Bob vs Amy');
    await expect(page.getByTestId('spec-name')).toHaveText('Bob');
    await expect(page.getByTestId('opp-name')).toHaveText('Amy');
    await expect(page.getByTestId('opp-stack')).toHaveCount(2);
    await expect(page.getByTestId('spec-stack')).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/spectator-swapped.png` });

    const ghost = page.getByTestId('spectator-count');
    await expect(ghost).toHaveText('2');
    await expect(ghost).toHaveAccessibleName('2 spectators');
    await ghost.click();
    await expect(page.getByTestId('spectator-row')).toHaveText(['Tamer', 'Dan']);
    await page.screenshot({ path: `${SHOTS}/spectator-ghost-list.png` });
    // live: a new info updates the count
    await page.evaluate(
      (info) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onInfo(i: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onInfo(info),
      { ...scenario().info, spectators: 1, spectatorList: spectators.slice(0, 1) },
    );
    await expect(page.getByTestId('spectator-row')).toHaveText(['Tamer']);
    await expect(ghost).toHaveText('1');
  });

  test("chat channels: players' chat read-only, spectators' chat writable", async ({ page }) => {
    await openSpectator(page);
    await page.getByTestId('comms-side-tab').click();
    const channel = page.getByTestId('chat-channel');
    await expect(channel).toHaveAttribute('data-channel', 'players');
    await expect(page.getByTestId('chat-message')).toHaveText([/gl hf/]);
    await expect(page.getByRole('textbox', { name: 'Chat message' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();
    await page
      .getByTestId('comms-window')
      .screenshot({ path: `${SHOTS}/spectator-chat-players.png` });

    await channel.click();
    await expect(channel).toHaveAttribute('data-channel', 'spectators');
    await expect(page.getByTestId('spectator-chat-message')).toHaveText([/Amy is ahead/]);
    const input = page.getByRole('textbox', { name: 'Chat message' });
    await expect(input).toBeEnabled();
    await input.fill('wow');
    await input.press('Enter');
    await expect.poll(() => room(page)).toContainEqual({ spectatorChat: 'wow' });
    const echo: SpectatorChatMessage = {
      id: 's2',
      userId: 'u1',
      displayName: 'Tamer',
      text: 'wow',
      at: Date.now(),
    };
    await page.evaluate(
      (m) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSpectatorChat(m: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSpectatorChat(m),
      echo,
    );
    await expect(page.getByTestId('spectator-chat-message').last()).toHaveAttribute(
      'data-mine',
      'true',
    );
    await page
      .getByTestId('comms-window')
      .screenshot({ path: `${SHOTS}/spectator-chat-spectators.png` });
    // nothing went to the players' chat
    expect(await room(page)).not.toContainEqual({ chat: 'wow' });
  });
});

test.describe('spectator chat menu (ADR-084)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("another spectator's message: Add friend, Block, Report (spectatorChat); none on own", async ({
    page,
  }) => {
    await installFriendsApi(page, {});
    const bodies: unknown[] = [];
    await page.route('**/api/reports', (route) => {
      bodies.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, body: '' });
    });
    await openSpectator(page);
    await page.getByTestId('comms-side-tab').click();
    await page.getByTestId('chat-channel').click();
    const dan = page.getByTestId('spectator-chat-message').filter({ hasText: 'Amy is ahead' });
    await dan.click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Options for Dan' });
    await expect(menu.getByRole('menuitem')).toHaveText(['Add friend', 'Block', 'Report']);
    await page.getByTestId('comms-window').screenshot({ path: `${SHOTS}/spectator-chat-menu.png` });
    await menu.getByRole('menuitem', { name: 'Report' }).click();
    await expect(page.getByRole('heading', { name: 'Report Dan' })).toBeVisible();
    const dialog = page.getByTestId('report-dialog');
    await dialog.getByText('Spam', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByTestId('report-notice')).toHaveText('Thank you, your report was sent.');
    expect(bodies).toEqual([
      { userId: 'u-dan', reason: 'Spam', context: 'spectatorChat', ref: `${GAME_ID}/s1` },
    ]);
    await dialog.getByRole('button', { name: 'Close' }).click();

    // an own message has no menu (the browser's own menu stays)
    await page.evaluate(
      (m) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSpectatorChat(m: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSpectatorChat(m),
      { id: 's2', userId: 'u1', displayName: 'Tamer', text: 'mine', at: Date.now() },
    );
    const own = page.getByTestId('spectator-chat-message').filter({ hasText: 'mine' });
    await expect(own).toHaveAttribute('data-mine', 'true');
    await own.click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true });

    test('a long press opens the same menu', async ({ page }) => {
      await installFriendsApi(page, {});
      await openSpectator(page);
      await page.getByTestId('comms-side-tab').click();
      await page.getByTestId('chat-channel').click();
      const dan = page.getByTestId('spectator-chat-message').filter({ hasText: 'Amy is ahead' });
      const b = (await dan.boundingBox())!;
      const [x, y] = [b.x + 10, b.y + b.height - 8];
      // a touch pointer held for the long-press time (no movement)
      await dan.dispatchEvent('pointerdown', {
        pointerType: 'touch',
        clientX: x,
        clientY: y,
        bubbles: true,
      });
      await page.waitForTimeout(650);
      await dan.dispatchEvent('pointerup', { pointerType: 'touch', clientX: x, clientY: y });
      await expect(
        page.getByRole('menu', { name: 'Options for Dan' }).getByRole('menuitem'),
      ).toHaveText(['Add friend', 'Block', 'Report']);
    });
  });
});

test.describe('spectator view, compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('both halves read-only on the tilted table', async ({ page }) => {
    await openSpectator(page);
    await expect(page.getByTestId('spec-hand')).toBeAttached();
    await expect(page.getByTestId('opp-hand')).toBeAttached();
    await expect(page.getByTestId('hand')).toHaveCount(0);
    // no names, no costs of the hidden hand cards
    await expect(page.getByTestId('hand-name')).toHaveCount(0);
    await expect(page.getByTestId('hand-cost')).toHaveCount(0);
    // the memory pointer only shows the value: no drag, no focus stop, pointers pass through
    const pointer = page.getByRole('slider', { name: 'Memory' });
    await expect(pointer).toHaveAttribute('aria-disabled', 'true');
    await expect(pointer).toHaveAttribute('tabindex', '-1');
    await expect(pointer).toHaveCSS('pointer-events', 'none');
    await page.screenshot({ path: `${SHOTS}/spectator-compact-667.png` });
  });
});

test.describe('friends panel Spectate', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a friend in a listed game: Spectate opens it; otherwise disabled with the reason', async ({
    page,
  }) => {
    await loggedIn(page);
    // the mocks share `__drasilColyseusMock`: the game room replaces it, the others extend it
    await installColyseusMock(page, scenario());
    await installPresenceMock(page, [
      { id: 'u1', displayName: 'Tamer', inGame: false },
      { id: 'u-amy', displayName: 'Amy', inGame: true },
      { id: 'u-cat', displayName: 'Cat', inGame: true },
    ]);
    await installFriendsApi(page, {
      friends: [friend('u-amy', 'Amy'), friend('u-cat', 'Cat')],
    });
    await installLobbyMock(page, { games: [GAMES[0]!] });
    await page.goto('/');
    await page.getByTestId('friends-button').first().click();
    const panel = page.getByTestId('friends-panel');
    const cat = panel.getByRole('button', { name: 'Spectate Cat' });
    await expect(cat).toHaveAttribute('aria-disabled', 'true');
    await expect(cat).toHaveAttribute('title', 'This game cannot be spectated');
    const amy = panel.getByRole('button', { name: 'Spectate Amy' });
    await expect(amy).not.toHaveAttribute('aria-disabled', 'true');
    await amy.click();
    await expect(page).toHaveURL(new RegExp(`/game/${GAME_ID}$`));
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
  });
});
