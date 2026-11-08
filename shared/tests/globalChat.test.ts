import { describe, expect, it } from 'vitest';
import {
  GLOBAL_CHAT_DELETE_RATE_LIMIT_MS,
  GLOBAL_CHAT_MAX_LENGTH,
  GLOBAL_CHAT_RATE_LIMIT_MS,
  checkGlobalChatDelete,
  checkGlobalChatPost,
  globalChatCursor,
  globalChatRateLimited,
  parseGlobalChatCursor,
  replyCountLabel,
} from '../src/index';

describe('checkGlobalChatPost', () => {
  it('trims the body and keeps inner whitespace and newlines', () => {
    expect(checkGlobalChatPost({ body: '  hi\n  there  ' })).toEqual({
      ok: true,
      body: 'hi\n  there',
      parentId: null,
    });
  });

  it('accepts exactly the maximum length and rejects one more (never cuts)', () => {
    const max = 'a'.repeat(GLOBAL_CHAT_MAX_LENGTH);
    expect(checkGlobalChatPost({ body: max })).toMatchObject({ ok: true, body: max });
    expect(checkGlobalChatPost({ body: `${max}a` })).toEqual({ ok: false, code: 'invalid_body' });
    // Surrounding whitespace does not count.
    expect(checkGlobalChatPost({ body: `  ${max}  ` })).toMatchObject({ ok: true });
  });

  it('rejects empty, whitespace-only and non-string bodies', () => {
    for (const raw of [{ body: '' }, { body: ' \n\t ' }, { body: 3 }, {}, null, 'text', 7]) {
      expect(checkGlobalChatPost(raw)).toEqual({ ok: false, code: 'invalid_body' });
    }
  });

  it('passes a parent id through and rejects malformed ones', () => {
    expect(checkGlobalChatPost({ body: 'x', parentId: 'm1' })).toEqual({
      ok: true,
      body: 'x',
      parentId: 'm1',
    });
    expect(checkGlobalChatPost({ body: 'x', parentId: null })).toMatchObject({ parentId: null });
    for (const parentId of ['', 5, {}, 'p'.repeat(65)]) {
      expect(checkGlobalChatPost({ body: 'x', parentId })).toEqual({
        ok: false,
        code: 'invalid_parent',
      });
    }
  });
});

describe('globalChatRateLimited', () => {
  it('allows the first post and one after the window, blocks inside it', () => {
    expect(globalChatRateLimited(undefined, 1000)).toBe(false);
    expect(globalChatRateLimited(1000, 1000 + GLOBAL_CHAT_RATE_LIMIT_MS - 1)).toBe(true);
    expect(globalChatRateLimited(1000, 1000 + GLOBAL_CHAT_RATE_LIMIT_MS)).toBe(false);
  });

  it('takes another window for deletes (1 s)', () => {
    expect(GLOBAL_CHAT_DELETE_RATE_LIMIT_MS).toBe(1000);
    expect(globalChatRateLimited(1000, 1999, GLOBAL_CHAT_DELETE_RATE_LIMIT_MS)).toBe(true);
    expect(globalChatRateLimited(1000, 2000, GLOBAL_CHAT_DELETE_RATE_LIMIT_MS)).toBe(false);
  });
});

describe('checkGlobalChatDelete', () => {
  it('returns the id and rejects malformed payloads', () => {
    expect(checkGlobalChatDelete({ id: 'abc' })).toBe('abc');
    expect(checkGlobalChatDelete({ id: '' })).toBeNull();
    expect(checkGlobalChatDelete({ id: 'x'.repeat(65) })).toBeNull();
    expect(checkGlobalChatDelete({ id: 5 })).toBeNull();
    expect(checkGlobalChatDelete({})).toBeNull();
    expect(checkGlobalChatDelete(null)).toBeNull();
    expect(checkGlobalChatDelete('abc')).toBeNull();
  });
});

describe('chat cursor', () => {
  it('round-trips and rejects malformed input', () => {
    const cursor = globalChatCursor({ createdAt: 1_700_000_000_123, id: 'a_b-c' });
    expect(cursor).toBe('1700000000123_a_b-c');
    expect(parseGlobalChatCursor(cursor)).toEqual({ createdAt: 1_700_000_000_123, id: 'a_b-c' });
    for (const raw of [undefined, '', '_x', 'abc_x', '12_', '-1_x', 5, `1_${'x'.repeat(65)}`]) {
      expect(parseGlobalChatCursor(raw)).toBeNull();
    }
  });
});

describe('replyCountLabel', () => {
  it('is empty at 0, singular at 1, plural above', () => {
    expect(replyCountLabel(0)).toBe('');
    expect(replyCountLabel(1)).toBe('1 reply');
    expect(replyCountLabel(2)).toBe('2 replies');
  });
});
