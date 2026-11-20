import { FALLBACK_CARD } from '@drasil/shared';
import { describe, expect, it } from 'vitest';
import { effectTokens } from '../../src/components/features/cards/effectTokens';

describe('effect token cache', () => {
  it('reuses tokens for the same card object', () => {
    const card = { ...FALLBACK_CARD, uniqueCardNumber: 'CACHE-1', mainEffect: '[On Play] Draw 1.' };
    expect(effectTokens(card, 'mainEffect')).toBe(effectTokens(card, 'mainEffect'));
  });

  it('recomputes for a new object with the same number (edited draft)', () => {
    const card = { ...FALLBACK_CARD, uniqueCardNumber: 'CACHE-2', mainEffect: 'old text' };
    const before = effectTokens(card, 'mainEffect');
    const edited = { ...card, mainEffect: 'new text' };
    const after = effectTokens(edited, 'mainEffect');
    expect(after).not.toBe(before);
    expect(JSON.stringify(after)).toContain('new text');
  });
});
