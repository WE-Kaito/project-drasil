/**
 * Claimed turn (human 2026-12-31, ADR-067 revision): relay-only; the inactive turn seat's
 * opponent takes over the turn. PASS TURN's handover and memory rule, from every phase.
 */
import { describe, expect, it } from 'vitest';
import {
  PASS_TURN_MEMORY,
  isClientAction,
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

const claim = (s: GameState, seat: Seat) => ok(s, { type: 'claimTurn', seat });

describe('claimTurn', () => {
  it('a client cannot send it', () => {
    expect(isClientAction({ type: 'claimTurn', seat: 0 })).toBe(false);
  });

  it('rejects: not the turn seat, before the game runs, after a result', () => {
    rejects(running('MAIN', 1), { type: 'claimTurn', seat: 0 }, 'not-your-turn');
    for (const bootStage of [0, 1, 2] as const)
      rejects({ ...running('MAIN'), bootStage }, { type: 'claimTurn', seat: 0 }, 'not-started');
    rejects(
      { ...running('MAIN'), result: { winner: 1, reason: 'surrendered' } },
      { type: 'claimTurn', seat: 0 },
      'game-over',
    );
  });

  for (const phase of ['UNSUSPEND', 'DRAW', 'BREEDING', 'MAIN'] as const)
    it(`from ${phase}: the other seat's UNSUSPEND, attack phase ended`, () => {
      const n = claim(running(phase, 0, -2), 0);
      expect(n.turn).toBe(1);
      expect(n.phase).toBe('UNSUSPEND');
      expect(n.attackPhase).toBeNull();
      expect(n.memory).toBe(-2);
    });

  it('memory not yet on the opponent’s side → the opponent gets 3; else it stays', () => {
    expect(memoryOf(claim(running('UNSUSPEND', 0, 0), 0), 1)).toBe(PASS_TURN_MEMORY);
    expect(memoryOf(claim(running('MAIN', 0, 4), 0), 1)).toBe(PASS_TURN_MEMORY);
    expect(memoryOf(claim(running('DRAW', 1, 0), 1), 0)).toBe(PASS_TURN_MEMORY);
    expect(memoryOf(claim(running('MAIN', 1, 5), 1), 0)).toBe(5);
  });

  it('the ending seat’s SICK markers go, like a passed turn', () => {
    const s = withSeat(0, { battleArea: [stack('s', [sick('1')])] }, running('UNSUSPEND'));
    const n = claim(s, 0);
    expect(n.players[0].battleArea[0]!.cards[0]!.modifiers.keywords).toEqual(['Blocker']);
  });

  it('follow-up: the next seat has nothing suspended → nextPhase for it; else nothing', () => {
    const after = (prev: GameState) =>
      suggestedAutomation(
        run(prev, { type: 'claimTurn', seat: 0 }).state,
        { type: 'claimTurn', seat: 0 },
        prev,
      );
    expect(after(running('UNSUSPEND', 0))).toEqual({ type: 'nextPhase', seat: 1 });
    const suspended = withSeat(
      1,
      { battleArea: [stack('s', [up('1')], { suspended: true })] },
      running('MAIN'),
    );
    expect(after(suspended)).toBeNull();
  });
});
