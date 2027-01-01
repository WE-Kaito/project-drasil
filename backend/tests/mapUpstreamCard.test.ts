import { describe, expect, it } from 'vitest';
import { buildImageUrl, mapUpstreamCard, parseRarity } from '../src/cards/mapUpstreamCard';
import { agumon, option, restrictions } from './fixtures/upstreamCards';

describe('mapUpstreamCard', () => {
  it('maps every field like the old backend', () => {
    expect(mapUpstreamCard(agumon)).toEqual({
      uniqueCardNumber: 'BT1-010',
      name: 'Agumon',
      imgUrl: 'https://web-garage.takaotaku.de/BT1-010.webp',
      cardType: 'Digimon',
      color: ['Red', 'Yellow'],
      attribute: 'Vaccine',
      cardNumber: 'BT1-010',
      digivolveConditions: [{ color: 'Red', cost: 0, level: '2' }],
      specialDigivolve: null,
      stage: 'Rookie',
      digiType: ['Reptile', 'Dinosaur'],
      dp: 2000,
      playCost: 3,
      level: 3,
      mainEffect: '[On Play] Reveal 5.',
      inheritedEffect: '[Your Turn] +1000 DP',
      aceEffect: null,
      burstDigivolve: null,
      digiXros: null,
      dnaDigivolve: null,
      securityEffect: null,
      rule: null,
      linkDP: 2000,
      linkEffect: null,
      linkRequirement: null,
      assembly: null,
      dualEffect: null,
      optionCardColorRequirement: null,
      optionCardEffect: null,
      restrictions,
      illustrator: 'Someone',
      rarity: 'C',
    });
  });

  it('rarity: the six known values (trimmed, any case); "-", missing and unknown → null', () => {
    for (const r of ['C', 'U', 'R', 'SR', 'SEC', 'P']) {
      expect(mapUpstreamCard({ ...agumon, rarity: r })!.rarity).toBe(r);
    }
    expect(parseRarity(' sec ')).toBe('SEC');
    expect(parseRarity('-')).toBeNull();
    expect(parseRarity('UR')).toBeNull();
    expect(parseRarity(undefined)).toBeNull();
    expect(parseRarity(3)).toBeNull();
    const { rarity: _rarity, ...noRarity } = agumon;
    expect(mapUpstreamCard(noRarity)!.rarity).toBeNull();
  });

  it('"-" fields → null, image falls back to the id, odd numbers → 0 / null', () => {
    const card = mapUpstreamCard(option)!;
    expect(card.imgUrl).toBe('https://web-garage.takaotaku.de/ST1-16.webp');
    expect(card.attribute).toBeNull();
    expect(card.stage).toBeNull();
    expect(card.dp).toBeNull();
    expect(card.level).toBeNull();
    expect(card.mainEffect).toBeNull();
    expect(card.linkDP).toBeNull();
    expect(card.digiType).toEqual(['-']);
    // the level is text, handed through as upstream writes it
    expect(card.digivolveConditions).toEqual([{ color: 'Red', cost: 0, level: 'Lv.6' }]);
    expect(card.optionCardEffect).toBe('Delete 1 Digimon.');
  });

  it('entries without id or English name, and category placeholders, are not cards', () => {
    const { name: _name, ...noName } = agumon;
    expect(mapUpstreamCard(noName)).toBeNull();
    expect(mapUpstreamCard({ ...agumon, id: '' })).toBeNull();
    expect(mapUpstreamCard({ ...agumon, name: { english: '[[:Category:|]]' } })).toBeNull();
    expect(mapUpstreamCard('nope')).toBeNull();
  });

  it('a digivolve condition keeps its level text: a number or a stage; none is null', () => {
    const levels = (...raw: unknown[]) =>
      mapUpstreamCard({
        ...agumon,
        digivolveCondition: raw.map((level) => ({ color: 'Red', cost: '4', level })),
      })!.digivolveConditions.map((condition) => condition.level);
    expect(levels('5', 'Ult.', ' 4 ')).toEqual(['5', 'Ult.', '4']);
    expect(levels('-', '', '  ', undefined, 5)).toEqual([null, null, null, null, null]);
  });

  it('a malformed level throws (the sync skips that card)', () => {
    expect(() => mapUpstreamCard({ ...agumon, cardLv: '3' })).toThrow(/cardLv/);
  });

  it('missing optional fields do not throw', () => {
    const card = mapUpstreamCard({ id: 'X-1', name: { english: 'X' } })!;
    expect(card.color).toEqual(['']);
    expect(card.digivolveConditions).toEqual([]);
    expect(card.restrictions).toBeNull();
    expect(card.illustrator).toBeNull();
  });
});

describe('buildImageUrl', () => {
  it('uses the file name without extension, else the id', () => {
    expect(buildImageUrl('assets/images/cards/P-038_P4-J.png', 'P-038_P4')).toBe(
      'https://web-garage.takaotaku.de/P-038_P4-J.webp',
    );
    expect(buildImageUrl('  ', 'EX1-001')).toBe('https://web-garage.takaotaku.de/EX1-001.webp');
    expect(buildImageUrl(null, 'EX1-001')).toBe('https://web-garage.takaotaku.de/EX1-001.webp');
  });
});
