import { describe, expect, it } from 'vitest';
import { discordIdFromPlaceholderEmail, placeholderEmail } from '../src/auth/discordIdentity';

describe('discord placeholder identity', () => {
  it('round-trips a Discord snowflake through the placeholder email', () => {
    expect(placeholderEmail('80351110224678912')).toBe('80351110224678912@discord.invalid');
    expect(discordIdFromPlaceholderEmail('80351110224678912@discord.invalid')).toBe(
      '80351110224678912',
    );
  });

  it('returns null for anything that is not our placeholder', () => {
    expect(discordIdFromPlaceholderEmail('someone@example.com')).toBeNull();
    expect(discordIdFromPlaceholderEmail('abc@discord.invalid')).toBeNull();
    expect(discordIdFromPlaceholderEmail('@discord.invalid')).toBeNull();
  });
});
