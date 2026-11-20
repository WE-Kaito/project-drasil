import { describe, expect, it } from 'vitest';
import {
  LOBBY_TITLE_MAX,
  defaultLobbyTitle,
  LOBBY_PASSWORD_MAX,
  lobbyDeckEligible,
  lobbyEntryBlocker,
  lobbyInviteDecision,
  lobbyJoinRole,
  lobbyListed,
  lobbyPlayerCount,
  lobbyStartBlocker,
  normalizeLobbyPassword,
  normalizeLobbyTitle,
  visibleRooms,
  type LobbyInviteCheck,
  type LobbyListEntry,
} from '../src/index';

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
    customCardsAllowed: false,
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
    deck: eligible === null ? null : { allowedFormats: eligible ? ['standard' as const] : [] },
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
    const deck = { allowedFormats: ['standard', 'unlimited'] as const };
    expect(lobbyDeckEligible('standard', { allowedFormats: [...deck.allowedFormats] })).toBe(true);
    expect(lobbyDeckEligible('unlimited', { allowedFormats: [...deck.allowedFormats] })).toBe(true);
    expect(lobbyDeckEligible('pauper', { allowedFormats: [...deck.allowedFormats] })).toBe(false);
    expect(lobbyDeckEligible('highlander', null)).toBe(false);
    expect(lobbyDeckEligible('starter', null)).toBe(true);
  });

  it('a deck format needs both decks allowed in it; the hint names the format', () => {
    const with_ = (formats: ('standard' | 'unlimited' | 'highlander' | 'pauper')[]) => ({
      role: 'player' as const,
      deck: { allowedFormats: formats },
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
