import { describe, expect, it } from 'vitest';
import {
  LOBBY_TITLE_MAX,
  defaultLobbyTitle,
  CUSTOM_CARDS_NOT_ALLOWED,
  LOBBY_FORMATS,
  LOBBY_PASSWORD_MAX,
  QUICK_PLAY_FORMATS,
  isLobbyFormat,
  isQuickPlayFormat,
  lobbyDeckEligible,
  lobbyDeckFacts,
  lobbyEntryBlocker,
  lobbyFormatDescription,
  lobbyFormatLabel,
  lobbyInviteDecision,
  lobbyJoinRole,
  lobbyListed,
  lobbyPlayMode,
  lobbyPlayerCount,
  lobbyStartBlocker,
  normalizeLobbyPassword,
  normalizeLobbyTitle,
  visibleRooms,
  type DeckFormat,
  type LobbyDeckFacts,
  type LobbyInviteCheck,
  type LobbyListEntry,
} from '../src/index';

/** A deck without custom cards, complete unless it plays nothing. */
const plain = (...allowedFormats: DeckFormat[]): LobbyDeckFacts => ({
  allowedFormats,
  hasCustomCards: false,
  complete: allowedFormats.length > 0,
});

const entry = (gameId: string, patch: Partial<LobbyListEntry> = {}): LobbyListEntry => ({
  listing: {
    gameId,
    title: `${gameId} title`,
    leaderName: 'Amy',
    format: 'standard',
    players: 1,
    spectators: 0,
    hasPassword: false,
    spectatorsAllowed: true,
  },
  visibility: 'public',
  started: false,
  leaderPresent: true,
  participantIds: ['u-amy'],
  createdAt: 1,
  ...patch,
});

describe('lobby titles', () => {
  it('normalizes whitespace and enforces 1..max characters', () => {
    expect(normalizeLobbyTitle('  Friday   night  ')).toBe('Friday night');
    expect(normalizeLobbyTitle('   ')).toBeNull();
    expect(normalizeLobbyTitle(42)).toBeNull();
    expect(normalizeLobbyTitle('x'.repeat(LOBBY_TITLE_MAX))).toHaveLength(LOBBY_TITLE_MAX);
    expect(normalizeLobbyTitle('x'.repeat(LOBBY_TITLE_MAX + 1))).toBeNull();
  });

  it("defaults to <Leader>'s room, cut to the max", () => {
    expect(defaultLobbyTitle('Amy')).toBe("Amy's room");
    expect([...defaultLobbyTitle('n'.repeat(60))]).toHaveLength(LOBBY_TITLE_MAX);
  });
});

describe('password and spectators (human 2026-11-09)', () => {
  it('normalizeLobbyPassword: none, kept as typed, or invalid', () => {
    expect(normalizeLobbyPassword(undefined)).toBeNull();
    expect(normalizeLobbyPassword('')).toBeNull();
    expect(normalizeLobbyPassword(null)).toBeNull();
    expect(normalizeLobbyPassword(' s3cret ')).toBe(' s3cret ');
    expect(normalizeLobbyPassword('x'.repeat(LOBBY_PASSWORD_MAX))).toHaveLength(LOBBY_PASSWORD_MAX);
    expect(normalizeLobbyPassword('x'.repeat(LOBBY_PASSWORD_MAX + 1))).toBeUndefined();
    expect(normalizeLobbyPassword(42)).toBeUndefined();
  });

  const base = {
    password: 'pw' as string | null,
    givenPassword: undefined as unknown,
    admittedOrInvited: false,
    alreadyMember: false,
    spectatorsAllowed: true,
    players: 0,
  };
  it('a password room needs the exact password unless admitted or invited', () => {
    expect(lobbyEntryBlocker(base)).toBe('password');
    expect(lobbyEntryBlocker({ ...base, givenPassword: 'PW' })).toBe('password');
    expect(lobbyEntryBlocker({ ...base, givenPassword: 'pw' })).toBeNull();
    expect(lobbyEntryBlocker({ ...base, admittedOrInvited: true })).toBeNull();
    expect(lobbyEntryBlocker({ ...base, password: null })).toBeNull();
  });

  it('no spectators: full once both seats are taken (members may come back)', () => {
    const open = { ...base, password: null, spectatorsAllowed: false };
    expect(lobbyEntryBlocker({ ...open, players: 1 })).toBeNull();
    expect(lobbyEntryBlocker({ ...open, players: 2 })).toBe('full');
    expect(lobbyEntryBlocker({ ...open, players: 2, alreadyMember: true })).toBeNull();
    expect(lobbyEntryBlocker({ ...open, players: 2, spectatorsAllowed: true })).toBeNull();
  });
});

describe('seats and start', () => {
  const p = (role: 'player' | 'spectator', eligible: boolean | null = null) => ({
    role,
    deck: eligible === null ? null : eligible ? plain('standard') : plain(),
  });

  it('a newcomer plays while a seat is free', () => {
    expect(lobbyJoinRole([])).toBe('player');
    expect(lobbyJoinRole([p('player')])).toBe('player');
    expect(lobbyJoinRole([p('player'), p('spectator')])).toBe('player');
    expect(lobbyJoinRole([p('player'), p('player')])).toBe('spectator');
    expect(lobbyPlayerCount([p('player'), p('spectator'), p('player')])).toBe(2);
  });

  it('Standard needs two players with eligible decks; Starter only two players', () => {
    expect(lobbyStartBlocker({ format: 'standard', participants: [p('player', true)] })).toBe(
      'Two players are needed.',
    );
    expect(
      lobbyStartBlocker({ format: 'standard', participants: [p('player', true), p('player')] }),
    ).toMatch(/deck/);
    expect(
      lobbyStartBlocker({
        format: 'standard',
        participants: [p('player', true), p('player', false)],
      }),
    ).toMatch(/deck/);
    expect(
      lobbyStartBlocker({
        format: 'standard',
        participants: [p('player', true), p('spectator'), p('player', true)],
      }),
    ).toBeNull();
    expect(
      lobbyStartBlocker({ format: 'starter', participants: [p('player'), p('player')] }),
    ).toBeNull();
  });

  it('deck eligibility: the room format must be among the deck formats (ADR-080)', () => {
    const deck = plain('standard', 'unlimited');
    expect(lobbyDeckEligible('standard', deck)).toBe(true);
    expect(lobbyDeckEligible('unlimited', deck)).toBe(true);
    expect(lobbyDeckEligible('pauper', deck)).toBe(false);
    expect(lobbyDeckEligible('highlander', null)).toBe(false);
    expect(lobbyDeckEligible('starter', null)).toBe(true);
  });

  it('a deck format needs both decks allowed in it; the hint names the format', () => {
    const with_ = (formats: DeckFormat[]) => ({
      role: 'player' as const,
      deck: plain(...formats),
    });
    const both = [with_(['standard', 'unlimited']), with_(['unlimited', 'pauper'])];
    expect(lobbyStartBlocker({ format: 'unlimited', participants: both })).toBeNull();
    expect(lobbyStartBlocker({ format: 'standard', participants: both })).toBe(
      'Both players need a deck allowed in Standard.',
    );
    expect(lobbyStartBlocker({ format: 'pauper', participants: both })).toMatch(/Pauper/);
    expect(lobbyStartBlocker({ format: 'highlander', participants: both })).toMatch(/Highlander/);
    expect(lobbyStartBlocker({ format: 'starter', participants: both })).toBeNull();
  });
});

describe('"Unlimited + Custom Cards" rooms (human 2027-01-01, ADR-096)', () => {
  const fill = (n: number, ...ids: string[]) => [
    ...Array<string>(n - ids.length).fill('ST7-02'),
    ...ids,
  ];
  // Stored formats from before the rule: never asked for a custom deck.
  const stale: DeckFormat[] = ['standard', 'unlimited'];
  const custom = lobbyDeckFacts({ main: fill(50, 'CUSTOM-001'), egg: [], allowedFormats: stale });
  const customEgg = lobbyDeckFacts({ main: fill(50), egg: ['CUSTOM-002'], allowedFormats: [] });
  const shortCustom = lobbyDeckFacts({
    main: fill(49, 'CUSTOM-001'),
    egg: [],
    allowedFormats: stale,
  });

  it('is a room format between the deck formats and Starter Matchups, never a Quick Play one', () => {
    expect(LOBBY_FORMATS).toEqual([
      'standard',
      'unlimited',
      'highlander',
      'pauper',
      'custom',
      'starter',
    ]);
    expect(isLobbyFormat('custom')).toBe(true);
    expect(lobbyFormatLabel('custom')).toBe('Unlimited + Custom Cards');
    expect(lobbyFormatDescription('custom')).toBe('No ban list, custom cards allowed');
    expect(lobbyPlayMode('custom')).toBe('standard');
    expect(QUICK_PLAY_FORMATS).toEqual(LOBBY_FORMATS.filter((f) => f !== 'custom'));
    expect(isQuickPlayFormat('custom')).toBe(false);
  });

  it('lobbyDeckFacts reads the lists', () => {
    expect(custom).toEqual({ allowedFormats: stale, hasCustomCards: true, complete: true });
    expect(customEgg).toMatchObject({ hasCustomCards: true, complete: true });
    expect(shortCustom).toMatchObject({ hasCustomCards: true, complete: false });
    expect(lobbyDeckFacts({ main: fill(51), egg: [], allowedFormats: [] })).toMatchObject({
      hasCustomCards: false,
      complete: false,
    });
  });

  it('a complete custom deck plays there and nowhere else (Starter needs no deck)', () => {
    for (const deck of [custom, customEgg])
      for (const format of LOBBY_FORMATS)
        expect(lobbyDeckEligible(format, deck), format).toBe(
          format === 'custom' || format === 'starter',
        );
    expect(lobbyDeckEligible('custom', shortCustom)).toBe(false);
  });

  it('a deck without custom cards needs Unlimited there', () => {
    expect(lobbyDeckEligible('custom', plain('unlimited'))).toBe(true);
    expect(lobbyDeckEligible('custom', plain())).toBe(false);
    expect(lobbyDeckEligible('custom', null)).toBe(false);
  });

  it('start: blocked in every other format, with a text naming the format', () => {
    const start = (format: (typeof LOBBY_FORMATS)[number], deck: LobbyDeckFacts) =>
      lobbyStartBlocker({
        format,
        participants: [
          { role: 'player', deck: plain('standard', 'unlimited', 'highlander', 'pauper') },
          { role: 'player', deck },
        ],
      });
    expect(start('custom', custom)).toBeNull();
    expect(start('custom', shortCustom)).toBe(
      'Both players need a deck allowed in Unlimited + Custom Cards.',
    );
    for (const format of ['standard', 'unlimited', 'highlander', 'pauper'] as const)
      expect(start(format, custom)).toBe(CUSTOM_CARDS_NOT_ALLOWED);
    expect(CUSTOM_CARDS_NOT_ALLOWED).toContain('Unlimited + Custom Cards');
    expect(start('starter', custom)).toBeNull();
  });
});

describe('room list', () => {
  it('lists public, unstarted rooms with a free seat whose leader is in', () => {
    expect(lobbyListed(entry('a'))).toBe(true);
    expect(lobbyListed(entry('a', { visibility: 'private' }))).toBe(false);
    expect(lobbyListed(entry('a', { started: true }))).toBe(false);
    expect(lobbyListed(entry('a', { leaderPresent: false }))).toBe(false);
    const full = entry('a');
    full.listing.players = 2;
    expect(lobbyListed(full)).toBe(false);
  });

  it('hides rooms with a blocked participant (either direction), newest first', () => {
    const rooms = [
      entry('old', { createdAt: 1 }),
      entry('new', { createdAt: 5 }),
      entry('blocked', { createdAt: 3, participantIds: ['u-amy', 'u-zed'] }),
      entry('private', { createdAt: 4, visibility: 'private' }),
    ];
    expect(visibleRooms(rooms, ['u-zed']).map((r) => r.gameId)).toEqual(['new', 'old']);
    expect(visibleRooms(rooms, []).map((r) => r.gameId)).toEqual(['new', 'blocked', 'old']);
  });
});

describe('invites', () => {
  const base: LobbyInviteCheck = {
    inviterId: 'u-amy',
    targetId: 'u-bob',
    lobby: { started: false, participantIds: ['u-amy'] },
    targetOnline: true,
    targetInGame: false,
    relation: { friends: true, blocked: false },
  };

  it('allows an online friend not in a game', () => {
    expect(lobbyInviteDecision(base)).toBeNull();
  });

  it('rejects each failed rule', () => {
    expect(lobbyInviteDecision({ ...base, targetId: 'u-amy' })).toBe('self');
    expect(lobbyInviteDecision({ ...base, lobby: null })).toBe('no_lobby');
    expect(
      lobbyInviteDecision({ ...base, lobby: { started: true, participantIds: ['u-amy'] } }),
    ).toBe('no_lobby');
    expect(lobbyInviteDecision({ ...base, lobby: { started: false, participantIds: [] } })).toBe(
      'not_member',
    );
    expect(
      lobbyInviteDecision({
        ...base,
        lobby: { started: false, participantIds: ['u-amy', 'u-bob'] },
      }),
    ).toBe('already_in');
    expect(lobbyInviteDecision({ ...base, targetOnline: false })).toBe('offline');
    expect(lobbyInviteDecision({ ...base, targetInGame: true })).toBe('in_game');
    expect(lobbyInviteDecision({ ...base, relation: null })).toBe('unavailable');
    expect(lobbyInviteDecision({ ...base, relation: { friends: true, blocked: true } })).toBe(
      'blocked',
    );
    expect(lobbyInviteDecision({ ...base, relation: { friends: false, blocked: false } })).toBe(
      'not_friends',
    );
  });
});
