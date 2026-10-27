import { describe, expect, it } from 'vitest';
import { CHAT_MAX_LENGTH, normalizeChatText } from '../src';

describe('normalizeChatText', () => {
  it('trims and keeps inner whitespace and newlines', () => {
    expect(normalizeChatText('  hi there \n')).toBe('hi there');
    expect(normalizeChatText('line 1\nline 2')).toBe('line 1\nline 2');
  });

  it('rejects empty, whitespace-only and non-string input', () => {
    for (const raw of ['', '   ', '\n\t', undefined, null, 42, { text: 'x' }])
      expect(normalizeChatText(raw)).toBeNull();
  });

  it('accepts exactly the maximum length, rejects one more (no cutting)', () => {
    expect(normalizeChatText('a'.repeat(CHAT_MAX_LENGTH))).toHaveLength(CHAT_MAX_LENGTH);
    expect(normalizeChatText('a'.repeat(CHAT_MAX_LENGTH + 1))).toBeNull();
    // the limit applies after trimming
    expect(normalizeChatText(` ${'a'.repeat(CHAT_MAX_LENGTH)} `)).toHaveLength(CHAT_MAX_LENGTH);
  });
});
