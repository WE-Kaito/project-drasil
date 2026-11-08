import { describe, expect, it } from 'vitest';
import { DISCORD_AVATAR_UNLOCK_WINS, discordAvatarUrl } from '../src';

describe('discordAvatarUrl (ADR-065)', () => {
  it('builds the CDN avatar URL from id and hash as a 128 px png', () => {
    expect(discordAvatarUrl('80351110224678912', '8342729096ea3675442027381ff50dfe')).toBe(
      'https://cdn.discordapp.com/avatars/80351110224678912/8342729096ea3675442027381ff50dfe.png?size=128',
    );
  });

  it('stays png for an animated (a_) hash', () => {
    expect(discordAvatarUrl('1', 'a_1269e74af4df7417b13759eae50c83dc')).toBe(
      'https://cdn.discordapp.com/avatars/1/a_1269e74af4df7417b13759eae50c83dc.png?size=128',
    );
  });

  it.each([
    ['80351110224678912', 80351110224678912n],
    ['1234567890123456789', 1234567890123456789n],
    ['0', 0n],
  ])('without a hash: the default avatar (id >> 22) %% 6 for %s', (id, big) => {
    const index = (big >> 22n) % 6n;
    expect(discordAvatarUrl(id, null)).toBe(
      `https://cdn.discordapp.com/embed/avatars/${index}.png`,
    );
    expect(discordAvatarUrl(id, '')).toBe(`https://cdn.discordapp.com/embed/avatars/${index}.png`);
  });

  it('a known id maps to its default index', () => {
    // 80351110224678912 >> 22 = 19157197529, % 6 = 5
    expect(discordAvatarUrl('80351110224678912', undefined)).toBe(
      'https://cdn.discordapp.com/embed/avatars/5.png',
    );
  });

  it('a non-numeric id falls back to index 0 instead of throwing', () => {
    expect(discordAvatarUrl('not-an-id', null)).toBe(
      'https://cdn.discordapp.com/embed/avatars/0.png',
    );
  });

  it('unlocks at 100 wins', () => {
    expect(DISCORD_AVATAR_UNLOCK_WINS).toBe(100);
  });
});
