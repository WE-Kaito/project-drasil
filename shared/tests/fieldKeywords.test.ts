import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  detectEffectKeywords,
  detectSecurityAttacks,
  extractStandaloneEffectKeywords,
  extractStandaloneSecurityAttackModifier,
  hasModifierMenu,
  isTamerWithDp,
  supportsAutoDetectedEffectKeywords,
  type Card,
} from '../src/index';

const card = (over: Partial<Card>): Card => ({ ...FALLBACK_CARD, cardType: 'Digimon', ...over });

describe('standalone keyword lines (legacy effectKeywords.ts)', () => {
  it('takes keyword-only lines, ignores keywords in effect prose', () => {
    expect(
      extractStandaloneEffectKeywords('＜Blocker＞\n[All Turns] This Digimon gains ＜Rush＞.'),
    ).toEqual(['Blocker']);
    expect(extractStandaloneEffectKeywords('＜Jamming＞ ＜Reboot＞')).toEqual([
      'Jamming',
      'Reboot',
    ]);
    expect(extractStandaloneEffectKeywords('＜Blocker＞\r\n＜Blocker＞.')).toEqual(['Blocker']);
    expect(extractStandaloneEffectKeywords(null)).toEqual([]);
  });

  it('shortens Decode / Succession / Partition / Decoy labels', () => {
    expect(
      extractStandaloneEffectKeywords(
        '＜Decode (Black Lv.4)＞\n＜Partition (x)＞\n＜Decoy (Red)＞\n＜Succession＞',
      ),
    ).toEqual(['Decode', 'Partition', 'Decoy', 'Succession']);
    expect(extractStandaloneEffectKeywords('＜Decoder＞')).toEqual(['Decoder']);
  });

  it('sums ＜Security Attack ±n＞ and keeps them out of the keywords', () => {
    const text =
      '＜Security Attack +1＞ ＜Blocker＞\n＜Security A. -2＞\n[Your Turn] ＜Security Attack +5＞ prose';
    expect(extractStandaloneSecurityAttackModifier(text)).toBe(-1);
    expect(extractStandaloneEffectKeywords(text)).toEqual(['Blocker']);
    expect(extractStandaloneSecurityAttackModifier('＜Security +2＞')).toBe(2);
  });

  it('auto-detection only for Digimon types', () => {
    expect(supportsAutoDetectedEffectKeywords('Digimon')).toBe(true);
    expect(supportsAutoDetectedEffectKeywords('Digimon/Option')).toBe(true);
    expect(supportsAutoDetectedEffectKeywords('Tamer')).toBe(false);
    expect(supportsAutoDetectedEffectKeywords('Option/Digimon')).toBe(false);
  });
});

describe('detectEffectKeywords / detectSecurityAttacks', () => {
  const top = card({ mainEffect: '＜Blocker＞\n＜Security Attack +1＞' });
  const src = card({
    inheritedEffect: '＜Jamming＞\n＜Security Attack +1＞',
    mainEffect: '＜Reboot＞',
  });

  it('combine the main effect with the inherited effects of the sources', () => {
    expect(detectEffectKeywords(top, [src])).toEqual(['Blocker', 'Jamming']);
    expect(detectSecurityAttacks(top, [src])).toBe(2);
    expect(detectEffectKeywords(top)).toEqual(['Blocker']);
  });

  it('nothing for non-Digimon top cards', () => {
    const tamer = card({ cardType: 'Tamer', mainEffect: '＜Blocker＞' });
    expect(detectEffectKeywords(tamer, [src])).toEqual([]);
    expect(detectSecurityAttacks(tamer, [src])).toBe(0);
  });
});

describe('modifier lists (legacy functions.ts)', () => {
  it('tamers with DP and the modifier menu types', () => {
    expect(isTamerWithDp({ cardNumber: 'BT12-092' })).toBe(true);
    expect(isTamerWithDp({ cardNumber: 'BT12-093' })).toBe(false);
    expect(hasModifierMenu({ cardType: 'Digimon', cardNumber: 'X' })).toBe(true);
    expect(hasModifierMenu({ cardType: 'Digimon/Option', cardNumber: 'X' })).toBe(true);
    expect(hasModifierMenu({ cardType: 'Option/Digimon', cardNumber: 'X' })).toBe(false);
    expect(hasModifierMenu({ cardType: 'Tamer', cardNumber: 'BT21-086' })).toBe(true);
    expect(hasModifierMenu({ cardType: 'Tamer', cardNumber: 'BT1-085' })).toBe(false);
  });
});
