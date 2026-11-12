/**
 * PASS TURN (human 2026-11-12, divergence #126): from DRAW / BREEDING / MAIN straight to the other
 * seat's UNSUSPEND (the MAIN handover, SICK cleared); memory not yet on the opponent's side → the
 * opponent gets 3. `nextPhase` keeps its MAIN gate.
 */
import { describe, expect, it } from 'vitest';
import {
  PASS_TURN_MEMORY,
  memoryOf,
  suggestedAutomation,
  type CardInstance,
  type GameState,
  type Phase,
  type Seat,
} from '../../src';
import { board, ok, rejects, run, stack, up, withSeat } from './helpers';

const sick = (uid: string): CardInstance => {
  const c = up(uid);
  return { ...c, modifiers: { ...c.modifiers, keywords: ['SICK', 'Blocker'] } };
};

/** A running game (bootStage 3), `turn` holds the turn in `phase`, memory from seat 0's view. */
const running = (phase: Phase, turn: Seat = 0, memory = 0): GameState =>
  board(
    {},
    { bootStage: 3, phase, turn, memory, attackPhase: { seat: turn, step: 'WHEN_ATTACKING' } },
  );

const pass = (s: GameState, seat: Seat) => ok(s, { type: 'passTurn', seat });

describe('passTurn rejects', () => {
  it('another seat’s turn', () => {
    rejects(running('MAIN', 1), { type: 'passTurn', seat: 0 }, 'not-your-turn');
    rejects(running('DRAW', 0), { type: 'passTurn', seat: 1 }, 'not-your-turn');
  });
  it('in UNSUSPEND', () => {
    rejects(running('UNSUSPEND', 0), { type: 'passTurn', seat: 0 }, 'unsuspend-phase');
  });
  it('before the game runs (bootStage < 3)', () => {
    for (const bootStage of [0, 1, 2] as const)
      rejects({ ...running('MAIN'), bootStage }, { type: 'passTurn', seat: 0 }, 'not-started');
  });
});

describe('passTurn hands the turn over', () => {
  for (const phase of ['DRAW', 'BREEDING', 'MAIN'] as const)
    it(`from ${phase}: the other seat's UNSUSPEND, attack phase ended`, () => {
      const n = pass(running(phase, 0, -2), 0);
      expect(n.turn).toBe(1);
      expect(n.phase).toBe('UNSUSPEND');
      expect(n.attackPhase).toBeNull();
      expect(n.memory).toBe(-2);
    });

  it('memory 0, seat 0 → the opponent has 3 (gauge −3)', () => {
    const n = pass(running('BREEDING', 0, 0), 0);
    expect(memoryOf(n, 0)).toBe(-PASS_TURN_MEMORY);
    expect(memoryOf(n, 1)).toBe(3);
    expect(n.memory).toBe(-3);
  });
  it('memory positive for seat 0 → the opponent has 3', () => {
    expect(pass(running('MAIN', 0, 5), 0).memory).toBe(-3);
  });
  it('memory 0, seat 1 → seat 0 has 3 (gauge +3)', () => {
    const n = pass(running('DRAW', 1, 0), 1);
    expect(memoryOf(n, 0)).toBe(3);
    expect(n.memory).toBe(3);
    expect(n.turn).toBe(0);
  });
  it('memory positive for seat 1 (gauge −4) → seat 0 has 3', () => {
    expect(pass(running('MAIN', 1, -4), 1).memory).toBe(3);
  });
  it('memory already on the opponent’s side is kept (both seats)', () => {
    expect(pass(running('MAIN', 0, -7), 0).memory).toBe(-7);
    expect(pass(running('BREEDING', 1, 1), 1).memory).toBe(1);
  });
  it('clears the ending seat’s SICK markers, the other seat’s stay', () => {
    const s = withSeat(
      1,
      { battleArea: [stack('b', [sick('o')])] },
      withSeat(0, { battleArea: [stack('a', [sick('x')])] }, running('DRAW')),
    );
    const n = pass(s, 0);
    expect(n.players[0].battleArea[0]!.cards.at(-1)!.modifiers.keywords).toEqual(['Blocker']);
    expect(n.players[1]).toBe(s.players[1]);
  });
  it('nextPhase in MAIN still needs memory below 0', () => {
    rejects(running('MAIN', 0, 0), { type: 'nextPhase', seat: 0 }, 'memory-not-negative');
  });
});

describe('suggestedAutomation after passTurn', () => {
  const after = (prev: GameState, seat: Seat) =>
    suggestedAutomation(
      run(prev, { type: 'passTurn', seat }).state,
      { type: 'passTurn', seat },
      prev,
    );

  it('the next seat has nothing suspended → nextPhase for that seat', () => {
    expect(after(running('BREEDING', 0), 0)).toEqual({ type: 'nextPhase', seat: 1 });
    expect(after(running('MAIN', 1), 1)).toEqual({ type: 'nextPhase', seat: 0 });
  });
  it('the next seat has a suspended stack → nothing', () => {
    const s = withSeat(
      1,
      { battleArea: [stack('s', [up('1')], { suspended: true })] },
      running('DRAW'),
    );
    expect(after(s, 0)).toBeNull();
  });
  it('a rejected passTurn → nothing', () => {
    const s = running('UNSUSPEND');
    expect(after(s, 0)).toBeNull();
  });
});
