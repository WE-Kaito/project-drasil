import { describe, expect, it } from 'vitest';
import {
  bottomBox,
  essRect,
  levelBaseline,
  mainBaseline,
  nameCenterY,
  numberCenterY,
  optionColors,
  frameKind,
  nameRect,
  nameTone,
  outlineSrc,
  shellSrc,
  sliceClass,
  traitsBarRect,
} from '../../src/components/features/customCard/cardFrames';
import { sampleCard, setSection } from '../../src/components/features/customCard/customCardModel';

const digimon = sampleCard('Digimon');

describe('custom card frames', () => {
  it('frame layout per card', () => {
    expect(frameKind(digimon)).toBe('digimon');
    expect(frameKind({ ...digimon, level: 6, inheritedEffect: null })).toBe('mega');
    expect(frameKind({ ...digimon, level: 6 })).toBe('digimon');
    expect(frameKind({ ...digimon, aceEffect: 'Overflow ＜-4＞' })).toBe('ace');
    expect(frameKind({ ...digimon, level: 6, aceEffect: 'Overflow ＜-4＞' })).toBe('ace-mega');
    expect(frameKind(setSection(digimon, 'link', true))).toBe('link');
    expect(frameKind(sampleCard('Digimon/Option'))).toBe('dual');
    expect(frameKind(sampleCard('Digi-Egg'))).toBe('egg');
    expect(frameKind({ ...sampleCard('Tamer'), inheritedEffect: null })).toBe('tamer');
    expect(frameKind({ ...sampleCard('Tamer'), inheritedEffect: 'x' })).toBe('tamer-inherit');
    expect(frameKind({ ...sampleCard('Option'), inheritedEffect: 'x' })).toBe('option-inherit');
  });

  it('frame images per kind and colour', () => {
    expect(shellSrc('mega')).toMatch(/shell-mega\.webp$/);
    expect(outlineSrc('digimon', 'Blue')).toMatch(/outline-blue\.webp$/);
    expect(outlineSrc('tamer', 'Blue')).toMatch(/outline-egg-blue\.webp$/);
    expect(outlineSrc('option', 'Blue')).toMatch(/outline-option\.webp$/);
    expect(bottomBox('digimon', 'Red', false)?.src).toMatch(/inherited-red\.webp$/);
    expect(bottomBox('digimon', 'Red', true)?.src).toMatch(/security-mon-red\.webp$/);
    expect(bottomBox('tamer', 'Red', true)?.src).toMatch(/security-red\.webp$/);
    expect(bottomBox('mega', 'Red', false)).toBeNull();
  });

  it('positions follow the layout (canvas units)', () => {
    expect(nameRect('digimon')[1]).toBe(3185);
    expect(nameRect('mega')[1]).toBe(3685);
    expect(nameRect('ace')[1]).toBe(3215);
    expect(traitsBarRect('digimon')[1]).toBe(3185 + 273);
    expect(essRect('digimon', true)).toBeNull();
    expect(essRect('link', false)?.rotated).toBe(true);
    expect(essRect('ace', false)?.rect).toEqual([270, 3835, 250, 250]);
    expect(essRect('ace-mega', false)).toBeNull();
    expect(numberCenterY('mega', { ...digimon, level: 6, stage: 'Ultimate' })).toBe(3785);
    // card-creator's text offsets
    expect(mainBaseline('digimon')).toBe(2572);
    expect(mainBaseline('mega')).toBe(3072);
    expect(mainBaseline('tamer')).toBe(2432);
    expect(mainBaseline('dual')).toBe(2290);
    expect(nameCenterY('digimon', true)).toBe(3328);
    expect(nameCenterY('egg', false)).toBe(3328 - 125 + 30);
    expect(levelBaseline('mega')).toBe(4000);
    expect(numberCenterY('digimon', digimon)).toBe(3295);
    expect(numberCenterY('dual', sampleCard('Digimon/Option'))).toBe(3000);
  });

  it('dual: option colours from the requirement, else the card colours', () => {
    const dual = sampleCard('Digimon/Option');
    expect(optionColors({ ...dual, color: ['Yellow', 'Blue'] })).toEqual(['Yellow', 'Blue']);
    expect(optionColors({ ...dual, optionCardColorRequirement: 'Red/Yellow' })).toEqual([
      'Red',
      'Yellow',
    ]);
    expect(dual.dualEffect).toBe('[Arts Digivolve]');
    expect(dual.optionCardEffect).toMatch(/\[Main\]/);
    const off = setSection(dual, 'dual', false);
    expect([off.optionCardEffect, off.dualEffect]).toEqual([null, null]);
    expect(setSection(off, 'dual', true).dualEffect).toBe('[Arts Digivolve]');
  });

  it('multi-colour: equal vertical strips; name tone', () => {
    expect(sliceClass(0, 1)).toBe('');
    expect(sliceClass(1, 2)).toContain('inset(0_0_0_50%)');
    expect(sliceClass(2, 3)).toContain('66.667%');
    expect(nameTone(['Red'])).toBe('light');
    expect(nameTone(['Yellow', 'White'])).toBe('dark');
    expect(nameTone(['Yellow', 'Green'])).toBe('outlined');
  });
});
