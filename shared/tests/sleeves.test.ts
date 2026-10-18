import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EGG_SLEEVE_ID,
  DEFAULT_SLEEVE_ID,
  EGG_SLEEVES,
  SLEEVES,
  isEggSleeveId,
  isSleeveId,
} from '../src';

describe('sleeves', () => {
  it('has the old lists: 120 main and 14 egg sleeves, in order', () => {
    expect(SLEEVES).toHaveLength(120);
    expect(EGG_SLEEVES).toHaveLength(14);
    expect(SLEEVES[0]).toEqual({ id: 'default', name: 'Default', artist: '', ext: 'jpg' });
    expect(SLEEVES.at(-1)).toEqual({
      id: 'murasamemon',
      name: 'Murasamemon',
      artist: 'gigadrillx',
      ext: 'png',
    });
    expect(EGG_SLEEVES.at(-1)).toEqual({
      id: 'negamon',
      name: 'Negamon',
      artist: 'TicoSanchezz',
      ext: 'png',
    });
  });

  it('ids are unique kebab slugs of the names', () => {
    for (const list of [SLEEVES, EGG_SLEEVES]) {
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
      for (const s of list) {
        expect(s.id).toBe(
          s.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
        );
      }
    }
    expect(SLEEVES.map((s) => s.id)).toEqual(
      expect.arrayContaining(['default-purple', 'tsukaimon-2', 'abbadomon-core', 'lucemon-cm']),
    );
  });

  it('only the eight defaults are jpg', () => {
    expect(SLEEVES.filter((s) => s.ext === 'jpg').map((s) => s.id)).toEqual([
      'default',
      'default-black',
      'default-white',
      'default-red',
      'default-blue',
      'default-green',
      'default-yellow',
      'default-purple',
    ]);
  });

  it('guards and defaults', () => {
    expect(isSleeveId(DEFAULT_SLEEVE_ID)).toBe(true);
    expect(isEggSleeveId(DEFAULT_EGG_SLEEVE_ID)).toBe(true);
    expect(isSleeveId('rainbow')).toBe(true);
    expect(isEggSleeveId('rainbow')).toBe(false);
    expect(isEggSleeveId('tsunomon-with-dorimon')).toBe(true);
    expect(isSleeveId('nope')).toBe(false);
  });
});
