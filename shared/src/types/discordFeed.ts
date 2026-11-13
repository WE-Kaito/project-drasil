/** One image of a Discord feed post: an image attachment or an embed image / thumbnail. */
export interface DiscordFeedImage {
  url: string;
  width?: number;
  height?: number;
}

/**
 * `GET /api/discord/feed` 200 body item (ADR-086): one post of the home page's news channel,
 * newest first. Content is Discord's raw markdown; the client renders a safe subset.
 */
export interface DiscordFeedMessage {
  id: string;
  author: { name: string; avatarUrl: string | null };
  content: string;
  /** ISO timestamp as Discord sends it. */
  timestamp: string;
  editedTimestamp: string | null;
  /** Jump link to the message in Discord. */
  url: string;
  images: DiscordFeedImage[];
}

/** `GET /api/discord/feed` 503 body: bot not configured, or Discord failed with no cache. */
export interface DiscordFeedUnavailable {
  error: 'feed-unavailable';
}
