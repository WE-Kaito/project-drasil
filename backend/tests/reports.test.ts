import { REPORTS_PER_HOUR, REPORT_PAIR_COOLDOWN_MS, REPORT_WINDOW_MS } from '@drasil/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * POST /api/reports (ADR-083) without a DB: session validation and the report store are mocked;
 * the Discord webhook goes through a mocked global `fetch`.
 */

process.env.DISCORD_WEBHOOK_URL = 'https://discord.example/api/webhooks/1/abc';

interface FakeUser {
  id: string;
  displayName: string;
  discordId: string;
  banned: boolean;
}
const db = vi.hoisted(() => ({
  users: [] as FakeUser[],
  reports: [] as {
    reporterId: string;
    reportedId: string;
    reason: string;
    context: string | null;
    ref: string | null;
    createdAt: Date;
  }[],
}));

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) => {
    const id = token.startsWith('tok-') ? token.slice(4) : null;
    const user = db.users.find((u) => u.id === id);
    return user
      ? {
          session: { id: `s-${id}`, expiresAt: new Date(Date.now() + 3.6e6) },
          user: { ...user, banReason: null },
        }
      : null;
  }),
}));

vi.mock('../src/reports/reportStore', () => ({
  findUser: vi.fn(async (id: string) => db.users.find((u) => u.id === id) ?? null),
  insertReport: vi.fn(async (r: (typeof db.reports)[number]) => {
    db.reports.push(r);
  }),
  activeReportStats: vi.fn(async (userId: string) => {
    const mine = db.reports.filter((r) => r.reportedId === userId);
    return { total: mine.length, distinctReporters: new Set(mine.map((r) => r.reporterId)).size };
  }),
  countActiveReports: vi.fn(async () => 0),
}));

const fetchMock = vi.fn(
  async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }),
);
vi.stubGlobal('fetch', fetchMock);

// Chat messages for the server-side lookup (ADR-083): id → stored message.
const chat = vi.hoisted(() => ({
  messages: new Map<
    string,
    { id: string; userId: string; authorName: string; body: string; createdAt: number }
  >(),
}));
vi.mock('../src/chat/chatStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/chat/chatStore')>()),
  findMessageForReport: vi.fn(async (id: string) => chat.messages.get(id) ?? null),
}));

const { app } = await import('../src/http/app');
const { reportsClock, reportWebhook, resetReportLimiter } = await import('../src/http/reports');
const { publishGame, removeGame } = await import('../src/rooms/lobbyRegistry');
const { reportRooms } = await import('../src/reports/reportSubject');
type RoomTranscript = Awaited<ReturnType<typeof reportRooms.transcript>>;

/** The room seam (ADR-084): `remoteRoomCall(gameId, 'reportTranscript', …)`; default: no answer. */
const roomCalls: [string, string, string][] = [];
let roomAnswer: (gameId: string, reporterId: string, kind: string) => RoomTranscript = () =>
  undefined;
reportRooms.transcript = async (gameId, reporterId, kind) => {
  roomCalls.push([gameId, reporterId, kind]);
  return roomAnswer(gameId, reporterId, kind);
};

type WebhookBody = {
  content?: string;
  allowed_mentions: { parse: string[] };
  embeds: { title: string; fields: { name: string; value: string }[] }[];
};
/** The JSON body, or from a multipart post (transcript, ADR-084) its `payload_json`. */
const lastWebhook = () => {
  const body = fetchMock.mock.calls.at(-1)![1]!.body;
  const json = body instanceof FormData ? (body.get('payload_json') as string) : (body as string);
  return JSON.parse(json) as WebhookBody;
};
/** The attached transcript file of the last post, or null. */
const lastFile = async () => {
  const body = fetchMock.mock.calls.at(-1)![1]!.body;
  if (!(body instanceof FormData)) return null;
  const file = body.get('files[0]') as File;
  return { name: file.name, type: file.type, text: await file.text() };
};
const fieldOf = (body: WebhookBody, name: string) =>
  body.embeds[0]!.fields.find((f) => f.name === name)?.value;

let now = Date.UTC(2026, 10, 11, 12, 0, 0);
reportsClock.now = () => now;

const report = (body: unknown, token = 'tok-amy') =>
  app.request('/api/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Cookie: `drasil_session=${token}` },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

beforeEach(() => {
  db.users = [
    { id: 'amy', displayName: 'Amy', discordId: '1001', banned: false },
    { id: 'bob', displayName: 'Bob **bold** @everyone', discordId: '1002', banned: false },
    { id: 'cat', displayName: 'Cat', discordId: '1003', banned: false },
    { id: 'ban', displayName: 'Banned', discordId: '1004', banned: true },
  ];
  db.reports = [];
  resetReportLimiter();
  roomCalls.length = 0;
  roomAnswer = () => undefined;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
  now += 24 * 60 * 60 * 1000;
});

afterEach(() => vi.restoreAllMocks());

describe('POST /api/reports', () => {
  it('stores the report (201) with reason, context and ref', async () => {
    const res = await report({ userId: 'bob', reason: 'Spam', context: 'chat', ref: 'm-1' });
    expect(res.status).toBe(201);
    expect(db.reports).toEqual([
      {
        reporterId: 'amy',
        reportedId: 'bob',
        reason: 'Spam',
        context: 'chat',
        ref: 'm-1',
        createdAt: new Date(now),
      },
    ]);
  });

  it('context and ref are optional', async () => {
    expect((await report({ userId: 'bob', reason: 'Cheating' })).status).toBe(201);
    expect(db.reports[0]).toMatchObject({ context: null, ref: null });
  });

  it('401 without a session, 403 for a banned reporter', async () => {
    const anon = await app.request('/api/reports', { method: 'POST', body: '{}' });
    expect(anon.status).toBe(401);
    const banned = await report({ userId: 'bob', reason: 'Spam' }, 'tok-ban');
    expect(banned.status).toBe(403);
    expect(await banned.json()).toEqual({ error: 'banned', reason: null });
    expect(db.reports).toHaveLength(0);
  });

  it('400 for an unknown reason, a bad context / ref or a malformed body', async () => {
    for (const body of [
      { userId: 'bob', reason: 'Rude' },
      { userId: 'bob' },
      { userId: 'bob', reason: 'Spam', context: 'lobby' },
      { userId: 'bob', reason: 'Spam', ref: 'x'.repeat(65) },
      { userId: 'bob', reason: 'Spam', ref: 5 },
      { reason: 'Spam' },
      'not json',
    ]) {
      const res = await report(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid' });
    }
    expect(db.reports).toHaveLength(0);
  });

  it('400 self, 404 unknown target', async () => {
    const self = await report({ userId: 'amy', reason: 'Spam' });
    expect(self.status).toBe(400);
    expect(await self.json()).toEqual({ error: 'self' });
    const unknown = await report({ userId: 'nobody', reason: 'Spam' });
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'not_found' });
  });

  it('a banned user can still be reported', async () => {
    expect((await report({ userId: 'ban', reason: 'Cheating' })).status).toBe(201);
  });

  it('429: the same pair within the cooldown; again after it', async () => {
    expect((await report({ userId: 'bob', reason: 'Spam' })).status).toBe(201);
    const again = await report({ userId: 'bob', reason: 'Cheating' });
    expect(again.status).toBe(429);
    expect(await again.json()).toEqual({ error: 'rate_limited' });
    // another target is fine
    expect((await report({ userId: 'cat', reason: 'Spam' })).status).toBe(201);
    now += REPORT_PAIR_COOLDOWN_MS;
    expect((await report({ userId: 'bob', reason: 'Spam' })).status).toBe(201);
    expect(db.reports.filter((r) => r.reportedId === 'bob')).toHaveLength(2);
  });

  it(`429 after ${REPORTS_PER_HOUR} reports in an hour, allowed again once the window moved`, async () => {
    for (let i = 0; i < REPORTS_PER_HOUR; i++) {
      expect((await report({ userId: i % 2 ? 'bob' : 'cat', reason: 'Spam' })).status).toBe(201);
      now += REPORT_PAIR_COOLDOWN_MS;
    }
    // 10 reports spread over 100 minutes: the newest 6 are within the hour → still allowed
    expect((await report({ userId: 'bob', reason: 'Spam' })).status).toBe(201);
    // a burst: fill the window
    resetReportLimiter();
    for (let i = 0; i < REPORTS_PER_HOUR; i++) {
      db.users.push({ id: `t${i}`, displayName: `T${i}`, discordId: `2${i}`, banned: false });
      expect((await report({ userId: `t${i}`, reason: 'Spam' })).status).toBe(201);
    }
    expect((await report({ userId: 'cat', reason: 'Spam' })).status).toBe(429);
    now += REPORT_WINDOW_MS;
    expect((await report({ userId: 'cat', reason: 'Spam' })).status).toBe(201);
  });
});

describe('report webhook (server-built)', () => {
  it('posts a server-built embed: names, Discord ids, reason, context, active stats', async () => {
    db.reports.push({
      reporterId: 'cat',
      reportedId: 'bob',
      reason: 'Spam',
      context: null,
      ref: null,
      createdAt: new Date(now - 1000),
    });
    // The running game the report names (the room's Spectate entry).
    publishGame({
      listing: {
        gameId: 'g-42',
        title: null,
        format: 'standard',
        players: [
          { userId: 'amy', displayName: 'Amy', avatarId: 'agumon', discordAvatarUrl: null },
          { userId: 'bob', displayName: 'Bob', avatarId: 'agumon', discordAvatarUrl: null },
        ],
        spectators: 0,
        hasPassword: false,
      },
      listed: true,
      spectatorsAllowed: true,
      admittedIds: [],
      createdAt: now,
    });
    // Extra client fields never reach the webhook.
    const res = await report({
      userId: 'bob',
      reason: 'Verbal Abuse',
      context: 'game',
      ref: 'g-42',
      content: '@everyone injected',
      embeds: [{ title: 'fake' }],
    });
    expect(res.status).toBe(201);
    expect(await reportWebhook.last).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://discord.example/api/webhooks/1/abc');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(init!.body as string) as {
      content?: string;
      allowed_mentions: { parse: string[] };
      embeds: { title: string; fields: { name: string; value: string }[] }[];
    };
    expect(body.content).toBeUndefined();
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds).toHaveLength(1);
    expect(body.embeds[0]!.title).toBe('New user report');
    const field = (name: string) => body.embeds[0]!.fields.find((f) => f.name === name)?.value;
    // Markdown and mentions in a display name are escaped.
    expect(field('Reported')).toBe('Bob \\*\\*bold\\*\\* \\@everyone (1002)');
    expect(field('Reporter')).toBe('Amy (1001)');
    expect(field('Reason')).toBe('Verbal Abuse');
    // Players and format instead of the bare game id (human 2026-11-11).
    expect(field('Where')).toBe('Online game: Amy vs Bob (Standard)');
    expect(JSON.stringify(body)).not.toContain('g-42');
    removeGame('g-42');
    expect(field('Active reports (90 days)')).toBe('2 total, 2 distinct reporters');
    expect(JSON.stringify(body)).not.toContain('injected');
  });

  it('a failing webhook (network error / 500) never fails the report', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockImplementationOnce(async () => {
      throw new Error('network down');
    });
    const res = await report({ userId: 'bob', reason: 'Spam' });
    expect(res.status).toBe(201);
    expect(await reportWebhook.last).toBe(false);
    fetchMock.mockImplementationOnce(async () => new Response('nope', { status: 500 }));
    const res2 = await report({ userId: 'cat', reason: 'Spam' });
    expect(res2.status).toBe(201);
    expect(await reportWebhook.last).toBe(false);
    expect(db.reports).toHaveLength(2);
    expect(error).toHaveBeenCalled();
  });
});

describe('report webhook subject (server-side lookup, human 2026-11-11)', () => {
  beforeEach(() => chat.messages.clear());

  it('chat: the stored message text, author and time; never the client text or the id', async () => {
    const at = Date.UTC(2026, 10, 11, 9, 30, 0);
    chat.messages.set('m-7', {
      id: 'm-7',
      userId: 'bob',
      authorName: 'Bob',
      body: 'you are **bad** @here',
      createdAt: at,
    });
    const res = await report({
      userId: 'bob',
      reason: 'Verbal Abuse',
      context: 'chat',
      ref: 'm-7',
      body: 'forged text',
    });
    expect(res.status).toBe(201);
    expect(await reportWebhook.last).toBe(true);
    const body = lastWebhook();
    expect(fieldOf(body, 'Where')).toBe('Global chat');
    expect(fieldOf(body, 'Message author')).toBe(`Bob · <t:${at / 1000}:f>`);
    expect(fieldOf(body, 'Message')).toBe('you are \\*\\*bad\\*\\* \\@here');
    expect(JSON.stringify(body)).not.toContain('m-7');
    expect(JSON.stringify(body)).not.toContain('forged');
    // The id stays in the stored row.
    expect(db.reports.at(-1)).toMatchObject({ context: 'chat', ref: 'm-7' });
  });

  it('chat: a deleted message is named as such', async () => {
    expect(
      (await report({ userId: 'bob', reason: 'Spam', context: 'chat', ref: 'gone' })).status,
    ).toBe(201);
    await reportWebhook.last;
    expect(fieldOf(lastWebhook(), 'Message')).toBe('The message no longer exists (deleted).');
    expect(JSON.stringify(lastWebhook())).not.toContain('gone');
  });

  it('chat: a message by someone else than the reported user is flagged', async () => {
    chat.messages.set('m-8', {
      id: 'm-8',
      userId: 'cat',
      authorName: 'Cat',
      body: 'hi',
      createdAt: now,
    });
    await report({ userId: 'bob', reason: 'Spam', context: 'chat', ref: 'm-8' });
    await reportWebhook.last;
    expect(fieldOf(lastWebhook(), 'Message author')).toMatch(/^Cat \(not the reported user\) · /);
  });

  it('game: a closed room says so (no id)', async () => {
    await report({ userId: 'bob', reason: 'Slow Play', context: 'game', ref: 'g-old' });
    await reportWebhook.last;
    expect(fieldOf(lastWebhook(), 'Where')).toBe('Online game (the room has already closed)');
    expect(JSON.stringify(lastWebhook())).not.toContain('g-old');
  });
});

describe('report transcripts (human 2026-11-11, ADR-084)', () => {
  const T0 = Date.UTC(2026, 10, 11, 9, 0, 5);
  const listing = (gameId: string) =>
    publishGame({
      listing: {
        gameId,
        title: null,
        format: 'standard',
        players: [
          { userId: 'amy', displayName: 'Amy', avatarId: 'agumon', discordAvatarUrl: null },
          { userId: 'bob', displayName: 'Bob', avatarId: 'agumon', discordAvatarUrl: null },
        ],
        spectators: 1,
        hasPassword: false,
      },
      listed: true,
      spectatorsAllowed: true,
      admittedIds: [],
      createdAt: now,
    });
  const card = (name: string, hidden = false) => ({
    uid: 'u1',
    cardId: 'BT1-010',
    name,
    owner: 0 as const,
    hidden,
  });

  afterEach(() => {
    removeGame('g-7');
  });

  it('game, reporter is a seat: multipart post with payload_json and the transcript as files[0]', async () => {
    listing('g-7');
    roomAnswer = (_gameId, reporterId, kind) =>
      reporterId === 'amy' && kind === 'game'
        ? {
            ok: true,
            data: {
              kind: 'game',
              players: ['Amy', 'Bob'],
              format: 'Standard',
              capturedAt: T0 + 60_000,
              log: [
                { seq: 1, at: T0, entry: { kind: 'draw', count: 1, seat: 0 } },
                {
                  seq: 2,
                  at: T0 + 2000,
                  entry: {
                    kind: 'move',
                    seat: 1,
                    card: card('Guilmon', true),
                    extra: 0,
                    from: { zone: 'hand' },
                    to: { zone: 'deck', end: 'bottom' },
                  },
                },
              ],
              chat: [{ id: 'c1', seat: 1, text: 'you are bad', at: T0 + 1000 }],
            },
          }
        : { ok: false, reason: 'not_member' };
    const res = await report({
      userId: 'bob',
      reason: 'Verbal Abuse',
      context: 'game',
      ref: 'g-7',
    });
    // the response never waits for the room or the webhook
    expect(res.status).toBe(201);
    expect(await reportWebhook.last).toBe(true);
    expect(roomCalls).toEqual([['g-7', 'amy', 'game']]);
    const init = fetchMock.mock.calls.at(-1)![1]!;
    expect(init.body).toBeInstanceOf(FormData);
    // fetch sets the multipart boundary itself
    expect(init.headers).toBeUndefined();
    const body = lastWebhook();
    expect(fieldOf(body, 'Transcript')).toBe("Attached: players' chat and full game log");
    expect((body as unknown as { attachments: unknown[] }).attachments).toEqual([
      { id: 0, filename: 'game-transcript.txt', description: 'Report transcript' },
    ]);
    const file = (await lastFile())!;
    expect(file.name).toBe('game-transcript.txt');
    expect(file.type).toMatch(/^text\/plain/);
    expect(file.text).toContain('[09:00:05 UTC] Seat 1 · Amy: Draw Card');
    expect(file.text).toContain('[09:00:06 UTC] Bob (chat): you are bad');
    expect(file.text).toContain('[09:00:07 UTC] Seat 2 · Bob: Guilmon (hidden) Hand ➟ Deck Bottom');
  });

  it('game, reporter not a seat: no file, the embed says why; room gone: no call, no file', async () => {
    listing('g-7');
    roomAnswer = () => ({ ok: false, reason: 'not_member' });
    await report({ userId: 'bob', reason: 'Spam', context: 'game', ref: 'g-7' }, 'tok-cat');
    await reportWebhook.last;
    expect(fetchMock.mock.calls.at(-1)![1]!.body).toBeTypeOf('string');
    expect(fieldOf(lastWebhook(), 'Transcript')).toBe(
      'None: the reporter was not a player in this game',
    );
    removeGame('g-7');
    roomCalls.length = 0;
    await report({ userId: 'cat', reason: 'Spam', context: 'game', ref: 'g-7' });
    await reportWebhook.last;
    expect(roomCalls).toEqual([]);
    expect(await lastFile()).toBeNull();
    expect(fieldOf(lastWebhook(), 'Where')).toBe('Online game (the room has already closed)');
    expect(fieldOf(lastWebhook(), 'Transcript')).toBe('None: the room has already closed');
  });

  it('spectatorChat: the spectator chat only, the reported message from the room', async () => {
    listing('g-7');
    roomAnswer = (_gameId, reporterId, kind) =>
      reporterId === 'cat' && kind === 'spectatorChat'
        ? {
            ok: true,
            data: {
              kind: 'spectatorChat',
              players: ['Amy', 'Bob'],
              format: 'Standard',
              capturedAt: T0,
              messages: [
                { id: 'm-1', userId: 'bob', displayName: 'Bob', text: 'rude\nline 2', at: T0 },
              ],
            },
          }
        : { ok: false, reason: 'not_member' };
    const res = await report(
      { userId: 'bob', reason: 'Verbal Abuse', context: 'spectatorChat', ref: 'g-7/m-1' },
      'tok-cat',
    );
    expect(res.status).toBe(201);
    expect(db.reports.at(-1)).toMatchObject({ context: 'spectatorChat', ref: 'g-7/m-1' });
    await reportWebhook.last;
    expect(roomCalls).toEqual([['g-7', 'cat', 'spectatorChat']]);
    const body = lastWebhook();
    expect(fieldOf(body, 'Where')).toBe('Spectator chat of the online game: Amy vs Bob (Standard)');
    expect(fieldOf(body, 'Message')).toBe('rude\nline 2');
    expect(fieldOf(body, 'Message author')).toBe(`Bob · <t:${Math.floor(T0 / 1000)}:f>`);
    expect(fieldOf(body, 'Transcript')).toBe('Attached: spectator chat');
    const file = (await lastFile())!;
    expect(file.name).toBe('spectator-chat-transcript.txt');
    expect(file.text).toContain('[09:00:05 UTC] Bob (spectator chat): rude\n    line 2');
    expect(JSON.stringify(body)).not.toContain('g-7');
  });

  it('spectatorChat from a non-spectator: no file; a malformed ref counts as a closed room', async () => {
    listing('g-7');
    roomAnswer = () => ({ ok: false, reason: 'not_member' });
    await report({ userId: 'bob', reason: 'Spam', context: 'spectatorChat', ref: 'g-7/m-1' });
    await reportWebhook.last;
    expect(await lastFile()).toBeNull();
    expect(fieldOf(lastWebhook(), 'Transcript')).toBe(
      'None: the reporter was not a spectator in this game',
    );
    expect(fieldOf(lastWebhook(), 'Message')).toBe('Not found in the spectator chat.');
    roomCalls.length = 0;
    await report({ userId: 'cat', reason: 'Spam', context: 'spectatorChat', ref: 'g-7' });
    await reportWebhook.last;
    expect(roomCalls).toEqual([]);
    expect(fieldOf(lastWebhook(), 'Transcript')).toBe('None: the room has already closed');
  });
});
