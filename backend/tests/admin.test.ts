import { describe, expect, it } from 'vitest';
import { parseAdminDiscordIds } from '../src/auth/admin';

describe('parseAdminDiscordIds (ADR-065)', () => {
  it('splits on commas, trims and ignores empties', () => {
    expect([...parseAdminDiscordIds(' 111 , ,222,, 333 ')]).toEqual(['111', '222', '333']);
  });

  it('unset or blank → nobody', () => {
    expect(parseAdminDiscordIds(undefined).size).toBe(0);
    expect(parseAdminDiscordIds('').size).toBe(0);
    expect(parseAdminDiscordIds(' , ').size).toBe(0);
  });
});
