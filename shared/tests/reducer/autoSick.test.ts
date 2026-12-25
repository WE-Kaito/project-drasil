/**
 * Auto-SICK on play (human 2026-11-11, divergence #119): a Digimon played from the hand as a new
 * battle-area stack gets the SICK marker unless its main effect has a standalone ＜Rush＞; tamers
 * with DP too (human 2026-11-15), and every other tamer (human 2026-12-25).
 */
import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  applyAction,
  entersSick,
  type Action,
  type Card,
  type GameState,
  type ReducerContext,
} from '../../src';
import { CARDS, board, card, p0, stack, up } from './helpers';

const def = (id: string, patch: Partial<Card>): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: id,
  color: ['Red'],
  ...patch,
});

const SICK_CARDS: Record<string, Card> = {
  ...CARDS,
  PLAIN: def('PLAIN', { mainEffect: '[On Play] Draw 1.' }),
  RUSH: def('RUSH', { mainEffect: '＜Rush＞\n[On Play] Draw 1.' }),
  RUSH2: def('RUSH2', { mainEffect: '＜Rush＞ ＜Blocker＞' }),
  GAINS: def('GAINS', { mainEffect: '[Your Turn] This Digimon gains ＜Rush＞.' }),
  INH: def('INH', { mainEffect: null, inheritedEffect: '＜Rush＞' }),
  NOEFF: def('NOEFF', { mainEffect: null }),
  OPT: def('OPT', { cardType: 'Option', mainEffect: '[Main] Draw 1.' }),
  DOPT: def('DOPT', { cardType: 'Digimon/Option', mainEffect: null }),
  TRUSH: def('TRUSH', { cardType: 'Tamer', mainEffect: '＜Rush＞' }),
  // tamers with DP (legacy `isTamerWithDP` list)
  'BT12-092': def('BT12-092', { cardType: 'Tamer', mainEffect: '[On Play] Draw 1.' }),
  'BT17-087': def('BT17-087', { cardType: 'Tamer', mainEffect: '＜Rush＞' }),
};
const ctx: ReducerContext = { catalog: (id) => SICK_CARDS[id] };

function ok(state: GameState, action: Action): GameState {
  const r = applyAction(state, action, ctx);
  expect(r.rejected).toBeUndefined();
  return r.state;
}

const toNew = (uid: string, faceUp?: boolean): Action => ({
  type: 'moveCard',
  seat: 0,
  uid,
  to: { kind: 'newStack' },
  ...(faceUp === undefined ? {} : { faceUp }),
});

const topKeywords = (s: GameState, i = -1) =>
  p0(s).battleArea.at(i)!.cards.at(-1)!.modifiers.keywords;

describe('entersSick', () => {
  it('Digimon without ＜Rush＞ in the main effect', () => {
    expect(entersSick(SICK_CARDS.PLAIN)).toBe(true);
    expect(entersSick(SICK_CARDS.NOEFF)).toBe(true);
  });
  it('standalone ＜Rush＞ (alone or with other tags) prevents it', () => {
    expect(entersSick(SICK_CARDS.RUSH)).toBe(false);
    expect(entersSick(SICK_CARDS.RUSH2)).toBe(false);
  });
  it('"gains ＜Rush＞" prose and inherited ＜Rush＞ do not count', () => {
    expect(entersSick(SICK_CARDS.GAINS)).toBe(true);
    expect(entersSick(SICK_CARDS.INH)).toBe(true);
  });
  it('tamers with DP like Digimon (human 2026-11-15)', () => {
    expect(entersSick(SICK_CARDS['BT12-092'])).toBe(true);
    expect(entersSick(SICK_CARDS['BT17-087'])).toBe(false);
  });
  it('every tamer, with the same ＜Rush＞ exception (human 2026-12-25)', () => {
    expect(entersSick(SICK_CARDS.TAMER)).toBe(true);
    expect(entersSick(SICK_CARDS.TRUSH)).toBe(false);
  });
  it('only cardType "Digimon" and "Tamer"; unknown cards never', () => {
    expect(entersSick(SICK_CARDS.OPT)).toBe(false);
    expect(entersSick(SICK_CARDS.EGG)).toBe(false);
    expect(entersSick(SICK_CARDS.DOPT)).toBe(false);
    expect(entersSick(undefined)).toBe(false);
  });
});

describe('moveCard hand → new battle stack', () => {
  it('a Digimon without Rush enters SICK (face up, other modifiers default)', () => {
    const s = ok(board({ hand: [card('h', 'PLAIN')] }), toNew('h'));
    const top = p0(s).battleArea[0]!.cards[0]!;
    expect(top.faceUp).toBe(true);
    expect(top.modifiers).toEqual({
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: ['SICK'],
      colors: ['Red'],
    });
    expect(p0(s).battleArea[0]!.suspended).toBe(false);
  });

  it('at an index too', () => {
    const s = ok(board({ hand: [card('h', 'PLAIN')], battleArea: [stack('a', [up('x')])] }), {
      type: 'moveCard',
      seat: 0,
      uid: 'h',
      to: { kind: 'newStack', index: 0 },
    });
    expect(topKeywords(s, 0)).toEqual(['SICK']);
    expect(topKeywords(s, 1)).toEqual([]);
  });

  it('existing keywords on the hand card stay, SICK is appended once', () => {
    const h = card('h', 'PLAIN', {
      modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: ['Blocker'], colors: ['Red'] },
    });
    expect(topKeywords(ok(board({ hand: [h] }), toNew('h')))).toEqual(['Blocker', 'SICK']);
    const sick = card('h', 'PLAIN', {
      modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: ['SICK'], colors: ['Red'] },
    });
    expect(topKeywords(ok(board({ hand: [sick] }), toNew('h')))).toEqual(['SICK']);
  });

  it('Rush in the main effect: no SICK', () => {
    expect(topKeywords(ok(board({ hand: [card('h', 'RUSH')] }), toNew('h')))).toEqual([]);
  });

  it('"gains ＜Rush＞" / inherited Rush: SICK', () => {
    expect(topKeywords(ok(board({ hand: [card('h', 'GAINS')] }), toNew('h')))).toEqual(['SICK']);
    expect(topKeywords(ok(board({ hand: [card('h', 'INH')] }), toNew('h')))).toEqual(['SICK']);
  });

  it('a tamer with DP enters SICK unless it has Rush', () => {
    expect(topKeywords(ok(board({ hand: [card('h', 'BT12-092')] }), toNew('h')))).toEqual(['SICK']);
    expect(topKeywords(ok(board({ hand: [card('h', 'BT17-087')] }), toNew('h')))).toEqual([]);
  });

  it('a tamer without DP enters SICK too (human 2026-12-25)', () => {
    expect(topKeywords(ok(board({ hand: [card('h', 'TAMER')] }), toNew('h')))).toEqual(['SICK']);
    expect(topKeywords(ok(board({ hand: [card('h', 'TRUSH')] }), toNew('h')))).toEqual([]);
  });

  it('Option / Digimon-Option / Digi-Egg: no SICK', () => {
    for (const id of ['OPT', 'DOPT', 'EGG'])
      expect(topKeywords(ok(board({ hand: [card('h', id)] }), toNew('h')))).toEqual([]);
  });

  it('played face down (explicit faceUp: false): no SICK', () => {
    const s = ok(board({ hand: [card('h', 'PLAIN')] }), toNew('h', false));
    expect(p0(s).battleArea[0]!.cards[0]!.faceUp).toBe(false);
    expect(topKeywords(s)).toEqual([]);
  });
});

describe('no auto-SICK on other paths', () => {
  it('hand onto an existing stack (digivolve): the old top keywords are inherited, no SICK', () => {
    const s = ok(board({ hand: [card('h', 'PLAIN')], battleArea: [stack('a', [up('x', 'D1')])] }), {
      type: 'moveCard',
      seat: 0,
      uid: 'h',
      to: { kind: 'stack', stackId: 'a', position: 'top' },
    });
    expect(topKeywords(s)).toEqual([]);
  });

  it('hand under an existing stack: no SICK', () => {
    const s = ok(board({ hand: [card('h', 'PLAIN')], battleArea: [stack('a', [up('x', 'D1')])] }), {
      type: 'moveCard',
      seat: 0,
      uid: 'h',
      to: { kind: 'stack', stackId: 'a', position: 'bottom' },
    });
    expect(p0(s).battleArea[0]!.cards.every((c) => c.modifiers.keywords.length === 0)).toBe(true);
  });

  it('hand → breeding area: no SICK', () => {
    const s = ok(board({ hand: [card('h', 'PLAIN')] }), {
      type: 'moveCard',
      seat: 0,
      uid: 'h',
      to: { kind: 'breeding' },
    });
    expect(p0(s).breedingArea!.cards[0]!.modifiers.keywords).toEqual([]);
  });

  it('trash / reveal / security / deck → new stack: no SICK', () => {
    for (const zone of ['trash', 'reveal', 'security', 'deck'] as const) {
      const s = ok(board({ [zone]: [up('c', 'PLAIN')] }), toNew('c'));
      expect(topKeywords(s)).toEqual([]);
    }
  });

  it('breeding stack → battle area (moveStack and moveCard): no SICK', () => {
    const breed = () => board({ breedingArea: stack('b', [up('e', 'EGG'), up('r', 'PLAIN')]) });
    const s1 = ok(breed(), {
      type: 'moveStack',
      seat: 0,
      stackId: 'b',
      sliceIndex: 1,
      to: { kind: 'newStack' },
    });
    expect(topKeywords(s1)).toEqual([]);
    const s2 = ok(breed(), toNew('r'));
    expect(topKeywords(s2)).toEqual([]);
  });

  it('a battle-area card to a new stack: no SICK', () => {
    const s = ok(
      board({ battleArea: [stack('a', [up('x', 'D1'), up('y', 'PLAIN')])] }),
      toNew('y'),
    );
    expect(topKeywords(s)).toEqual([]);
  });
});

describe('moveCards (choose mode) hand → new stacks', () => {
  it('each Digimon / tamer without Rush gets SICK, the rest not', () => {
    const s = ok(
      board({
        hand: [
          card('a', 'PLAIN'),
          card('b', 'RUSH'),
          card('c', 'TAMER'),
          card('d', 'D2'),
          card('e', 'OPT'),
        ],
      }),
      { type: 'moveCards', seat: 0, uids: ['a', 'b', 'c', 'd', 'e'], to: { kind: 'newStack' } },
    );
    expect(p0(s).battleArea.map((st) => st.cards[0]!.modifiers.keywords)).toEqual([
      ['SICK'],
      [],
      ['SICK'],
      ['SICK'],
      [],
    ]);
  });
});
