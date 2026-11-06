import { describe, expect, it } from 'vitest';
import { canPlaceInPile, isEggCard } from '../src';
import { TOKEN_ID, ctx } from './reducer/helpers';

describe('pile type guard (divergence #95)', () => {
  it('isEggCard: Digi-Egg yes, others and tokens no, unknown ids undefined', () => {
    expect(isEggCard(ctx, 'EGG')).toBe(true);
    expect(isEggCard(ctx, 'D1')).toBe(false);
    expect(isEggCard(ctx, 'TAMER')).toBe(false);
    expect(isEggCard(ctx, TOKEN_ID)).toBe(false);
    expect(isEggCard(ctx, 'NOPE')).toBeUndefined();
  });

  it('the deck takes no egg', () => {
    expect(canPlaceInPile(ctx, ['D1'], 'deck')).toBe(true);
    expect(canPlaceInPile(ctx, ['EGG'], 'deck')).toBe(false);
  });

  it('the egg deck takes only eggs (tokens count as non-eggs)', () => {
    expect(canPlaceInPile(ctx, ['EGG'], 'eggDeck')).toBe(true);
    expect(canPlaceInPile(ctx, ['D1'], 'eggDeck')).toBe(false);
    expect(canPlaceInPile(ctx, [TOKEN_ID], 'eggDeck')).toBe(false);
    expect(canPlaceInPile(ctx, [TOKEN_ID], 'deck')).toBe(true);
  });

  it('a group fits only when every card fits', () => {
    expect(canPlaceInPile(ctx, ['D1', 'D2', 'TAMER'], 'deck')).toBe(true);
    expect(canPlaceInPile(ctx, ['D1', 'EGG'], 'deck')).toBe(false);
    expect(canPlaceInPile(ctx, ['EGG', 'EGG'], 'eggDeck')).toBe(true);
    expect(canPlaceInPile(ctx, ['EGG', 'D1'], 'eggDeck')).toBe(false);
  });

  it('other zones take everything; unknown ids never block', () => {
    for (const zone of ['hand', 'security', 'trash', 'reveal'] as const)
      expect(canPlaceInPile(ctx, ['EGG', 'D1', TOKEN_ID], zone)).toBe(true);
    expect(canPlaceInPile(ctx, ['NOPE'], 'deck')).toBe(true);
    expect(canPlaceInPile(ctx, ['NOPE'], 'eggDeck')).toBe(true);
    expect(canPlaceInPile(ctx, [], 'eggDeck')).toBe(true);
  });
});
