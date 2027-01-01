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
      // human 2026-11-09: the Quick Play and Create room cards side by side (equal width and
      // height) on desktop, stacked on mobile (Quick Play first); the Open rooms window below both
      // at the cards' full width; no divider.
      const cards = (await page.getByTestId('play-cards').boundingBox())!;
      const qp = (await page.getByTestId('quick-play-column').boundingBox())!;
      const create = (await createSection(page).boundingBox())!;
      // (the create region sits inside its tile's 1px border: compare the tile)
      const createTile = (await createSection(page).locator('..').boundingBox())!;
      const list = (await roomList(page).boundingBox())!;
      await expect(page.getByTestId('create-room-divider')).toHaveCount(0);
      // human 2026-11-11: rows 3rem; the list area at least 5 rows tall (2 rows here)
      for (const h of await roomList(page)
        .getByTestId('room-row')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)))
        expect(h).toBeCloseTo(48, 0);
      const area = await roomList(page)
        .locator('ul')
        .evaluate((ul) => ul.parentElement!.getBoundingClientRect().height);
      expect(Math.abs(area - (5 * 48 + 8))).toBeLessThanOrEqual(1);
      if (width > 767) {
        expect(Math.abs(createTile.y - qp.y)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(createTile.height - qp.height)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(createTile.width - qp.width)).toBeLessThanOrEqual(0.5);
        expect(createTile.x).toBeGreaterThan(qp.x + qp.width - 1);
      } else {
        expect(createTile.y).toBeGreaterThanOrEqual(qp.y + qp.height);
        expect(Math.abs(createTile.x - qp.x)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(createTile.width - qp.width)).toBeLessThanOrEqual(0.5);
      }
      expect(Math.abs(qp.x - cards.x)).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(createTile.x + createTile.width - (cards.x + cards.width)),
      ).toBeLessThanOrEqual(0.5);
      expect(list.y).toBeGreaterThanOrEqual(
        Math.max(qp.y + qp.height, createTile.y + createTile.height),
      );
      expect(Math.abs(list.x - cards.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(list.width - cards.width)).toBeLessThanOrEqual(0.5);
      // same container width as before: max-w-screen-md (768) minus the 16 px gutters
      expect(cards.width).toBe(Math.min(width, 768) - 32);
      // two rooms: the window keeps its 5-row minimum (no full-height window)
      expect(list.height).toBeLessThan(340);
      // Create card: one column, top to bottom name, password, format (+ rule), the two switch
      // rows (label + right-aligned switch), the full-width Create button at the card's bottom.
      const box = async (loc: ReturnType<Page['getByTestId']>) => (await loc.boundingBox())!;
      const section = createSection(page);
      await expect(page.getByTestId('create-room-col-left')).toHaveCount(0);
      await expect(page.getByTestId('create-room-col-right')).toHaveCount(0);
      const name = await box(section.getByRole('textbox', { name: 'Room name' }));
      const pw = await box(section.getByLabel('Room password'));
      const fmt = await box(section.getByRole('combobox', { name: 'Room format' }));
      const help = await box(page.getByTestId('create-room-format-help'));
      const spec = await box(section.getByRole('switch', { name: 'Allow spectators' }));
      const priv = await box(section.getByRole('switch', { name: 'Private room' }));
      const btn = await box(section.getByRole('button', { name: 'Create room' }));
      expect(pw.y).toBeGreaterThanOrEqual(name.y + name.height);
      expect(fmt.y).toBeGreaterThanOrEqual(pw.y + pw.height);
      expect(help.y).toBeGreaterThanOrEqual(fmt.y + fmt.height);
      expect(spec.y).toBeGreaterThanOrEqual(help.y + help.height);
      expect(priv.y).toBeGreaterThanOrEqual(spec.y + spec.height);
      expect(btn.y).toBeGreaterThanOrEqual(priv.y + priv.height);
      // one column: the fields and the button share the card's inner width (16 px padding)
      // (the text inputs sit inset in their glass field: compare the labelled fields)
      const nameField = await box(section.locator('label').filter({ hasText: 'Room name' }));
      const pwField = await box(section.locator('label').filter({ hasText: 'Password' }));
      for (const b of [nameField, pwField, fmt, btn]) {
        expect(Math.abs(b.x - (create.x + 16))).toBeLessThanOrEqual(1);
        expect(Math.abs(b.x + b.width - (create.x + create.width - 16))).toBeLessThanOrEqual(1);
      }
      // the switches at the right edge
      for (const b of [spec, priv])
        expect(create.x + create.width - 16 - (b.x + b.width)).toBeLessThan(8);
      // the button at the card's bottom
      expect(Math.abs(create.y + create.height - 16 - (btn.y + btn.height))).toBeLessThanOrEqual(1);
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
    const options = page.getByRole('listbox').getByRole('option');
    await expect(options).toHaveText([
      'StandardBan list enabled',
      'UnlimitedNo ban list',
      'HighlanderEach card number only once',
      'PauperOnly C / U rarity',
      'Unlimited + Custom CardsNo ban list, custom cards allowed',
      'Starter MatchupsStarter decks, picked in the room',
    ]);
    await page.screenshot({ path: `${SHOTS}/create-room-format-open-1440.png` });
    await options.nth(3).click();
    await expect(select).toHaveText('Pauper');
    await expect(page.getByTestId('create-room-format-help')).toHaveText('Only C / U rarity');
    await createSection(page).getByRole('button', { name: 'Create room' }).click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    expect(lobby.created).toEqual([
      {
        format: 'pauper',
        visibility: 'public',
        spectatorsAllowed: true,
        title: "Tamer's room",
      },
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
    await page
      .getByRole('listbox')
      .getByRole('option', { name: /^Starter Matchups/ })
      .click();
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

  test('room list window: format filter and "Hide password rooms" in the title bar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setup(page, { rooms: ROOMS });
    await page.goto('/game');
    const list = roomList(page);
    const rows = list.getByTestId('room-row');
    await expect(rows).toHaveCount(2);
    await expect(list.getByRole('heading', { name: 'Open rooms' })).toBeVisible();
    // the window frame (backdrop blur) with the controls right of the title
    await expect(list).toHaveCSS('backdrop-filter', /blur/);
    const heading = (await list.getByRole('heading', { name: 'Open rooms' }).boundingBox())!;
    const filter = list.getByRole('combobox', { name: 'Format' });
    const hide = list.getByRole('checkbox', { name: 'Hide password rooms' });
    await expect(filter).toHaveValue('all');
    await expect(filter.locator('option')).toHaveText([
      'All formats',
      'Standard',
      'Unlimited',
      'Highlander',
      'Pauper',
      'Unlimited + Custom Cards',
      'Starter Matchups',
    ]);
    await expect(hide).not.toBeChecked();
    const filterBox = (await filter.boundingBox())!;
    expect(filterBox.x).toBeGreaterThan(heading.x + heading.width);
    expect(
      Math.abs(filterBox.y + filterBox.height / 2 - (heading.y + heading.height / 2)),
    ).toBeLessThan(4);
    await list.screenshot({ path: `${SHOTS}/room-list-window-1440.png` });

    // format
    await filter.selectOption('starter');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-game-id', 'g-starter');
    await filter.selectOption('highlander');
    await expect(list.getByTestId('room-list-empty')).toHaveText(
      'No open Highlander rooms right now.',
    );
    await filter.selectOption('all');
    // password rooms hidden (the checkbox's label toggles it like a user)
    await list.getByText('Hide password rooms').click();
    await expect(hide).toBeChecked();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-game-id', 'g-open');
    await filter.selectOption('starter');
    await expect(list.getByTestId('room-list-empty')).toHaveText(
      'No open Starter Matchups rooms without a password right now.',
    );
    await filter.selectOption('all');
    await pushRooms(page, [ROOMS[1]!]);
    await expect(list.getByTestId('room-list-empty')).toHaveText(
      'No open rooms without a password right now.',
    );
    await list.getByText('Hide password rooms').click();
    await expect(rows).toHaveCount(1);
    // 14 rooms: the window grows with them, no scrolling
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...ROOMS[0]!, gameId: `g-${i}`, title: `Room ${i}` }));
    const scroll = list.locator('ul').locator('xpath=..');
    const overflows = () =>
      scroll.evaluate((el) => {
        const e = el as unknown as { scrollHeight: number; clientHeight: number };
        return e.scrollHeight > e.clientHeight;
      });
    const areaHeight = () =>
      scroll.evaluate(
        (el) =>
          (el as unknown as { getBoundingClientRect(): { height: number } }).getBoundingClientRect()
            .height,
      );
    await pushRooms(page, many(14));
    await expect(rows).toHaveCount(14);
    expect(Math.abs((await areaHeight()) - (14 * 48 + 8))).toBeLessThanOrEqual(1);
    expect(await overflows()).toBe(false);
    // 24 rooms: the window stops at 20 rows and scrolls inside (human 2026-11-11)
    await pushRooms(page, many(24));
    await expect(rows).toHaveCount(24);
    expect(Math.abs((await areaHeight()) - (20 * 48 + 8))).toBeLessThanOrEqual(1);
    expect(await overflows()).toBe(true);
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
    ).toHaveText([
      'Standard',
      'Unlimited',
      'Highlander',
      'Pauper',
      'Unlimited + Custom Cards',
      'Starter Matchups',
    ]);
    await expect(page.getByRole('radio', { name: 'Pauper' })).toBeChecked();
    // The fixture cards carry no rarity: no deck is Pauper legal, every option disabled, and no
    // deck goes to the room by itself.
    const select = page.getByRole('combobox', { name: 'Deck' });
    await expect(select).toHaveText('Pick a deck');
    await select.click();
    const fixture = page
      .getByRole('listbox')
      .getByRole('option', { name: 'Fixture Deck (not Pauper)' });
    await expect(fixture).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('listbox').getByRole('option', { disabled: false })).toHaveCount(0);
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
    // The LIST button (the dialogs' glass button, scroll icon only) fills the format column
    // between the inner box's top rim and the format icons, with a small padding around it, and
    // opens the deck dialog.
    const tile = page.getByTestId('lobby-deck');
    const show = tile.getByRole('button', { name: 'View deck' });
    await expect(show).toHaveText('');
    await expect(show.locator('svg[data-icon="scroll"]')).toHaveCount(1);
    const sb = (await show.boundingBox())!;
    const grid = (await tile.getByTestId('deck-panel-grid').boundingBox())!;
    const icons = (await tile.getByTestId('deck-formats').boundingBox())!;
    // 6 px below the rim, 5 px above the icons, centred over them, clear of the right rim
    expect(Math.round(sb.y - grid.y)).toBe(6);
    expect(Math.round(icons.y - (sb.y + sb.height))).toBe(5);
    expect(Math.abs(sb.x + sb.width / 2 - (icons.x + icons.width / 2))).toBeLessThanOrEqual(1);
    expect(grid.x + grid.width - (sb.x + sb.width)).toBeGreaterThanOrEqual(4);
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

  test('as the leader: visibility, spectators and password editable like Create room', async ({
    page,
  }) => {
    // human 2026-11-11: an invited room (private, defaults) gets every setting in the lobby.
    await setup(page, { lobbies: [lobbyStatus('g1', { visibility: 'private' })] });
    await page.goto('/game/g1');
    const settings = page.getByRole('group', { name: 'Room settings' });
    await expect(settings).toBeVisible();
    const priv = settings.getByRole('switch', { name: 'Private room' });
    const spectators = settings.getByRole('switch', { name: 'Allow spectators' });
    await expect(priv).toHaveAttribute('aria-checked', 'true');
    await expect(spectators).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('lobby-password-state')).toHaveText('(none)');
    await expect(settings.getByRole('button', { name: 'Remove' })).toHaveCount(0);
    const set = settings.getByRole('button', { name: 'Set' });
    await expect(set).toBeDisabled();
    // Nothing is predicted: the switches send, the room's echo moves them.
    await priv.click();
    await spectators.click();
    const password = settings.getByLabel('Room password');
    await expect(password).toHaveAttribute('type', 'password');
    await password.fill('s3cret');
    await set.click();
    await expect(password).toHaveValue('');
    await expect
      .poll(async () => (await lobbySent(page)).slice(-3))
      .toEqual([
        { kind: 'visibility', visibility: 'public' },
        { kind: 'spectators', spectatorsAllowed: false },
        { kind: 'password', password: 's3cret' },
      ]);
    await pushLobby(
      page,
      lobbyStatus('g1', { visibility: 'public', spectatorsAllowed: false, hasPassword: true }),
    );
    await expect(priv).toHaveAttribute('aria-checked', 'false');
    await expect(spectators).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('lobby-visibility')).toHaveText('Public');
    await expect(page.getByTestId('lobby-spectators')).toHaveText('No spectators');
    await expect(page.getByTestId('lobby-password')).toHaveText('Password');
    await expect(page.getByTestId('lobby-password-state')).toHaveText('(set)');
    await page.waitForTimeout(300); // the switches' transition
    await page.screenshot({ path: `${SHOTS}/custom-rooms-lobby-edit-settings.png` });
    // Change (Enter) and remove.
    await password.fill('other');
    await password.press('Enter');
    await settings.getByRole('button', { name: 'Remove' }).click();
    await expect
      .poll(async () => (await lobbySent(page)).slice(-2))
      .toEqual([
        { kind: 'password', password: 'other' },
        { kind: 'password', password: null },
      ]);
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
    await expect(page.getByTestId('lobby-settings')).toHaveCount(0);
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

  test('Invite: the new room shows its lobby without a board flash first', async ({ page }) => {
    await setup(page, {
      createdId: 'g-new',
      lobbies: [lobbyStatus('g-new', { visibility: 'private' })],
    });
    // Records every board that ever reaches the DOM, however briefly (bug 2026-11-11: the idle
    // session before the join rendered the board for a moment).
    await page.addInitScript(`
      window.__drasilBoardSeen = 0;
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="game-board"]')) window.__drasilBoardSeen += 1;
      }).observe(document, { childList: true, subtree: true });
    `);
    await page.goto('/game');
    await openPanel(page);
    await page.getByRole('button', { name: 'Invite Amy' }).click();
    await expect(page).toHaveURL(/\/game\/g-new$/);
    await expect(page.getByTestId('lobby-stage')).toBeVisible();
    expect(
      await page.evaluate(
        () => (globalThis as unknown as { __drasilBoardSeen: number }).__drasilBoardSeen,
      ),
    ).toBe(0);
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
