import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  NO_INHERITED_SOURCES,
  inheritedSources,
  linkedCardsInfo,
  type Card,
  type CardInstance,
} from '../src/index';

const card = (id: string, over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: `Name ${id}`,
  cardType: 'Digimon',
  ...over,
});

const CATALOG = new Map<string, Card>([
  ['egg', card('egg', { cardType: 'Digi-Egg', level: 2, inheritedEffect: '[Your Turn] egg' })],
  ['rook', card('rook', { level: 3, inheritedEffect: '＜Blocker＞' })],
  ['champ', card('champ', { level: 4, inheritedEffect: '[When Attacking] champ' })],
  ['plain', card('plain', { level: 4, inheritedEffect: null })],
  ['empty', card('empty', { level: 4, inheritedEffect: '' })],
  ['tamer', card('tamer', { cardType: 'Tamer', level: null, inheritedEffect: 'tamer sec' })],
  ['top', card('top', { level: 5, inheritedEffect: 'top own inherited' })],
]);
const catalog = (id: string) => CATALOG.get(id);

let n = 0;
const inst = (cardId: string, faceUp = true): CardInstance => ({
  uid: `u${++n}-${cardId}`,
  cardId,
  faceUp,
  modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: [] },
  owner: 0,
});

const ids = (cards: readonly CardInstance[]) =>
  inheritedSources(cards, catalog).map((s) => s.card.uniqueCardNumber);

describe('inheritedSources (legacy Card.tsx topCardInfo)', () => {
  it('no cards or a single card: nothing inherited (its own inherited effect is not listed)', () => {
    expect(inheritedSources([], catalog)).toBe(NO_INHERITED_SOURCES);
    expect(inheritedSources([inst('top')], catalog)).toBe(NO_INHERITED_SOURCES);
  });

  it('lists every card under the top, nearest the top first, never the top itself', () => {
    const stack = [inst('egg'), inst('rook'), inst('champ'), inst('top')];
    const out = inheritedSources(stack, catalog);
    expect(out.map((s) => s.card.uniqueCardNumber)).toEqual(['champ', 'rook', 'egg']);
    expect(out.map((s) => s.uid)).toEqual([stack[2]!.uid, stack[1]!.uid, stack[0]!.uid]);
    expect(out[0]!.card).toBe(CATALOG.get('champ'));
  });

  it('skips sources without an inherited effect (null or empty)', () => {
    expect(ids([inst('egg'), inst('plain'), inst('empty'), inst('top')])).toEqual(['egg']);
    expect(inheritedSources([inst('plain'), inst('top')], catalog)).toBe(NO_INHERITED_SOURCES);
  });

  it('skips face-down sources; the face of the top card does not matter', () => {
    expect(ids([inst('egg', false), inst('rook'), inst('top')])).toEqual(['rook']);
    expect(ids([inst('egg'), inst('top', false)])).toEqual(['egg']);
  });

  it('skips cards unknown to the catalog', () => {
    expect(ids([inst('egg'), inst('missing'), inst('top')])).toEqual(['egg']);
  });

  it('keeps duplicates (two copies list twice) and any card type with an inherited text', () => {
    expect(ids([inst('rook'), inst('rook'), inst('tamer'), inst('top')])).toEqual([
      'tamer',
      'rook',
      'rook',
    ]);
  });

  it('a token on top (catalog card without inherited effect) still lists the sources', () => {
    const tokens = new Map(CATALOG);
    tokens.set('TOKEN', card('TOKEN', { inheritedEffect: null }));
    const out = inheritedSources([inst('rook'), inst('TOKEN')], (id) => tokens.get(id));
    expect(out.map((s) => s.card.uniqueCardNumber)).toEqual(['rook']);
  });
});

describe('linkedCardsInfo (legacy Card.tsx topCardInfoLink / LinkEffectCard)', () => {
  const links = new Map<string, Card>([
    ['l1', card('l1', { linkDP: 1000, linkEffect: '[Your Turn] link one' })],
    ['l2', card('l2', { linkDP: 2000, linkEffect: '＜Blocker＞' })],
    ['l3', card('l3', { linkDP: null, linkEffect: null })],
  ]);
  const look = (id: string) => links.get(id);

  it('no linked cards: no box', () => {
    expect(linkedCardsInfo([], look)).toBeNull();
  });

  it('sums linkDP and joins the link effects, last attached first', () => {
    expect(linkedCardsInfo([inst('l1'), inst('l2')], look)).toEqual({
      dp: 3000,
      effect: '＜Blocker＞\n[Your Turn] link one',
    });
  });

  it('missing DP / effect / catalog entry: 0 and an empty line', () => {
    expect(linkedCardsInfo([inst('l1'), inst('l3'), inst('gone')], look)).toEqual({
      dp: 1000,
      effect: '\n\n[Your Turn] link one',
    });
  });

  it('face-down linked cards are skipped (no leak); only face-down → no box', () => {
    expect(linkedCardsInfo([inst('l1', false), inst('l2')], look)).toEqual({
      dp: 2000,
      effect: '＜Blocker＞',
    });
    expect(linkedCardsInfo([inst('l1', false)], look)).toBeNull();
  });
});
