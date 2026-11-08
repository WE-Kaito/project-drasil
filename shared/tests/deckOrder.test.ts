import { describe, expect, it } from 'vitest';
import { applyDeckOrder, isDeckOrderOf, moveDeckId } from '../src';

describe('isDeckOrderOf', () => {
  const owned = ['a', 'b', 'c'];
  it('accepts every owned id once, in any order', () => {
    expect(isDeckOrderOf(['c', 'a', 'b'], owned)).toBe(true);
    expect(isDeckOrderOf([], [])).toBe(true);
  });
  it('rejects missing, foreign, duplicate and non-string ids', () => {
    expect(isDeckOrderOf(['a', 'b'], owned)).toBe(false);
    expect(isDeckOrderOf(['a', 'b', 'x'], owned)).toBe(false);
    expect(isDeckOrderOf(['a', 'b', 'c', 'x'], owned)).toBe(false);
    expect(isDeckOrderOf(['a', 'a', 'b'], owned)).toBe(false);
    expect(isDeckOrderOf(['a', 'b', 3], owned)).toBe(false);
  });
  it('rejects a non-array', () => {
    expect(isDeckOrderOf('a,b,c', owned)).toBe(false);
    expect(isDeckOrderOf(null, owned)).toBe(false);
    expect(isDeckOrderOf({ 0: 'a' }, owned)).toBe(false);
  });
});

describe('applyDeckOrder', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('rearranges items to the id list', () => {
    expect(applyDeckOrder(items, ['c', 'a', 'b']).map((d) => d.id)).toEqual(['c', 'a', 'b']);
  });
  it('unlisted items keep their order after the listed ones; unknown ids are skipped', () => {
    expect(applyDeckOrder(items, ['x', 'c']).map((d) => d.id)).toEqual(['c', 'a', 'b']);
  });
  it('does not mutate the input', () => {
    applyDeckOrder(items, ['c', 'b', 'a']);
    expect(items.map((d) => d.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('moveDeckId', () => {
  it('moves forward and backward', () => {
    expect(moveDeckId(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveDeckId(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('same index leaves the order unchanged', () => {
    expect(moveDeckId(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});
