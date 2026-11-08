import { useQuery } from '@tanstack/react-query';

/** The Drasil Discord server (widget enabled in its settings). */
export const DISCORD_GUILD_ID = '1150647855426568224';
export const DISCORD_WIDGET_URL = `https://discord.com/api/guilds/${DISCORD_GUILD_ID}/widget.json`;
/** Fixed invite link of the home page's Join button. */
export const DISCORD_INVITE_URL = 'https://discord.gg/sBdByGAh2y';

export interface DiscordWidget {
  name: string;
  presenceCount: number;
}

async function fetchWidget(): Promise<DiscordWidget> {
  // Public endpoint, no cookies; Discord answers with CORS `*`.
  const res = await fetch(DISCORD_WIDGET_URL);
  if (!res.ok) throw new Error(`Discord widget failed with ${res.status}`);
  const body = (await res.json()) as { name?: unknown; presence_count?: unknown };
  if (typeof body.name !== 'string' || typeof body.presence_count !== 'number') {
    throw new Error('Discord widget: unexpected body');
  }
  return { name: body.name, presenceCount: body.presence_count };
}

/**
 * Server name + online count of the Discord server, refetched every 60 s while the home page is
 * open. On failure `data` stays undefined (or keeps the last good value): the bar shows "Discord".
 */
export function useDiscordWidget() {
  return useQuery({
    queryKey: ['discord-widget'],
    queryFn: fetchWidget,
    refetchInterval: 60_000,
    staleTime: 55_000,
    retry: false,
  });
}
