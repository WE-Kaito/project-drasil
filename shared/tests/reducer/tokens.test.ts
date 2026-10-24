import { describe, expect, it } from 'vitest';
import { TOKENS, TOKEN_IMAGE_DIR, findToken, isToken } from '../../src';
import { ctx } from './helpers';

/** Files copied verbatim from legacy `assets/tokens/` to `frontend/public/tokens/`. */
const COPIED = [
  'ARP_Token.webp',
  'Amon.webp',
  'Diaboromon.webp',
  'Familiar_Token.webp',
  'Fox_Token.webp',
  'Fujitsumon.webp',
  'Gyuukimon.webp',
  'Hinukamuy_Token.png',
  'KoHagurumon.webp',
  'Kotenken_Token.jpg',
  'Mitama_Token.webp',
  'Paishu_Token.jpg',
  'Petrification_Token.webp',
  'Rapidmon.png',
  'Taomon.png',
  'Umon.webp',
  'VoleeUndZerdruecken.webp',
  'WarGrowlmon.png',
  'tokenCard.jpg',
];

describe('token catalog', () => {
  it('has the 19 legacy collection tokens in picker order', () => {
    expect(TOKENS).toHaveLength(19);
    expect(TOKENS.map((t) => t.name).slice(0, 3)).toEqual([
      '_BLANK',
      'Amon of Crimson Flame',
      'Atho, Rene & Por',
    ]);
  });
  it('ids are unique (Petrification no longer shares the Atho, Rene & Por id)', () => {
    expect(new Set(TOKENS.map((t) => t.uniqueCardNumber)).size).toBe(TOKENS.length);
    expect(findToken('Petrification-TOKEN')!.name).toBe('Petrification');
    expect(findToken('AthoRenePor-TOKEN')!.name).toBe('Atho, Rene & Por');
  });
  it('every id contains "TOKEN" like the legacy ids', () => {
    expect(TOKENS.every((t) => t.uniqueCardNumber.includes('TOKEN'))).toBe(true);
  });
  it('every token uses one of the copied images, each image exactly once', () => {
    const files = TOKENS.map((t) => t.imgUrl.slice(TOKEN_IMAGE_DIR.length));
    expect(TOKENS.every((t) => t.imgUrl.startsWith(TOKEN_IMAGE_DIR))).toBe(true);
    expect([...files].sort()).toEqual([...COPIED].sort());
  });
  it('transcribes stats as legacy (Gyuukimon)', () => {
    expect(findToken('LM-018-TOKEN')).toMatchObject({
      dp: 6000,
      level: 5,
      playCost: 7,
      attribute: 'Virus',
      stage: 'Ultimate',
      digiType: ['Dark Animal'],
      color: ['Purple'],
    });
  });
  it('the blank token has dp 0 and the general token image', () => {
    expect(findToken('TOKEN')).toMatchObject({
      name: '_BLANK',
      dp: 0,
      imgUrl: '/tokens/tokenCard.jpg',
      color: ['Unknown'],
    });
  });
  it('isToken uses the token catalog, not the card catalog', () => {
    expect(isToken(ctx, 'BT19-091-Taomon-TOKEN')).toBe(true);
    expect(isToken(ctx, 'D1')).toBe(false);
  });
});
