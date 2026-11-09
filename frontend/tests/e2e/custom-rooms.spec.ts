import { expect, test, type Page } from '@playwright/test';
import { seatInfo } from './colyseusMock';
import {
  friend,
  installFriendsApi,
  installPresenceMock,
  presenceSent,
  pushPresenceEvent,
  type PresenceEntry,
} from './friendsMock';
import { SHOTS, loggedIn } from './gameFixtures';
import {
  closeLobby,
  installLobbyMock,
  invite,
  lobbyJoinPasswords,
  lobbyParticipant,
  lobbySent,
  lobbyStatus,
  pushInfo,
  pushLobby,
  pushRooms,
} from './lobbyMock';

/*
 * Custom rooms (ADR-078): the create section and the live room list on /game, the lobby stage on
 * /game/:id (leader and guest), the closed-lobby dialogs and invites in the friends panel. The
 * server's part comes from lobbyMock.ts / friendsMock.ts.
 */

const ME: PresenceEntry = { id: 'u1', displayName: 'Tamer', inGame: false };
const ONLINE: PresenceEntry[] = [ME, { id: 'u-amy', displayName: 'Amy', inGame: false }];

const ROOMS = [
  {
    gameId: 'g-open',
    title: 'Friday night',
    leaderName: 'Amy',
    format: 'standard' as const,
    players: 1,
    spectators: 2,
    hasPassword: false,
    spectatorsAllowed: true,
  },
  {
    gameId: 'g-starter',
    title: "Bob's room",
    leaderName: 'Bob',
    format: 'starter' as const,
    players: 1,
    spectators: 0,
    hasPassword: true,
    spectatorsAllowed: false,
  },
];

async function setup(
  page: Page,
  options: Parameters<typeof installLobbyMock>[1] = {},
  presence: PresenceEntry[] = ONLINE,
) {
  await loggedIn(page);
  await installPresenceMock(page, presence);
  const friends = await installFriendsApi(page, {
    friends: [friend('u-amy', 'Amy'), friend('u-bob', 'Bob')],
  });
  const lobby = await installLobbyMock(page, options);
  return { friends, lobby };
}

const createSection = (page: Page) => page.getByRole('region', { name: 'Create room' });
const roomList = (page: Page) => page.getByRole('region', { name: 'Open rooms' });
const participants = (page: Page) => page.getByRole('list', { name: 'Participants' });

test.describe('/game: create section and room list', () => {
  for (const width of [1440, 390]) {
    test(`layout at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
      await setup(page, { rooms: ROOMS });
      await page.goto('/game');
      await expect(createSection(page)).toBeVisible();
      await expect(roomList(page).getByTestId('room-row')).toHaveCount(2);
      // Below the Quick Play section.
      const qp = (await page.getByTestId('play-view').boundingBox())!;
      const create = (await createSection(page).boundingBox())!;
      const list = (await roomList(page).boundingBox())!;
      expect(create.y).toBeGreaterThanOrEqual(qp.y + qp.height - 1);
      expect(list.y).toBeGreaterThanOrEqual(create.y + create.height - 1);
      // Create card (human 2026-11-09): left format + spectators, middle name + password,
      // right private + Create; three columns on desktop, stacked on mobile.
      const box = async (loc: ReturnType<Page['getByTestId']>) => (await loc.boundingBox())!;
      const section = createSection(page);
      const [l, m, r] = [
        await box(page.getByTestId('create-room-col-left')),
        await box(page.getByTestId('create-room-col-middle')),
        await box(page.getByTestId('create-room-col-right')),
      ];
      const fmt = await box(section.getByRole('combobox', { name: 'Room format' }));
      const spec = await box(section.getByRole('switch', { name: 'Allow spectators' }));
      const name = await box(section.getByRole('textbox', { name: 'Room name' }));
      const pw = await box(section.getByLabel('Room password'));
      const priv = await box(section.getByRole('switch', { name: 'Private room' }));
      const btn = await box(section.getByRole('button', { name: 'Create room' }));
      // within each column: the second control below the first
      expect(spec.y).toBeGreaterThanOrEqual(fmt.y + fmt.height);
      expect(pw.y).toBeGreaterThanOrEqual(name.y + name.height);
      expect(btn.y).toBeGreaterThanOrEqual(priv.y + priv.height);
      if (width > 767) {
        expect(Math.abs(l.y - m.y)).toBeLessThan(2);
        expect(Math.abs(m.y - r.y)).toBeLessThan(2);
        expect(l.x + l.width).toBeLessThanOrEqual(m.x + 1);
        expect(m.x + m.width).toBeLessThanOrEqual(r.x + 1);
        expect(btn.x + btn.width).toBeGreaterThan(create.x + (create.width * 2) / 3);
      } else {
        expect(m.y).toBeGreaterThanOrEqual(l.y + l.height - 1);
        expect(r.y).toBeGreaterThanOrEqual(m.y + m.height - 1);
      }
      // no horizontal overflow
      for (const b of [l, m, r])
        expect(b.x + b.width).toBeLessThanOrEqual(create.x + create.width + 1);
      await expect(section.getByRole('textbox', { name: 'Room name' })).toHaveValue("Tamer's room");
      await expect(page.getByTestId('create-room-format-help')).toHaveText('Ban list enabled');
      await page.screenshot({ path: `${SHOTS}/custom-rooms-game-${width}.png`, fullPage: true });
      await createSection(page).screenshot({ path: `${SHOTS}/create-room-${width}.png` });
    });
  }

  test('create: the format select lists the deck formats with their rules, then Starter', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { lobby } = await setup(page, {
      createdId: 'g-new',
      lobbies: [lobbyStatus('g-new', { format: 'pauper' })],
    });
    await page.goto('/game');
    const select = createSection(page).getByRole('combobox', { name: 'Room format' });
    await expect(select).toHaveText('Standard');
    await select.click();
    const options = page.getByRole('option');
    await expect(options).toHaveText([
      'StandardBan list enabled',
      'UnlimitedNo ban list',
      'HighlanderEach card number only once',
      'PauperOnly C / U rarity',
      'Starter MatchupsStarter decks, picked in the room',
    ]);
    await page.screenshot({ path: `${SHOTS}/create-room-format-open-1440.png` });
    await options.nth(3).click();
    await expect(select).toHaveText('Pauper');
    await expect(page.getByTestId('create-room-format-help')).toHaveText('Only C / U rarity');
    await createSection(page).getByRole('button', { name: 'Create room' }).click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    expect(lobby.created).toEqual([
      { format: 'pauper', visibility: 'public', spectatorsAllowed: true, title: "Tamer's room" },
    ]);
  });

  test('create: name, password, spectators, private; POST and open the room', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { lobby } = await setup(page, {
      createdId: 'g-new',
      lobbies: [
        lobbyStatus('g-new', {
          title: 'Friday night',
          visibility: 'private',
          spectatorsAllowed: false,
          hasPassword: true,
        }),
      ],
    });
    await page.goto('/game');
    const section = createSection(page);
    const priv = section.getByRole('switch', { name: 'Private room' });
    await expect(priv).toHaveAttribute('aria-checked', 'false');
    await priv.click();
    await expect(priv).toHaveAttribute('aria-checked', 'true');
    const spectators = section.getByRole('switch', { name: 'Allow spectators' });
    await expect(spectators).toHaveAttribute('aria-checked', 'true');
    await spectators.click();
    await expect(spectators).toHaveAttribute('aria-checked', 'false');
    await section.getByRole('textbox', { name: 'Room name' }).fill('Friday night');
    const password = section.getByLabel('Room password');
    await expect(password).toHaveAttribute('type', 'password');
    await password.fill('s3cret');
    await section.getByRole('combobox', { name: 'Room format' }).click();
    await page.getByRole('option', { name: /^Starter Matchups/ }).click();
    await section.screenshot({ path: `${SHOTS}/create-room-filled-1440.png` });
    await section.getByRole('button', { name: 'Create room' }).click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    expect(lobby.created).toEqual([
      {
        format: 'starter',
        visibility: 'private',
        spectatorsAllowed: false,
        title: 'Friday night',
        password: 's3cret',
      },
    ]);
    // the lobby shows the settings; without spectators there is no Spectate button
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    await expect(page.getByTestId('lobby-visibility')).toHaveText('Private');
    await expect(page.getByTestId('lobby-spectators')).toHaveText('No spectators');
    await expect(page.getByTestId('lobby-password')).toHaveText('Password');
    await expect(page.getByRole('button', { name: 'Spectate' })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/custom-rooms-lobby-settings.png` });
  });

  test('room list: a lock on password rooms; Join asks for the password', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setup(page, {
      rooms: ROOMS,
      lobbies: [lobbyStatus('g-starter', { hasPassword: true, spectatorsAllowed: false })],
      passwords: { 'g-starter': 'pw' },
    });
    await page.goto('/game');
    const rows = roomList(page).getByTestId('room-row');
    await expect(rows.nth(0).getByTestId('room-lock')).toHaveCount(0);
    await expect(rows.nth(1).getByTestId('room-lock')).toBeVisible();
    await expect(rows.nth(1).getByLabel('No spectators')).toBeVisible();
    await rows.nth(1).getByRole('button', { name: "Join Bob's room" }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('This room needs a password.');
    await expect(dialog.getByRole('button', { name: 'Join' })).toBeDisabled();
    await page.screenshot({ path: `${SHOTS}/room-list-password-dialog.png` });
    // a wrong password: the room refuses
    await dialog.getByLabel('Room password').fill('nope');
    await dialog.getByRole('button', { name: 'Join' }).click();
    await expect(page).toHaveURL(/\/game\/g-starter$/);
    await expect(page.getByRole('alert')).toContainText('Wrong room password.');
    expect(await lobbyJoinPasswords(page)).toEqual(['nope']);
    // back, the right one
    await page.goto('/game');
    await roomList(page).getByRole('button', { name: "Join Bob's room" }).click();
    await page.getByRole('dialog').getByLabel('Room password').fill('pw');
    await page.getByRole('dialog').getByLabel('Room password').press('Enter');
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    expect(await lobbyJoinPasswords(page)).toEqual(['pw']);
  });

  test('room list: live updates and Join opens the room', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setup(page, { rooms: ROOMS, lobbies: [lobbyStatus('g-open', { leaderId: 'u-amy' })] });
    await page.goto('/game');
    const row = roomList(page).locator('[data-testid="room-row"][data-game-id="g-open"]');
    await expect(row).toContainText('Friday night');
    await expect(row).toContainText('Amy · Standard');
    await expect(row.getByLabel('1 of 2 players')).toHaveText('1/2');
    await expect(row.getByLabel('2 spectators')).toHaveText('2');
    await pushRooms(page, []);
    await expect(roomList(page)).toContainText('No open rooms right now.');
    await pushRooms(page, ROOMS);
    await row.getByRole('button', { name: 'Join Friday night' }).click();
    await expect(page).toHaveURL(/\/game\/g-open$/);
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
  });

  test('in a running game: no new rooms, no joins', async ({ page }) => {
    await setup(page, { rooms: ROOMS }, [{ ...ME, inGame: true }]);
    await page.goto('/game');
    await expect(createSection(page).getByRole('button', { name: 'Create room' })).toBeDisabled();
    await expect(roomList(page).getByRole('button', { name: 'Join Friday night' })).toBeDisabled();
  });
});

test.describe('lobby stage', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('as the leader: title, participants, kick, deck, start rules', async ({ page }) => {
    await setup(page, {
      lobbies: [
        lobbyStatus('g1', {
          participants: [
            lobbyParticipant('u1', 'Tamer', 'player'),
            lobbyParticipant('u-cat', 'Cat', 'spectator'),
          ],
        }),
      ],
    });
    await page.goto('/game/g1');
    const stage = page.getByTestId('lobby-stage');
    await expect(stage).toBeVisible();
    // Title in the page bar, editable.
    const title = page.getByRole('textbox', { name: 'Room title' });
    await expect(title).toHaveValue("Tamer's room");
    await title.fill('Friday night');
    await title.press('Enter');
    // Participants: crown on the leader, roles, kick for others only.
    const rows = participants(page).getByTestId('lobby-participant');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByTestId('lobby-leader')).toBeVisible();
    await expect(rows.nth(0).getByTestId('lobby-role')).toHaveText('Player');
    await expect(rows.nth(1).getByTestId('lobby-role')).toHaveText('Spectator');
    await expect(rows.nth(0).getByRole('button', { name: /Remove/ })).toHaveCount(0);
    await rows.nth(1).getByRole('button', { name: 'Remove Cat' }).click();
    // Deck: the preselected deck goes to the room by itself.
    await expect(page.getByRole('combobox', { name: 'Deck' })).toContainText('Fixture Deck');
    // Start: disabled until two players with legal decks.
    const start = page.getByTestId('lobby-start');
    await expect(start).toBeDisabled();
    await expect(page.getByTestId('lobby-hint')).toHaveText('Two players are needed.');
    // (the deck may go out before or after the title / kick: the decks load in parallel)
    await expect.poll(async () => (await lobbySent(page)).length).toBe(3);
    expect(await lobbySent(page)).toEqual(
      expect.arrayContaining([
        { kind: 'title', title: 'Friday night' },
        { kind: 'kick', userId: 'u-cat' },
        { kind: 'deck', deckKey: 'mine:d1' },
      ]),
    );
    await pushLobby(
      page,
      lobbyStatus('g1', {
        title: 'Friday night',
        participants: [
          lobbyParticipant(
            'u1',
            'Tamer',
            'player',
            { name: 'Fixture Deck', eligible: true },
            'mine:d1',
          ),
          lobbyParticipant('u-bob', 'Bob', 'player', { name: 'Bob deck', eligible: false }),
        ],
      }),
    );
    await expect(title).toHaveValue('Friday night');
    await expect(start).toBeDisabled();
    await expect(page.getByTestId('lobby-hint')).toHaveText(
      'Both players need a deck allowed in Standard.',
    );
    await expect(participants(page).getByTestId('lobby-deck-state').nth(1)).toHaveText(
      /Bob deck \(not Standard\)/,
    );
    await pushLobby(
      page,
      lobbyStatus('g1', {
        title: 'Friday night',
        participants: [
          lobbyParticipant(
            'u1',
            'Tamer',
            'player',
            { name: 'Fixture Deck', eligible: true },
            'mine:d1',
          ),
          lobbyParticipant('u-bob', 'Bob', 'player', { name: 'Bob deck', eligible: true }),
          lobbyParticipant('u-cat', 'Cat', 'spectator'),
        ],
      }),
    );
    await expect(start).toBeEnabled();
    await page.waitForTimeout(400); // the button's enable transition
    await page.screenshot({ path: `${SHOTS}/custom-rooms-lobby-leader.png` });
    await start.click();
    await expect.poll(async () => (await lobbySent(page)).at(-1)).toEqual({ kind: 'start' });

    // The room starts: the normal game flow (rock-paper-scissors) takes over.
    await pushLobby(page, lobbyStatus('g1', { started: true }));
    await pushInfo(page, {
      gameId: 'g1',
      format: 'standard',
      seats: [
        seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'),
        seatInfo('u-bob', 'Bob', 'gabumon', 'Bob deck'),
      ],
      spectators: 1,
    });
    await expect(page.getByTestId('rps-stage')).toBeVisible();
    await expect(stage).toHaveCount(0);
  });

  test('a deck format room: the deck select disables decks not allowed in it (ADR-080)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setup(page, {
      lobbies: [
        lobbyStatus('g1', {
          format: 'pauper',
          participants: [lobbyParticipant('u1', 'Tamer', 'player')],
        }),
      ],
    });
    await page.goto('/game/g1');
    // the format pills: the four deck formats, then Starter Matchups
    await expect(
      page.getByRole('radiogroup', { name: 'Format' }).getByTestId('pill-radio'),
    ).toHaveText(['Standard', 'Unlimited', 'Highlander', 'Pauper', 'Starter Matchups']);
    await expect(page.getByRole('radio', { name: 'Pauper' })).toBeChecked();
    // The fixture cards carry no rarity: no deck is Pauper legal, every option disabled, and no
    // deck goes to the room by itself.
    const select = page.getByRole('combobox', { name: 'Deck' });
    await expect(select).toHaveText('Pick a deck');
    await select.click();
    const fixture = page.getByRole('option', { name: 'Fixture Deck (not Pauper)' });
    await expect(fixture).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('option', { disabled: false })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/custom-rooms-lobby-pauper-select.png` });
    await page.keyboard.press('Escape');
    expect(
      ((await lobbySent(page)) as { kind?: string }[]).filter((r) => r.kind === 'deck'),
    ).toEqual([]);

    // Unlimited: the fixture deck is allowed, preselected and sent.
    await pushLobby(
      page,
      lobbyStatus('g1', {
        format: 'unlimited',
        participants: [lobbyParticipant('u1', 'Tamer', 'player')],
      }),
    );
    await expect(select).toContainText('Fixture Deck');
    await expect
      .poll(async () =>
        ((await lobbySent(page)) as { kind?: string }[]).filter((r) => r.kind === 'deck'),
      )
      .toEqual([{ kind: 'deck', deckKey: 'mine:d1' }]);
    // The SHOW button sits in the tile above the format icons and opens the deck dialog.
    const tile = page.getByTestId('lobby-deck');
    const show = tile.getByRole('button', { name: 'View deck' });
    await expect(show).toHaveText('SHOW');
    const sb = (await show.boundingBox())!;
    const icons = (await tile.getByTestId('deck-formats').boundingBox())!;
    expect(sb.y + sb.height).toBeLessThanOrEqual(icons.y + 1);
    expect(Math.abs(sb.x + sb.width / 2 - (icons.x + icons.width / 2))).toBeLessThan(3);
    await tile.screenshot({ path: `${SHOTS}/lobby-deck-tile-show.png` });
    await show.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('Starter Matchups: no deck, the Starter card; Start needs only two players', async ({
    page,
  }) => {
    await setup(page, {
      lobbies: [
        lobbyStatus('g1', {
          format: 'starter',
          participants: [
            lobbyParticipant('u1', 'Tamer', 'player'),
            lobbyParticipant('u-bob', 'Bob', 'player'),
          ],
        }),
      ],
    });
    await page.goto('/game/g1');
    await expect(page.getByTestId('starter-card')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Deck' })).toHaveCount(0);
    await expect(page.getByTestId('lobby-start')).toBeEnabled();
    // Format pills: the leader may switch.
    await page.getByRole('radiogroup', { name: 'Format' }).getByText('Standard').click();
    await expect
      .poll(async () => (await lobbySent(page)).at(-1))
      .toEqual({ kind: 'format', format: 'standard' });
  });

  test('as a guest: read-only title, no kick / start, switch to spectator', async ({ page }) => {
    await setup(page, {
      lobbies: [
        lobbyStatus('g2', {
          title: 'Friday night',
          leaderId: 'u-amy',
          participants: [
            lobbyParticipant('u-amy', 'Amy', 'player', { name: 'Amy deck', eligible: true }),
            lobbyParticipant('u1', 'Tamer', 'player'),
          ],
        }),
      ],
    });
    await page.goto('/game/g2');
    await expect(page.getByTestId('lobby-title')).toHaveText('Friday night');
    await expect(page.getByRole('textbox', { name: 'Room title' })).toHaveCount(0);
    await expect(participants(page).getByRole('button', { name: /Remove/ })).toHaveCount(0);
    await expect(page.getByTestId('lobby-start')).toHaveCount(0);
    await expect(page.getByTestId('lobby-hint')).toHaveText('Waiting for the leader to start.');
    await expect(
      page.getByRole('radiogroup', { name: 'Format' }).getByRole('radio').first(),
    ).toBeDisabled();
    await page.screenshot({ path: `${SHOTS}/custom-rooms-lobby-guest.png` });
    await page.getByRole('button', { name: 'Spectate' }).click();
    await expect
      .poll(async () => (await lobbySent(page)).at(-1))
      .toEqual({ kind: 'role', role: 'spectator' });
  });

  test('the leader leaving: back to /game with "The lobby was closed."', async ({ page }) => {
    await setup(page, { lobbies: [lobbyStatus('g2', { leaderId: 'u-amy' })] });
    await page.goto('/game/g2');
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    await closeLobby(page, 'dissolved');
    await expect(page).toHaveURL(/\/game$/);
    const dialog = page.getByTestId('lobby-closed-dialog');
    await expect(dialog).toContainText('The lobby was closed.');
    await page.screenshot({ path: `${SHOTS}/custom-rooms-dissolved.png` });
    await dialog.getByRole('button', { name: 'OK' }).click();
    await expect(dialog).toBeHidden();
  });

  test('kicked: back to /game with "You were removed from the lobby."', async ({ page }) => {
    await setup(page, { lobbies: [lobbyStatus('g2', { leaderId: 'u-amy' })] });
    await page.goto('/game/g2');
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    await closeLobby(page, 'kicked');
    await expect(page).toHaveURL(/\/game$/);
    await expect(page.getByTestId('lobby-closed-dialog')).toContainText(
      'You were removed from the lobby.',
    );
  });

  test('leaving the lobby asks nothing', async ({ page }) => {
    await setup(page, { lobbies: [lobbyStatus('g1')] });
    await page.goto('/game/g1');
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Page' })
      .getByRole('button', { name: 'Back' })
      .click();
    await expect(page).toHaveURL(/\/game$/);
    await expect(page.getByTestId('leave-game-dialog')).toHaveCount(0);
  });
});

test.describe('invites in the friends panel', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const openPanel = async (page: Page) => {
    await page.getByTestId('friends-button').first().click();
    await expect(page.getByTestId('friends-panel')).toBeVisible();
  };

  test('a pending invite counts on the badge; Accept opens the room, Decline drops it', async ({
    page,
  }) => {
    await setup(page, { lobbies: [lobbyStatus('g-amy', { leaderId: 'u-amy' })] });
    await page.goto('/game');
    await page.waitForFunction(
      () =>
        !!(globalThis as unknown as { __drasilPresence?: { handlers: unknown } }).__drasilPresence
          ?.handlers,
    );
    await pushPresenceEvent(page, 'onLobbyInvites', {
      invites: [invite('g-amy'), invite('g-other', { id: 'inv-2', fromName: 'Bob' })],
    });
    await expect(page.getByTestId('friends-badge').first()).toHaveText('2');
    await openPanel(page);
    const invites = page.getByTestId('lobby-invite');
    await expect(invites).toHaveCount(2);
    await expect(invites.first()).toContainText("Amy's room · Starter Matchups");
    await page.screenshot({ path: `${SHOTS}/custom-rooms-invite-panel.png` });
    await page.getByRole('button', { name: 'Decline invite from Bob' }).click();
    await expect
      .poll(() => presenceSent(page))
      .toContainEqual({ type: 'inviteDecline', payload: { inviteId: 'inv-2' } });
    await page.getByRole('button', { name: 'Accept invite from Amy' }).click();
    await expect(page).toHaveURL(/\/game\/g-amy$/);
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
  });

  test('Invite: creates a private room, opens it and invites once I am in', async ({ page }) => {
    const { lobby } = await setup(page, {
      createdId: 'g-new',
      lobbies: [lobbyStatus('g-new', { visibility: 'private' })],
    });
    await page.goto('/game');
    await openPanel(page);
    const row = page.locator('[data-testid="friend-row"][data-user-id="u-amy"]');
    const inviteAmy = row.getByRole('button', { name: 'Invite Amy' });
    await expect(inviteAmy).not.toHaveAttribute('aria-disabled', 'true');
    // Bob is offline: no invite.
    await expect(
      page
        .locator('[data-testid="friend-row"][data-user-id="u-bob"]')
        .getByRole('button', { name: 'Invite Bob' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await inviteAmy.click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    expect(lobby.created).toEqual([{ format: 'standard', visibility: 'private' }]);
    await expect
      .poll(() => presenceSent(page))
      .toContainEqual({ type: 'invite', payload: { gameId: 'g-new', userId: 'u-amy' } });
    // In the lobby now: the next invite goes straight into it; the answer shows in the panel.
    await openPanel(page);
    await pushPresenceEvent(page, 'onLobbyInviteResult', { userId: 'u-amy', error: null });
    await expect(page.getByTestId('invite-status')).toHaveText('Invite sent to Amy.');
    await pushPresenceEvent(page, 'onLobbyInviteResult', { userId: 'u-amy', error: 'in_game' });
    await expect(page.getByTestId('invite-status')).toHaveText('This player is in a game.');
  });

  test('seated in a running game: Invite stays disabled', async ({ page }) => {
    await setup(page, {}, [
      { ...ME, inGame: true },
      { id: 'u-amy', displayName: 'Amy', inGame: false },
    ]);
    await page.goto('/game');
    await openPanel(page);
    await expect(page.getByRole('button', { name: 'Invite Amy' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Invite Amy' })).toHaveAttribute(
      'title',
      'Not available during a game',
    );
  });
});
