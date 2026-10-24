import { describe, expect, it } from 'vitest';
import { createInitialState, suggestedAutomation, type Action, type GameState } from '../../src';
import { ctx, ok, p0 } from './helpers';
import { applyAction } from '../../src';

/** Applies an action and, like the adapter, any suggested automation for the same seat. */
function play(state: GameState, action: Action): GameState {
  const next = ok(state, action);
  const auto = suggestedAutomation(next, action, state);
  return auto ? play(next, auto) : next;
}

describe('scripted turn (test mode)', () => {
  it('setup → deal → hatch → draw → play → attach appmon → suspend → unsuspendAll → pass turn', () => {
    const deck = ['D1', 'D2', 'APP', 'D3', 'D1', 'D2', 'D1', 'D2', 'D3', 'D1', 'D2', 'D3'];
    const uids = [...deck.map((_, i) => `m${i}`), 'g0', 'g1'];
    let s = createInitialState();
    s = play(s, {
      type: 'setup',
      seat: 0,
      deck,
      egg: ['EGG', 'EGG'],
      uids,
      deckOrder: deck.map((_, i) => i),
      eggOrder: [0, 1],
    });
    s = play(s, { type: 'setStartingPlayer', seat: 0, startingPlayer: 0 });
    s = play(s, { type: 'dealStartingHand', seat: 0 });
    s = play(s, { type: 'setBootStage', seat: 0, stage: 2 });
    s = play(s, { type: 'mulligan', seat: 0, order: deck.map((_, i) => i) });
    s = play(s, { type: 'dealSecurity', seat: 0 });
    s = play(s, { type: 'setBootStage', seat: 0, stage: 3 });
    expect(p0(s).hand.map((c) => c.uid)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    expect(p0(s).security).toHaveLength(5);
    expect(p0(s).deck.map((c) => c.uid)).toEqual(['m10', 'm11']);
    expect(s.phase).toBe('BREEDING');

    // Hatch in BREEDING → automation moves on to MAIN.
    s = play(s, { type: 'hatch', seat: 0 });
    expect(p0(s).breedingArea!.cards[0]!.uid).toBe('g0');
    expect(s.phase).toBe('MAIN');

    // Play a Digimon, digivolve on it, attach the appmon, attack (suspend).
    s = play(s, { type: 'moveCard', seat: 0, uid: 'm0', to: { kind: 'newStack' } });
    const stackId = p0(s).battleArea[0]!.id;
    s = play(s, {
      type: 'setModifiers',
      seat: 0,
      uid: 'm0',
      modifiers: { plusDp: 2000, plusSecurityAttacks: 0, keywords: [], colors: ['Red'] },
    });
    s = play(s, {
      type: 'moveCard',
      seat: 0,
      uid: 'm1',
      to: { kind: 'stack', stackId, position: 'top' },
    });
    expect(p0(s).battleArea[0]!.cards.map((c) => c.modifiers.plusDp)).toEqual([0, 2000]);
    s = play(s, { type: 'attachLinked', seat: 0, uid: 'm2', stackId });
    s = play(s, { type: 'toggleSuspend', seat: 0, stackId });
    s = play(s, {
      type: 'addIndicator',
      seat: 0,
      id: 'atk',
      fromCardId: 'm1',
      toCardId: 'security-1',
      kind: 'attack',
    });
    expect(p0(s).battleArea[0]).toMatchObject({
      suspended: true,
      linked: [{ uid: 'm2', faceUp: true }],
    });

    // Pass needs memory below 0; seat 1 has nothing suspended → its UNSUSPEND is skipped to DRAW.
    expect(applyAction(s, { type: 'nextPhase', seat: 0 }, ctx).rejected).toBe(
      'memory-not-negative',
    );
    s = play(s, { type: 'setMemory', seat: 0, value: -3 });
    s = play(s, { type: 'nextPhase', seat: 0 });
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('DRAW');
    expect(s.attackPhase).toBeNull();

    // Seat 1 passes back (its memory is +3); seat 0 has a suspended stack, so UNSUSPEND waits.
    s = play(s, { type: 'nextPhase', seat: 1 });
    s = play(s, { type: 'nextPhase', seat: 1 });
    s = play(s, { type: 'setMemory', seat: 1, value: -1 });
    s = play(s, { type: 'nextPhase', seat: 1 });
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('UNSUSPEND');

    // Unsuspend all → DRAW; draw → BREEDING; nothing to do in breeding → MAIN by hand.
    s = play(s, { type: 'unsuspendAll', seat: 0 });
    expect(p0(s).battleArea[0]!.suspended).toBe(false);
    expect(s.phase).toBe('DRAW');
    s = play(s, { type: 'draw', seat: 0 });
    expect(s.phase).toBe('BREEDING');
    expect(p0(s).hand.map((c) => c.uid)).toContain('m10');
    s = play(s, { type: 'nextPhase', seat: 0 });
    expect(s.phase).toBe('MAIN');
    expect(s.indicators).toHaveLength(1);
  });
});
