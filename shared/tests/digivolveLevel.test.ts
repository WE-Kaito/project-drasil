import { describe, expect, it } from 'vitest';
import { digivolveGroups, digivolveLevelLabel, digivolveLevelText } from '../src';

describe('digivolve condition level (text, human 2027-01-01)', () => {
  it('stored levels: a number of older data becomes text, nothing is null', () => {
    expect(digivolveLevelText(5)).toBe('5');
    expect(digivolveLevelText(0)).toBe('0');
    expect(digivolveLevelText('5')).toBe('5');
    expect(digivolveLevelText('Ult.')).toBe('Ult.');
    for (const none of [null, undefined, '', {}, true]) expect(digivolveLevelText(none)).toBeNull();
  });

  it('label: "Lv." before a number, any other text as it is', () => {
    expect(digivolveLevelLabel('5')).toBe('Lv.5');
    expect(digivolveLevelLabel('0')).toBe('Lv.0');
    expect(digivolveLevelLabel('Ult.')).toBe('Ult.');
    expect(digivolveLevelLabel('Lv.6')).toBe('Lv.6');
    expect(digivolveLevelLabel(null)).toBe('');
  });

  it('groups: the same cost and level share a group, each colour once, in card order', () => {
    expect(
      digivolveGroups([
        { color: 'Red', cost: 4, level: '5' },
        { color: 'All', cost: 4, level: 'Ult.' },
        { color: 'Blue', cost: 4, level: '5' },
        { color: 'Red', cost: 4, level: '5' },
        { color: 'Green', cost: 2, level: '5' },
        { color: 'Black', cost: 2, level: null },
      ]),
    ).toEqual([
      { cost: 4, level: '5', colors: ['Red', 'Blue'] },
      { cost: 4, level: 'Ult.', colors: ['All'] },
      { cost: 2, level: '5', colors: ['Green'] },
      { cost: 2, level: null, colors: ['Black'] },
    ]);
    expect(digivolveGroups([])).toEqual([]);
  });
});
