import { describe, expect, it } from 'vitest';
import { AVATARS, DEFAULT_AVATAR_ID, isAvatarId } from '../src';

describe('AVATARS', () => {
  it('has all 131 avatars of the old list, in order', () => {
    expect(AVATARS).toHaveLength(131);
    expect(AVATARS[0]).toEqual({ id: 'ancientirismon', artist: 'Tortoiseshel' });
    expect(AVATARS.at(-1)).toEqual({ id: 'pristimon', artist: 'Drak' });
  });

  it('ids are unique', () => {
    expect(new Set(AVATARS.map((a) => a.id)).size).toBe(AVATARS.length);
  });

  it('ids are kebab-case slugs of the old names', () => {
    for (const avatar of AVATARS) expect(avatar.id).toMatch(/^[a-z0-9-]+$/);
    const ids = AVATARS.map((a) => a.id);
    // "DarkKnightmon X", "V-Mon", "Agumon 2006", "Imperialdramon PM"
    expect(ids).toEqual(
      expect.arrayContaining(['darkknightmon-x', 'v-mon', 'agumon-2006', 'imperialdramon-pm']),
    );
  });

  it('the default avatar is a selectable one', () => {
    expect(DEFAULT_AVATAR_ID).toBe('pteromon');
    expect(AVATARS.some((a) => a.id === DEFAULT_AVATAR_ID)).toBe(true);
    expect(isAvatarId(DEFAULT_AVATAR_ID)).toBe(true);
  });

  it('isAvatarId accepts list ids only', () => {
    expect(isAvatarId('guilmon')).toBe(true);
    expect(isAvatarId('Guilmon')).toBe(false);
    expect(isAvatarId('placeholder')).toBe(false);
    expect(isAvatarId('')).toBe(false);
  });
});
