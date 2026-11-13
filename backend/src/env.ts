/*
 * Reads and validates process.env once. Importing this module fails fast with a clear message
 * when a required variable is missing.
 */
const REQUIRED = [
  'BACKEND_ORIGIN',
  'FRONTEND_ORIGIN',
  'DISCORD_CLIENT_ID',
  'DISCORD_CLIENT_SECRET',
  'DATABASE_URL',
] as const;

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
}

const read = (name: (typeof REQUIRED)[number]) => process.env[name] as string;

export const env = {
  port: Number(process.env.PORT ?? 3000),
  isProduction: process.env.NODE_ENV === 'production',
  backendOrigin: read('BACKEND_ORIGIN'),
  frontendOrigin: read('FRONTEND_ORIGIN'),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  discordClientId: read('DISCORD_CLIENT_ID'),
  discordClientSecret: read('DISCORD_CLIENT_SECRET'),
  databaseUrl: read('DATABASE_URL'),
  /** Optional (ADR-083): Discord webhook for new reports; empty = no webhook post. */
  discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL || undefined,
  /** Optional (ADR-086): bot token + channel id of the home news feed; either empty = feed off. */
  discordBotToken: process.env.DISCORD_BOT_TOKEN || undefined,
  discordFeedChannelId: process.env.DISCORD_FEED_CHANNEL_ID || undefined,
} as const;
