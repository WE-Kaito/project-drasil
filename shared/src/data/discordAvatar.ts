/**
 * Wins (standard + starter) that unlock the Discord avatar option (ADR-065; 25 since human
 * 2027-01-01, before 100).
 */
export const DISCORD_AVATAR_UNLOCK_WINS = 25;

const CDN = 'https://cdn.discordapp.com';

/**
 * The user's Discord avatar as a static 128 px PNG (ADR-065): the uploaded avatar when `hash`
 * exists (always `.png`, also for animated `a_` hashes), else Discord's default avatar with the
 * index `(discordId >> 22) % 6`. A non-numeric id (never from Discord) falls back to index 0.
 */
export function discordAvatarUrl(discordId: string, hash: string | null | undefined): string {
  if (hash) return `${CDN}/avatars/${discordId}/${hash}.png?size=128`;
  const index = /^\d+$/.test(discordId) ? (BigInt(discordId) >> 22n) % 6n : 0n;
  return `${CDN}/embed/avatars/${index}.png`;
}
