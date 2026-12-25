import { describe, expect, it } from 'vitest';
import {
  bottomBox,
  bottomTextLimit,
  discTint,
  essRect,
  evoArcRect,
  evoRingRect,
  footerBaseline,
  levelBaseline,
  mainBaseline,
  mainEffectLimit,
  nameCenterY,
  numberCenterY,
  optionColors,
  frameKind,
  nameRect,
  nameTone,
  outlineSrc,
  pieClass,
  shellSrc,
  sliceClass,
  traitsBarRect,
  traitsLine,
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

  it('digivolve discs: wedges meet at the clip centre (47 %), card-creator tints', () => {
    expect(pieClass(0, 1)).toBe('');
    for (let n = 2; n <= 4; n++)
      for (let i = 0; i < n; i++) expect(pieClass(i, n)).toContain('_at_47%_47%');
    expect(pieClass(0, 3)).toContain('from_-45deg');
    expect(discTint('Red')).toEqual(['bg-[rgba(255,170,140,0.6)] mix-blend-color']);
    expect(discTint('Green')).toHaveLength(2);
    expect(discTint('Green')[1]).toContain('mix-blend-luminosity');
    expect(discTint('Blue')).toEqual(['bg-[rgba(70,70,70,0.3)] mix-blend-luminosity']);
    expect(discTint('Yellow')).toEqual([]);
    expect(discTint('All')).toEqual([]);
  });

  it('traits line: card-creator padding, "/" between traits, "|" between parts', () => {
    const card = { ...digimon, stage: 'Champion', attribute: 'Vaccine', digiType: ['Dinosaur'] };
    expect(traitsLine(card)).toBe(
      '    Champion    |' + '        Vaccine        |' + '   Dinosaur     ',
    );
    expect(traitsLine({ ...card, digiType: ['Sword', ' Shield ', ''] })).toMatch(
      /\|   Sword\/Shield {5}$/,
    );
    expect(traitsLine({ ...card, stage: null, attribute: null, digiType: [] })).toBe('');
    // longer than 16 characters: no padding of its own
    expect(traitsLine({ ...card, stage: 'Ultimate Champion', attribute: null, digiType: [] })).toBe(
      'Ultimate Champion',
    );
  });
});

describe('effect text limits (ADR-092)', () => {
  it('the main effect ends above the art window bottom edge, below its first line', () => {
    expect(mainEffectLimit('digimon')).toBe(3140);
    expect(mainEffectLimit('link')).toBe(3140);
    expect(mainEffectLimit('mega')).toBe(3640);
    expect(mainEffectLimit('ace')).toBe(3161);
    expect(mainEffectLimit('ace-mega')).toBe(3371);
    for (const kind of ['egg', 'tamer', 'tamer-inherit', 'option', 'option-inherit'] as const)
      expect(mainEffectLimit(kind)).toBe(2997);
    expect(mainEffectLimit('dual')).toBe(2926);
    for (const kind of [
      'digimon',
      'link',
      'mega',
      'ace',
      'ace-mega',
      'egg',
      'tamer',
      'dual',
    ] as const)
      expect(mainEffectLimit(kind)).toBeGreaterThan(mainBaseline(kind));
  });

  it("the rule / DigiXros line keeps card-creator's baseline but never leaves the art window", () => {
    expect(footerBaseline('digimon')).toBe(3122);
    expect(footerBaseline('mega')).toBe(3622);
    expect(footerBaseline('ace-mega')).toBe(3342);
    expect(footerBaseline('egg')).toBe(2982);
    expect(footerBaseline('dual')).toBe(2840);
    // card-creator's 3342 lies in the name bar of an ACE below Lv.6
    expect(footerBaseline('ace')).toBe(3146);
    for (const kind of [
      'digimon',
      'link',
      'mega',
      'ace',
      'ace-mega',
      'egg',
      'tamer',
      'dual',
    ] as const)
      expect(footerBaseline(kind)).toBeLessThan(mainEffectLimit(kind));
  });

  it('the digivolve arcs lie on the ring: same rect as the ring art', () => {
    expect(evoArcRect(0)).toEqual(evoRingRect(0));
    expect(evoArcRect(1)).toEqual(evoRingRect(1));
    expect(evoRingRect(0)).toEqual([90, 672, 440, 440]);
  });

  it('the bottom text ends above its box edge', () => {
    expect(bottomTextLimit('digimon', false)).toBe(4100);
    expect(bottomTextLimit('digimon', true)).toBe(3979);
    expect(bottomTextLimit('tamer', false)).toBe(3979);
    expect(bottomTextLimit('option', false)).toBe(3979);
    expect(bottomTextLimit('tamer-inherit', false)).toBe(4100);
    expect(bottomTextLimit('egg', false)).toBe(3996);
  });
});
