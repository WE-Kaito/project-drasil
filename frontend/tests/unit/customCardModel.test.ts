import { FALLBACK_CARD } from '@drasil/shared';
import { describe, expect, it } from 'vitest';
import {
  CUSTOM_CARD_NUMBER_PLACEHOLDER,
  digivolveCircles,
  frameColors,
  nameSize,
  normalizeMarkup,
  overflowText,
  overflowValue,
  sampleCard,
  sectionEnabled,
  sectionsFor,
  setSection,
  textDensity,
  withCardType,
} from '../../src/components/features/customCard/customCardModel';

describe('custom card model', () => {
  it('switching to Tamer clears Digimon-only stats and sections', () => {
    const ace = setSection(sampleCard('Digimon'), 'ace', true);
    const tamer = withCardType(ace, 'Tamer');
    expect(tamer).toMatchObject({
      cardType: 'Tamer',
      dp: null,
      level: null,
      stage: null,
      attribute: null,
      aceEffect: null,
      digivolveConditions: [],
    });
    expect(tamer.playCost).toBe(5);
    // a Digimon's inherited effect is no Tamer inherit: dropped (human 2026-11-16)
    expect(tamer.inheritedEffect).toBeNull();
  });

  it('switching to Digimon fills missing stats with defaults', () => {
    const digimon = withCardType(sampleCard('Option'), 'Digimon');
    expect(digimon.dp).toBe(3000);
    expect(digimon.level).toBe(3);
    expect(digimon.stage).toBe('Rookie');
    expect(digimon.digivolveConditions).toEqual([{ color: 'Red', cost: 1, level: 2 }]);
  });

  it('eggs have no play cost and no security section', () => {
    const egg = withCardType(sampleCard('Tamer'), 'Digi-Egg');
    expect(egg.playCost).toBeNull();
    expect(egg.securityEffect).toBeNull();
    expect(egg.level).toBe(2);
    expect(sectionsFor('Digi-Egg').map((s) => s.id)).toEqual(['inherited', 'rule']);
  });

  it('sections toggle on with a template and off to null', () => {
    const on = setSection(sampleCard('Digimon'), 'link', true);
    expect(sectionEnabled(on, 'link')).toBe(true);
    expect(on.linkDP).toBe(1000);
    expect(on.linkEffect).not.toBeNull();
    const off = setSection(on, 'link', false);
    expect(off).toMatchObject({ linkRequirement: null, linkEffect: null, linkDP: null });
  });

  it('ASCII keyword brackets become the data format', () => {
    expect(normalizeMarkup('<Blocker> and <De-Digivolve 1>')).toBe(
      '＜Blocker＞ and ＜De-Digivolve 1＞',
    );
    expect(normalizeMarkup('a < b')).toBe('a < b');
  });

  it('overflow text round-trips', () => {
    expect(overflowText(4)).toBe('Overflow ＜-4＞');
    expect(overflowValue('Overflow ＜-4＞')).toBe(4);
    expect(overflowValue(null)).toBeNull();
  });

  it('conditions with equal cost and level share one circle', () => {
    expect(
      digivolveCircles([
        { color: 'Blue', cost: 3, level: 4 },
        { color: 'Green', cost: 3, level: 4 },
        { color: 'Green', cost: 2, level: 4 },
      ]),
    ).toEqual([
      { cost: 3, level: 4, colors: ['Blue', 'Green'] },
      { cost: 2, level: 4, colors: ['Green'] },
    ]);
  });

  it('frame colours drop unknown names and cap at four', () => {
    expect(frameColors(['Unknown'])).toEqual(['White']);
    expect(frameColors(['Red', 'Blue', 'Green', 'Black', 'White'])).toHaveLength(4);
  });

  it('sizes and densities', () => {
    expect(nameSize('Agumon')).toBe('normal');
    expect(nameSize('Omnimon Zwart Defeat X')).toBe('long');
    expect(textDensity({ ...FALLBACK_CARD, mainEffect: 'x'.repeat(600) })).toBe('tight');
  });
});

describe('card number (human 2026-11-16)', () => {
  it('every sample and type switch keeps the CUSTOM-XXX placeholder', () => {
    expect(CUSTOM_CARD_NUMBER_PLACEHOLDER).toBe('CUSTOM-XXX');
    for (const type of ['Digimon', 'Digimon/Option', 'Digi-Egg', 'Tamer', 'Option'] as const) {
      const card = sampleCard(type);
      expect(card.cardNumber).toBe('CUSTOM-XXX');
      expect(card.uniqueCardNumber).toBe('CUSTOM-XXX');
      expect(withCardType(card, 'Tamer').cardNumber).toBe('CUSTOM-XXX');
    }
  });
});
