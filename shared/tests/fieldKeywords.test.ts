import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  detectEffectKeywords,
  detectSecurityAttacks,
  detectStackKeywords,
  faceUpSourceCards,
  extractStandaloneEffectKeywords,
  extractStandaloneSecurityAttackModifier,
  hasModifierMenu,
  isTamerWithDp,
  supportsAutoDetectedEffectKeywords,
  type Card,
  type CardInstance,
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

describe('detectStackKeywords / faceUpSourceCards (board badges + modifier dialog filter)', () => {
  const CAT: Record<string, Card> = {
    TOP: card({ mainEffect: '＜Blocker＞' }),
    SRC: card({ inheritedEffect: '＜Jamming＞' }),
    SRC2: card({ inheritedEffect: '＜Reboot＞' }),
    TAMER: card({ cardType: 'Tamer', mainEffect: '＜Blocker＞' }),
  };
  const lookup = (id: string) => CAT[id];
  const inst = (uid: string, cardId: string, faceUp = true): CardInstance => ({
    uid,
    cardId,
    faceUp,
    owner: 0,
    modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: [] },
  });

  it("the face-up top's keywords plus the face-up sources' inherited ones", () => {
    const cards = [inst('a', 'SRC'), inst('b', 'SRC2', false), inst('c', 'TOP')];
    expect(faceUpSourceCards(cards, lookup)).toEqual([CAT.SRC]);
    expect(detectStackKeywords(cards, lookup)).toEqual(['Blocker', 'Jamming']);
  });

  it('nothing for a face-down, unknown or non-Digimon top, or no cards', () => {
    expect(detectStackKeywords([inst('a', 'SRC'), inst('c', 'TOP', false)], lookup)).toEqual([]);
    expect(detectStackKeywords([inst('c', 'NOPE')], lookup)).toEqual([]);
    expect(detectStackKeywords([inst('a', 'SRC'), inst('c', 'TAMER')], lookup)).toEqual([]);
    expect(detectStackKeywords([], lookup)).toEqual([]);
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
