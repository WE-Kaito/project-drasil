import { describe, expect, it } from 'vitest';
import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN, normalizeDisplayName } from '../src';

describe('normalizeDisplayName', () => {
  it('trims and collapses inner whitespace', () => {
    expect(normalizeDisplayName('  Tamer   of \t Light  ')).toBe('Tamer of Light');
  });

  it('accepts the min and max length', () => {
    expect(normalizeDisplayName('a'.repeat(DISPLAY_NAME_MIN))).toBe('aa');
    expect(normalizeDisplayName('a'.repeat(DISPLAY_NAME_MAX))).toBe('a'.repeat(24));
  });

  it('rejects too short (after trimming) and too long', () => {
    expect(normalizeDisplayName('')).toBeNull();
    expect(normalizeDisplayName('   a   ')).toBeNull();
    expect(normalizeDisplayName('a'.repeat(DISPLAY_NAME_MAX + 1))).toBeNull();
  });

  it('counts characters by code point', () => {
    expect(normalizeDisplayName('🐉'.repeat(DISPLAY_NAME_MAX))).toBe('🐉'.repeat(24));
  });
});
