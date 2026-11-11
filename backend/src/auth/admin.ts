/**
 * `ADMIN_DISCORD_IDS`: comma-separated Discord user ids with admin rights: the admin area (bans,
 * reports; ADR-083) and the Discord avatar unlock (ADR-065). Parsed once at import.
 */
export function parseAdminDiscordIds(raw: string | undefined): ReadonlySet<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id !== ''),
  );
}

const adminDiscordIds = parseAdminDiscordIds(process.env.ADMIN_DISCORD_IDS);

export const isAdminDiscordId = (discordId: string) => adminDiscordIds.has(discordId);
