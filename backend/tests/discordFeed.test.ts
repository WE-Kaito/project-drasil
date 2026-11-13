import { describe, expect, it, vi } from 'vitest';
import { createDiscordFeed, mapFeedMessages } from '../src/discord/feed';
import { createDiscordRoutes } from '../src/http/discord';

/* Home news feed (ADR-086) with a mocked `fetch` and clock; no request reaches Discord. */

const GUILD = 'g1';
const CHANNEL = 'c1';

const raw = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 0,
  channel_id: CHANNEL,
  author: { id: 'u1', username: 'wekaito', global_name: 'Wekaito', avatar: 'abc' },
  content: `Post ${id}`,
  timestamp: '2026-11-13T10:00:00.000000+00:00',
  edited_timestamp: null,
  attachments: [],
  embeds: [],
  ...over,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Discord stand-in: `/channels/c1` → guild id, `/messages` → `messages()` or a status. */
function discordMock(messages: () => unknown[] | number) {
  return vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith(`/channels/${CHANNEL}`)) return json({ id: CHANNEL, guild_id: GUILD });
    const body = messages();
    return typeof body === 'number' ? json({ message: 'nope' }, body) : json(body);
  });
}

const messageCalls = (f: ReturnType<typeof discordMock>) =>
  f.mock.calls.filter(([url]) => String(url).includes('/messages')).length;

describe('mapFeedMessages', () => {
  it('maps author, links, timestamps and images; keeps the newest-first order', () => {
    const out = mapFeedMessages(
      [
        raw('3', {
          type: 19,
          edited_timestamp: '2026-11-13T11:00:00+00:00',
          attachments: [
            { url: 'https://cdn/a.png', content_type: 'image/png', width: 800, height: 600 },
            { url: 'https://cdn/b.zip', content_type: 'application/zip' },
          ],
          embeds: [
            { image: { url: 'https://cdn/e.jpg', width: 10, height: 20 } },
            { thumbnail: { url: 'https://cdn/t.jpg' } },
          ],
        }),
        raw('2', {
          guild_id: 'other',
          author: { id: 'u2', username: 'bob', global_name: null, avatar: null },
        }),
      ],
      GUILD,
    );
    expect(out.map((m) => m.id)).toEqual(['3', '2']);
    expect(out[0]).toEqual({
      id: '3',
      author: {
        name: 'Wekaito',
        avatarUrl: 'https://cdn.discordapp.com/avatars/u1/abc.png?size=64',
      },
      content: 'Post 3',
      timestamp: '2026-11-13T10:00:00.000000+00:00',
      editedTimestamp: '2026-11-13T11:00:00+00:00',
      url: `https://discord.com/channels/${GUILD}/${CHANNEL}/3`,
      images: [
        { url: 'https://cdn/a.png', width: 800, height: 600 },
        { url: 'https://cdn/e.jpg', width: 10, height: 20 },
        { url: 'https://cdn/t.jpg' },
      ],
    });
    // username fallback, no avatar, the message's own guild id wins
    expect(out[1]!.author).toEqual({ name: 'bob', avatarUrl: null });
    expect(out[1]!.url).toBe(`https://discord.com/channels/other/${CHANNEL}/2`);
  });

  it('skips system messages and messages without text and images', () => {
    const out = mapFeedMessages(
      [
        raw('1', { type: 7 }), // member join
        raw('2', { type: 6 }), // pin notice
        raw('3', { content: '   ' }),
        raw('4', {
          content: '',
          attachments: [{ url: 'https://cdn/x.txt', content_type: 'text/plain' }],
        }),
        raw('5', { content: '', embeds: [{ image: { url: 'https://cdn/only.png' } }] }),
        raw('6'),
      ],
      GUILD,
    );
    expect(out.map((m) => m.id)).toEqual(['5', '6']);
  });
});

describe('createDiscordFeed', () => {
  it('sends the bot token, fetches the guild id once and caches for 60 s', async () => {
    let t = 0;
    const fetchMock = discordMock(() => [raw('1')]);
    const feed = createDiscordFeed({
      token: 'tok',
      channelId: CHANNEL,
      fetch: fetchMock,
      now: () => t,
    });
    const [a, b] = await Promise.all([feed.get(), feed.get()]);
    expect(a).toEqual(b);
    expect(await feed.get()).toHaveLength(1);
    expect(messageCalls(fetchMock)).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2); // channel + messages
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(String(url)).toBe(`https://discord.com/api/v10/channels/${CHANNEL}/messages?limit=10`);
    expect(init!.headers).toEqual({ Authorization: 'Bot tok' });
    expect(init!.signal).toBeInstanceOf(AbortSignal);

    t = 60_000;
    await feed.get();
    expect(messageCalls(fetchMock)).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3); // guild id cached
  });

  it('serves the last good list when Discord fails', async () => {
    let t = 0;
    let status: number | null = null;
    const fetchMock = discordMock(() => status ?? [raw('1')]);
    const feed = createDiscordFeed({
      token: 'tok',
      channelId: CHANNEL,
      fetch: fetchMock,
      now: () => t,
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good = await feed.get();
    status = 500;
    t = 61_000;
    expect(await feed.get()).toEqual(good);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).not.toContain('tok');
    // the failure does not cause a Discord call per request
    await feed.get();
    expect(messageCalls(fetchMock)).toBe(2);
    warn.mockRestore();
  });

  it('a thrown fetch (timeout) without a cache resolves to null', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const feed = createDiscordFeed({
      token: 'tok',
      channelId: CHANNEL,
      fetch: vi.fn(async () => {
        throw new DOMException('timed out', 'TimeoutError');
      }),
    });
    expect(await feed.get()).toBeNull();
    warn.mockRestore();
  });
});

describe('GET /api/discord/feed', () => {
  const request = (routes: ReturnType<typeof createDiscordRoutes>) => routes.request('/feed');

  it('200 with the mapped list; two requests make one Discord messages call', async () => {
    const fetchMock = discordMock(() => [raw('2'), raw('1')]);
    const routes = createDiscordRoutes(
      createDiscordFeed({ token: 'tok', channelId: CHANNEL, fetch: fetchMock }),
    );
    const res = await request(routes);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string }[];
    expect(body.map((m) => m.id)).toEqual(['2', '1']);
    expect((await request(routes)).status).toBe(200);
    expect(messageCalls(fetchMock)).toBe(1);
  });

  it('503 feed-unavailable when Discord fails and nothing is cached', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const routes = createDiscordRoutes(
      createDiscordFeed({ token: 'tok', channelId: CHANNEL, fetch: discordMock(() => 403) }),
    );
    const res = await request(routes);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'feed-unavailable' });
    warn.mockRestore();
  });

  it('503 feed-unavailable when not configured, without calling Discord', async () => {
    const fetchMock = discordMock(() => []);
    for (const opts of [
      { token: undefined, channelId: CHANNEL },
      { token: 'tok', channelId: undefined },
    ]) {
      const res = await request(
        createDiscordRoutes(createDiscordFeed({ ...opts, fetch: fetchMock })),
      );
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'feed-unavailable' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the app mounts the route (test env: not configured → 503)', async () => {
    const { app } = await import('../src/http/app');
    const res = await app.request('/api/discord/feed');
    expect(res.status).toBe(503);
  });
});
