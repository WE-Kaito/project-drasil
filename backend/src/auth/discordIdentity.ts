/*
 * Discord scope is `identify` only, so Discord sends no email. Better Auth requires one, so the
 * user gets a non-deliverable placeholder (RFC 2606 `.invalid`). The Discord id is derived from
 * it when the user row is created, because Better Auth drops `input: false` fields from
 * `mapProfileToUser`, and `discordId` must stay `input: false` so clients cannot set it.
 */
const PLACEHOLDER_DOMAIN = '@discord.invalid';

export function placeholderEmail(discordId: string): string {
  return `${discordId}${PLACEHOLDER_DOMAIN}`;
}

export function discordIdFromPlaceholderEmail(email: string): string | null {
  if (!email.endsWith(PLACEHOLDER_DOMAIN)) return null;
  const id = email.slice(0, -PLACEHOLDER_DOMAIN.length);
  return /^\d+$/.test(id) ? id : null;
}
