import { describe, expect, it } from 'vitest';
import {
  attackTargets,
  effectTargets,
  indicatorTargets,
  isBattleTopCard,
  isZoneMarker,
  parseZoneMarker,
  timedClearApplies,
  timedClearFor,
  zoneMarkerId,
  INDICATOR_CLEAR_MS,
  type GameState,
} from '../../src';
import { board, card, ok, stack, withSeat } from './helpers';

describe('zone markers', () => {
  it('are stable per seat + zone and parse back', () => {
    expect(zoneMarkerId(0, 'security')).toBe('zone:0:security');
    expect(zoneMarkerId(1, 'trash')).toBe('zone:1:trash');
    expect(zoneMarkerId(1, 'battleArea')).toBe('zone:1:battleArea');
    for (const seat of [0, 1] as const)
      for (const zone of ['security', 'trash', 'battleArea'] as const)
        expect(parseZoneMarker(zoneMarkerId(seat, zone))).toEqual({ seat, zone });
  });
  it('reject card uids and malformed ids', () => {
    for (const id of [
      'b2a1c3d4-0000-4000-8000-000000000000',
      'zone:2:trash',
      'zone:0:deck',
      'zone:0:trash:x',
      'zone:0',
      '',
    ]) {
      expect(parseZoneMarker(id)).toBeNull();
      expect(isZoneMarker(id)).toBe(false);
    }
    expect(isZoneMarker('zone:0:trash')).toBe(true);
  });
});

/** Seat 0: battle stacks a (a1 under a2) and b (b1, linked bl), breeding e, hand h, security s, trash t, reveal r. Seat 1 likewise with o-prefix. */
function game(): GameState {
  const mine = board({
    battleArea: [
      stack('A', [card('a1'), card('a2')]),
      stack('B', [card('b1')], { linked: [card('bl')] }),
    ],
    breedingArea: stack('E', [card('e1')]),
    hand: [card('h1')],
    security: [card('s1'), card('s2')],
    trash: [card('t1')],
    reveal: [card('r1')],
    deck: [card('d1')],
    eggDeck: [card('g1')],
  });
  return withSeat(
    1,
    {
      battleArea: [stack('OA', [card('oa1', 'D1', { owner: 1 }), card('oa2', 'D1', { owner: 1 })])],
      breedingArea: null,
      hand: [card('oh1', 'D1', { owner: 1 })],
      security: [card('os1', 'D1', { owner: 1 })],
      trash: [card('ot1', 'D1', { owner: 1 })],
      deck: [card('od1', 'D1', { owner: 1 })],
    },
    mine,
  );
}

describe('isBattleTopCard', () => {
  it('only the top card of an own battle-area stack', () => {
    const s = game();
    expect(isBattleTopCard(s, 0, 'a2')).toBe(true);
    expect(isBattleTopCard(s, 0, 'b1')).toBe(true);
    expect(isBattleTopCard(s, 0, 'a1')).toBe(false);
    expect(isBattleTopCard(s, 0, 'bl')).toBe(false);
    expect(isBattleTopCard(s, 0, 'e1')).toBe(false);
    expect(isBattleTopCard(s, 0, 'oa2')).toBe(false);
    expect(isBattleTopCard(s, 1, 'oa2')).toBe(true);
  });
});

describe('attackTargets', () => {
  it('opponent battle-area top cards and the opponent security marker', () => {
    expect(attackTargets(game(), 0)).toEqual(['oa2', 'zone:1:security']);
  });
  it('the security marker also when the opponent has no Digimon or security cards', () => {
    expect(attackTargets(board({}), 0)).toEqual(['zone:1:security']);
  });
  it('from seat 1 aims at seat 0', () => {
    expect(attackTargets(game(), 1)).toEqual(['a2', 'b1', 'zone:0:security']);
  });
});

describe('effectTargets', () => {
  it('every board card of both seats, both trashes and battle areas, not the source', () => {
    const t = effectTargets(game(), 'a2');
    expect(t).toEqual([
      'a1',
      'b1',
      'bl',
      'e1',
      's1',
      's2',
      'h1',
      'r1',
      'zone:0:trash',
      'zone:0:battleArea',
      'oa1',
      'oa2',
      'os1',
      'oh1',
      'zone:1:trash',
      'zone:1:battleArea',
    ]);
    // Never the deck, egg deck or single trash cards.
    for (const id of ['a2', 'd1', 'g1', 't1', 'od1', 'ot1']) expect(t).not.toContain(id);
  });
  it('indicatorTargets picks by kind', () => {
    const s = game();
    expect(indicatorTargets(s, 0, 'attack', 'a2')).toEqual(attackTargets(s, 0));
    expect(indicatorTargets(s, 0, 'effect', 'a2')).toEqual(effectTargets(s, 'a2'));
  });
});

describe('indicators to zone markers', () => {
  it('add, clear on their timer, and the clear applies only while present', () => {
    const add = {
      type: 'addIndicator' as const,
      seat: 0 as const,
      id: 'i9',
      fromCardId: 'a2',
      toCardId: zoneMarkerId(1, 'security'),
      kind: 'attack' as const,
    };
    const s1 = ok(game(), add);
    expect(s1.indicators).toEqual([
      { id: 'i9', fromCardId: 'a2', toCardId: 'zone:1:security', kind: 'attack' },
    ]);
    const clear = timedClearFor(add)!;
    expect(clear.delayMs).toBe(INDICATOR_CLEAR_MS);
    expect(INDICATOR_CLEAR_MS).toBe(3500);
    expect(timedClearApplies(s1, clear.action)).toBe(true);
    const s2 = ok(s1, clear.action);
    expect(s2.indicators).toEqual([]);
    expect(timedClearApplies(s2, clear.action)).toBe(false);
  });
  it('two indicators from one source keep their own timers (re-trigger)', () => {
    const base = {
      type: 'addIndicator' as const,
      seat: 0 as const,
      fromCardId: 'a2',
      kind: 'effect' as const,
    };
    let s = ok(game(), { ...base, id: 'x', toCardId: 'zone:0:trash' });
    s = ok(s, { ...base, id: 'y', toCardId: 'zone:0:trash' });
    expect(timedClearFor({ ...base, id: 'x', toCardId: 'zone:0:trash' })!.key).toBe('indicator:x');
    s = ok(s, { type: 'clearIndicator', seat: 0, id: 'x' });
    expect(s.indicators.map((i) => i.id)).toEqual(['y']);
  });
});
