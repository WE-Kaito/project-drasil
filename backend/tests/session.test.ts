import { describe, expect, it } from 'vitest';
import {
  generateToken,
  hashToken,
  isExpired,
  needsRefresh,
  newExpiry,
  SESSION_REFRESH_THRESHOLD_MS,
  SESSION_TTL_MS,
} from '../src/auth/session';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-10-17T12:00:00Z');
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

describe('session helpers', () => {
  it('generateToken: 32 bytes as base64url (43 chars), unique', () => {
    const a = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a, 'base64url')).toHaveLength(32);
    expect(generateToken()).not.toBe(a);
  });

  it('hashToken: deterministic sha256 hex', () => {
    expect(hashToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abd')).not.toBe(hashToken('abc'));
  });

  it('TTL is 30 days, refresh threshold 15 days', () => {
    expect(SESSION_TTL_MS).toBe(30 * DAY);
    expect(SESSION_REFRESH_THRESHOLD_MS).toBe(15 * DAY);
  });

  it('isExpired: expired at and after expiresAt, valid before', () => {
    expect(isExpired(at(1), now)).toBe(false);
    expect(isExpired(at(0), now)).toBe(true);
    expect(isExpired(at(-1), now)).toBe(true);
  });

  it('needsRefresh: only when less than 15 days are left', () => {
    expect(needsRefresh(at(20 * DAY), now)).toBe(false);
    expect(needsRefresh(at(15 * DAY), now)).toBe(false);
    expect(needsRefresh(at(15 * DAY - 1), now)).toBe(true);
    expect(needsRefresh(at(DAY), now)).toBe(true);
  });

  it('newExpiry = now + 30 days', () => {
    expect(newExpiry(now)).toEqual(at(30 * DAY));
  });
});
