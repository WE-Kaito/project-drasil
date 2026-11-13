import type { DiscordFeedImage, DiscordFeedMessage } from '@drasil/shared';

/*
 * Home page news feed (ADR-086): the newest posts of one channel of the Drasil Discord server,
 * read with a bot token. One Discord call per minute at most (60 s cache, one shared in-flight
 * fetch); on a Discord failure the last good list is served. The token is never logged.
 */

const API = 'https://discord.com/api/v10';
export const FEED_LIMIT = 10;
export const FEED_TTL_MS = 60_000;
const TIMEOUT_MS = 5_000;
/** Message types shown: 0 default, 19 reply. */
const SHOWN_TYPES = new Set([0, 19]);

interface RawUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}
interface RawImage {
  url?: string;
  width?: number | null;
  height?: number | null;
}
interface RawMessage {
  id: string;
  type: number;
  channel_id: string;
  guild_id?: string;
  author: RawUser;
  content?: string;
  timestamp: string;
  edited_timestamp?: string | null;
  attachments?: (RawImage & { content_type?: string })[];
  embeds?: { image?: RawImage; thumbnail?: RawImage }[];
}

const avatarUrl = (user: RawUser) =>
  user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64` : null;

function toImage(raw: RawImage | undefined): DiscordFeedImage | null {
  if (!raw?.url) return null;
  const image: DiscordFeedImage = { url: raw.url };
  if (typeof raw.width === 'number') image.width = raw.width;
  if (typeof raw.height === 'number') image.height = raw.height;
  return image;
}

/** Image attachments first, then each embed's image and thumbnail. */
function imagesOf(m: RawMessage): DiscordFeedImage[] {
  const images: DiscordFeedImage[] = [];
  for (const a of m.attachments ?? []) {
    if (!a.content_type?.startsWith('image/')) continue;
    const image = toImage(a);
    if (image) images.push(image);
  }
  for (const e of m.embeds ?? []) {
    for (const raw of [e.image, e.thumbnail]) {
      const image = toImage(raw);
      if (image) images.push(image);
    }
  }
  return images;
}

/**
 * Discord messages (newest first) → feed DTOs in the same order. Only default and reply
 * messages; a message with neither text nor images is skipped.
 */
export function mapFeedMessages(raw: RawMessage[], guildId: string): DiscordFeedMessage[] {
  const out: DiscordFeedMessage[] = [];
  for (const m of raw) {
    if (!SHOWN_TYPES.has(m.type)) continue;
    const content = m.content ?? '';
    const images = imagesOf(m);
    if (content.trim() === '' && images.length === 0) continue;
    out.push({
      id: m.id,
      author: { name: m.author.global_name || m.author.username, avatarUrl: avatarUrl(m.author) },
      content,
      timestamp: m.timestamp,
      editedTimestamp: m.edited_timestamp ?? null,
      url: `https://discord.com/channels/${m.guild_id ?? guildId}/${m.channel_id}/${m.id}`,
      images,
    });
  }
  return out;
}

export interface DiscordFeedOptions {
  token: string | undefined;
  channelId: string | undefined;
  /** Injectable for tests; defaults to the global fetch / clock. */
  fetch?: typeof fetch;
  now?: () => number;
}

export interface DiscordFeed {
  /** The cached or freshly fetched posts; null when not configured or nothing good yet. */
  get(): Promise<DiscordFeedMessage[] | null>;
}

export function createDiscordFeed(options: DiscordFeedOptions): DiscordFeed {
  const { token, channelId } = options;
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = options.now ?? Date.now;
  let guildId: string | null = null;
  let cache: { at: number; messages: DiscordFeedMessage[] } | null = null;
  let inFlight: Promise<DiscordFeedMessage[] | null> | null = null;

  async function discord<T>(path: string): Promise<T> {
    const res = await doFetch(`${API}${path}`, {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Discord ${path.split('?')[0]} answered ${res.status}`);
    return (await res.json()) as T;
  }

  async function refresh(): Promise<DiscordFeedMessage[] | null> {
    try {
      if (!guildId) {
        const channel = await discord<{ guild_id?: string }>(`/channels/${channelId}`);
        if (!channel.guild_id) throw new Error('Discord feed channel has no guild_id');
        guildId = channel.guild_id;
      }
      const raw = await discord<RawMessage[]>(
        `/channels/${channelId}/messages?limit=${FEED_LIMIT}`,
      );
      if (!Array.isArray(raw)) throw new Error('Discord feed: unexpected body');
      const messages = mapFeedMessages(raw, guildId);
      cache = { at: now(), messages };
      return messages;
    } catch (err) {
      // Only the message: never the request (it carries the token).
      console.warn('discord feed:', err instanceof Error ? err.message : 'unknown error');
      // Stale cache: retry after a full TTL instead of on every request.
      if (cache) cache = { ...cache, at: now() };
      return cache?.messages ?? null;
    }
  }

  return {
    get() {
      if (!token || !channelId) return Promise.resolve(null);
      if (cache && now() - cache.at < FEED_TTL_MS) return Promise.resolve(cache.messages);
      inFlight ??= refresh().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}
