import { describe, expect, it } from 'vitest';
import { createInitialState, memoryOf, type GameState } from '../../src';
import { board, card, ok, rejects } from './helpers';

const at = (patch: Partial<GameState>): GameState => ({ ...createInitialState(), ...patch });

describe('setMemory', () => {
  it('seat 0 stores its value as is', () => {
    expect(ok(at({}), { type: 'setMemory', seat: 0, value: 3 }).memory).toBe(3);
  });
  it('seat 1 sets from its own perspective (stored negated)', () => {
    const s = ok(at({}), { type: 'setMemory', seat: 1, value: 4 });
    expect(s.memory).toBe(-4);
    expect(memoryOf(s, 1)).toBe(4);
    expect(memoryOf(s, 0)).toBe(-4);
  });
  it('seat 1 setting 0 stores 0, not -0', () => {
    expect(
      Object.is(ok(at({ memory: 5 }), { type: 'setMemory', seat: 1, value: 0 }).memory, 0),
    ).toBe(true);
  });
  it.each([-10, 10])('accepts the bound %i', (value) => {
    expect(ok(at({}), { type: 'setMemory', seat: 0, value }).memory).toBe(value);
  });
  it.each([-11, 11, 1.5, Number.NaN])('rejects %s', (value) => {
    rejects(at({}), { type: 'setMemory', seat: 0, value }, 'bad-memory');
  });
  it('returns the same state when the value does not change', () => {
    const s = at({ memory: 2 });
    expect(ok(s, { type: 'setMemory', seat: 0, value: 2 })).toBe(s);
  });
});

describe('nextPhase', () => {
  it.each([
    ['UNSUSPEND', 'DRAW'],
    ['DRAW', 'BREEDING'],
    ['BREEDING', 'MAIN'],
  ] as const)('%s → %s', (from, to) => {
    const s = ok(at({ phase: from }), { type: 'nextPhase', seat: 0 });
    expect(s.phase).toBe(to);
    expect(s.turn).toBe(0);
  });
  it('MAIN passes the turn when the acting seat has memory < 0', () => {
    const s = ok(at({ phase: 'MAIN', memory: -2 }), { type: 'nextPhase', seat: 0 });
    expect(s.phase).toBe('UNSUSPEND');
    expect(s.turn).toBe(1);
  });
  it('MAIN: seat 1 needs its own memory below 0 (stored positive)', () => {
    const s = ok(at({ phase: 'MAIN', turn: 1, memory: 3 }), { type: 'nextPhase', seat: 1 });
    expect(s.turn).toBe(0);
  });
  it.each([0, 3])('MAIN rejects passing with memory %i', (memory) => {
    rejects(at({ phase: 'MAIN', memory }), { type: 'nextPhase', seat: 0 }, 'memory-not-negative');
  });
  it('rejects a seat that does not have the turn', () => {
    rejects(at({ phase: 'DRAW', turn: 0 }), { type: 'nextPhase', seat: 1 }, 'not-your-turn');
  });
  it('clears the attack phase (legacy progressToNextPhase)', () => {
    const s = ok(
      at({ phase: 'MAIN', memory: -1, attackPhase: { seat: 0, step: 'COUNTER_BLOCK' } }),
      { type: 'nextPhase', seat: 0 },
    );
    expect(s.attackPhase).toBeNull();
  });
  it('does not touch the boards', () => {
    const base = board({ hand: [card('h')] }, { phase: 'DRAW' });
    expect(ok(base, { type: 'nextPhase', seat: 0 }).players).toBe(base.players);
  });
});

describe('setAttackPhase', () => {
  it('sets the step for the acting seat', () => {
    expect(
      ok(at({}), { type: 'setAttackPhase', seat: 1, step: 'WHEN_ATTACKING' }).attackPhase,
    ).toEqual({ seat: 1, step: 'WHEN_ATTACKING' });
  });
  it('null clears it', () => {
    expect(
      ok(at({ attackPhase: { seat: 0, step: 'RESOLVE_ATTACK' } }), {
        type: 'setAttackPhase',
        seat: 0,
        step: null,
      }).attackPhase,
    ).toBeNull();
  });
});

describe('indicators', () => {
  const ind = { id: 'i1', fromCardId: 'a', toCardId: 'b', kind: 'attack' as const };
  it('adds an indicator', () => {
    expect(ok(at({}), { type: 'addIndicator', seat: 0, ...ind }).indicators).toEqual([ind]);
  });
  it('rejects a duplicate id', () => {
    rejects(
      at({ indicators: [ind] }),
      { type: 'addIndicator', seat: 0, ...ind },
      'duplicate-indicator',
    );
  });
  it('may point at opponent cards (both players see them)', () => {
    const s = ok(at({}), { type: 'addIndicator', seat: 1, ...ind, kind: 'effect' });
    expect(s.indicators[0]!.kind).toBe('effect');
  });
  it('clears one indicator', () => {
    const other = { ...ind, id: 'i2' };
    expect(
      ok(at({ indicators: [ind, other] }), { type: 'clearIndicator', seat: 0, id: 'i1' })
        .indicators,
    ).toEqual([other]);
  });
  it('rejects clearing an unknown indicator', () => {
    rejects(at({}), { type: 'clearIndicator', seat: 0, id: 'x' }, 'unknown-indicator');
  });
  it('clears all indicators', () => {
    expect(ok(at({ indicators: [ind] }), { type: 'clearIndicators', seat: 0 }).indicators).toEqual(
      [],
    );
  });
  it('clearIndicators on none returns the same state', () => {
    const s = at({});
    expect(ok(s, { type: 'clearIndicators', seat: 0 })).toBe(s);
  });
  it('indicator changes keep the boards by reference', () => {
    const s = at({});
    expect(ok(s, { type: 'addIndicator', seat: 0, ...ind }).players).toBe(s.players);
  });
});

describe('highlights', () => {
  it('adds a highlight', () => {
    expect(
      ok(at({}), { type: 'addHighlight', seat: 0, cardId: 'a', kind: 'effect' }).highlights,
    ).toEqual([{ cardId: 'a', kind: 'effect' }]);
  });
  it('a new highlight replaces the one of the same kind (legacy single slot)', () => {
    const s = ok(
      at({
        highlights: [
          { cardId: 'a', kind: 'effect' },
          { cardId: 't', kind: 'target' },
        ],
      }),
      { type: 'addHighlight', seat: 0, cardId: 'b', kind: 'effect' },
    );
    expect(s.highlights).toEqual([
      { cardId: 't', kind: 'target' },
      { cardId: 'b', kind: 'effect' },
    ]);
  });
  it('a target highlight ("Target Card", dialogs only, #77) replaces only the target slot', () => {
    const s = ok(
      at({
        highlights: [
          { cardId: 'a', kind: 'effect' },
          { cardId: 't', kind: 'target' },
        ],
      }),
      { type: 'addHighlight', seat: 0, cardId: 'u', kind: 'target' },
    );
    expect(s.highlights).toEqual([
      { cardId: 'a', kind: 'effect' },
      { cardId: 'u', kind: 'target' },
    ]);
  });
  it('clearHighlight removes the card highlights', () => {
    const s = ok(
      at({
        highlights: [
          { cardId: 'a', kind: 'effect' },
          { cardId: 'a', kind: 'target' },
        ],
      }),
      { type: 'clearHighlight', seat: 0, cardId: 'a' },
    );
    expect(s.highlights).toEqual([]);
  });
  it('clearHighlight with a kind removes only that highlight of the card', () => {
    const s = ok(
      at({
        highlights: [
          { cardId: 'a', kind: 'effect' },
          { cardId: 'a', kind: 'target' },
        ],
      }),
      { type: 'clearHighlight', seat: 0, cardId: 'a', kind: 'effect' },
    );
    expect(s.highlights).toEqual([{ cardId: 'a', kind: 'target' }]);
  });
  it('a stale clear (card + kind no longer highlighted) keeps the later highlight', () => {
    // effect on a, then effect on b replaces it: the clear scheduled for a must not touch b
    const s = at({
      highlights: [
        { cardId: 'a', kind: 'target' },
        { cardId: 'b', kind: 'effect' },
      ],
    });
    expect(ok(s, { type: 'clearHighlight', seat: 0, cardId: 'a', kind: 'effect' })).toBe(s);
  });
  it('re-adding the same highlight puts a fresh entry in (restart marker for the views)', () => {
    const s = at({ highlights: [{ cardId: 'a', kind: 'effect' }] });
    const next = ok(s, { type: 'addHighlight', seat: 0, cardId: 'a', kind: 'effect' });
    expect(next.highlights).toEqual([{ cardId: 'a', kind: 'effect' }]);
    expect(next.highlights[0]).not.toBe(s.highlights[0]);
  });
  it('clearHighlight for an unhighlighted card returns the same state', () => {
    const s = at({ highlights: [{ cardId: 'a', kind: 'effect' }] });
    expect(ok(s, { type: 'clearHighlight', seat: 0, cardId: 'b' })).toBe(s);
  });
});
