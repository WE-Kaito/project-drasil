import { FALLBACK_CARD, type CustomCardDto } from '@drasil/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_ART,
  savedArt,
  useCustomCardStore,
} from '../../src/components/features/customCard/customCardStore';

const store = () => useCustomCardStore.getState();
const initial = store();

const saved = (number: string, color = ['Red']): CustomCardDto => ({
  number,
  card: {
    ...FALLBACK_CARD,
    uniqueCardNumber: number,
    cardNumber: number,
    name: 'Saved',
    cardType: 'Tamer',
    color,
    imgUrl: `/api/custom-cards/image/${number}?v=1`,
  },
  art: { x: 5, y: -5, scale: 120 },
  artUrl: 'https://images.example.com/art.png',
  approved: true,
  createdAt: '2026-12-31T10:00:00.000Z',
  updatedAt: '2026-12-31T10:00:00.000Z',
});

beforeEach(() => useCustomCardStore.setState(initial, true));

describe('custom card drafts (human 2026-12-31)', () => {
  it('a type change starts over with the sample of the type', () => {
    store().update({ name: 'Mine', color: ['Blue'] });
    store().setArt({ x: 10 });
    store().reset('Tamer');
    expect(store().card).toMatchObject({ cardType: 'Tamer', name: 'Tai Kamiya', color: ['Red'] });
    expect(store().art).toEqual(DEFAULT_ART);
    expect(store().edits).toBe(0);
  });

  it('Undo brings an edited draft back, also over further untouched resets', () => {
    store().update({ name: 'Mine' });
    store().reset('Tamer');
    store().reset('Option');
    store().undoDiscard();
    expect(store().card).toMatchObject({ cardType: 'Digimon', name: 'Mine' });
    expect(store().edits).toBe(1);
    expect(store().discarded).toBeNull();
  });

  it('replacing an untouched draft offers no Undo', () => {
    store().reset('Tamer');
    store().startNew();
    expect(store().discarded).toBeNull();
  });

  it('Reset keeps editing the opened card; New does not', () => {
    store().load(saved('CUSTOM-007'));
    store().reset('Option');
    expect(store().number).toBe('CUSTOM-007');
    expect(store().card).toMatchObject({ cardType: 'Option', cardNumber: 'CUSTOM-007' });
    store().startNew();
    expect(store().number).toBeNull();
    expect(store().card.cardNumber).toBe('CUSTOM-XXX');
  });

  it('a card saved with four colours loads as it is; a save keeps three', () => {
    store().load(saved('CUSTOM-007', ['Red', 'Blue', 'Green', 'Black']));
    expect(store().card.color).toHaveLength(4);
    store().tidy();
    expect(store().card.color).toEqual(['Red', 'Blue', 'Green']);
  });

  it('the rotation goes out with a save and comes back on Edit; missing = 0', () => {
    expect(savedArt(DEFAULT_ART)).toStrictEqual({ x: 0, y: 0, scale: 100 });
    store().setArt({ rotation: -35 });
    const art = savedArt(store().art);
    expect(art).toEqual({ x: 0, y: 0, scale: 100, rotation: -35 });
    store().load({ ...saved('CUSTOM-007'), art });
    expect(store().art.rotation).toBe(-35);
    store().load(saved('CUSTOM-008'));
    expect(store().art).toEqual({ x: 5, y: -5, scale: 120, rotation: 0, cropX: 0, cropY: 0 });
  });

  it('the crop offsets go out with a save when moved and come back on Edit; missing = 0', () => {
    store().setArt({ cropX: 12.5, cropY: -40 });
    const art = savedArt(store().art);
    expect(art).toStrictEqual({ x: 0, y: 0, scale: 100, cropX: 12.5, cropY: -40 });
    store().setArt({ cropY: 0 });
    expect(savedArt(store().art)).toStrictEqual({ x: 0, y: 0, scale: 100, cropX: 12.5 });
    store().load({ ...saved('CUSTOM-007'), art });
    expect(store().art).toMatchObject({ cropX: 12.5, cropY: -40 });
    store().load(saved('CUSTOM-008'));
    expect(store().art).toMatchObject({ cropX: 0, cropY: 0 });
  });

  it('a card stored with the old left quarter turn 270 opens at -90', () => {
    store().load({ ...saved('CUSTOM-007'), art: { x: 0, y: 0, scale: 100, rotation: 270 } });
    expect(store().art.rotation).toBe(-90);
    expect(savedArt(store().art)).toEqual({ x: 0, y: 0, scale: 100, rotation: -90 });
  });

  it('a save that ends late never touches the draft opened meanwhile', () => {
    store().update({ name: 'First' });
    const { id, edits } = store();
    store().load(saved('CUSTOM-007'));
    store().setNumber(id, 'CUSTOM-008');
    store().markSaved(id, edits);
    expect(store().number).toBe('CUSTOM-007');
    // the draft put aside is that saved card now
    store().undoDiscard();
    expect(store()).toMatchObject({ number: 'CUSTOM-008' });
  });

  it('edits made while a save runs stay unsaved', () => {
    store().update({ name: 'First' });
    const { id, edits } = store();
    store().update({ name: 'Second' });
    store().markSaved(id, edits);
    expect(store().edits).toBe(1);
  });

  it('a deleted card is not edited any more', () => {
    store().load(saved('CUSTOM-007'));
    store().update({ name: 'x' });
    store().forget('CUSTOM-007');
    expect(store()).toMatchObject({ number: null, edits: 0, discarded: null });
  });
});
