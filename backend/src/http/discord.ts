import type { DiscordFeedMessage, DiscordFeedUnavailable } from '@drasil/shared';
import { Hono } from 'hono';
import { createDiscordFeed, type DiscordFeed } from '../discord/feed';
import { env } from '../env';

const unavailable = { error: 'feed-unavailable' } as const satisfies DiscordFeedUnavailable;

/**
 * Public Discord reads (ADR-086). `GET /feed`: the home page's news posts, newest first; 503
 * `feed-unavailable` when the bot is not configured or Discord failed with nothing cached.
 */
export function createDiscordRoutes(feed: DiscordFeed) {
  const routes = new Hono();
  routes.get('/feed', async (c) => {
    const messages = await feed.get().catch(() => null);
    return messages
      ? c.json<DiscordFeedMessage[]>(messages)
      : c.json<DiscordFeedUnavailable>(unavailable, 503);
  });
  return routes;
}

export const discordRoutes = createDiscordRoutes(
  createDiscordFeed({ token: env.discordBotToken, channelId: env.discordFeedChannelId }),
);
