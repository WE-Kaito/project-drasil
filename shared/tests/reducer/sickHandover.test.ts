/**
 * SICK cleared at the turn handover (human 2026-11-11, divergence #119): passing the turn
 * (`nextPhase` from MAIN, the only reducer path that changes `turn` outside game setup) removes
 * the SICK marker from the top card of every battle-area stack of the seat whose turn ends.
 */
import { describe, expect, it } from 'vitest';
import {
  applyAction,
  clearSickStacks,
  createInitialState,
  withoutSickMarker,
  type CardInstance,
  type GameState,
  type Seat,
} from '../../src';
import { card, ctx, ok, stack, up, withSeat } from './helpers';

const kw = (uid: string, keywords: string[], cardId = 'D1'): CardInstance => {
  const c = up(uid, cardId);
  return { ...c, modifiers: { ...c.modifiers, keywords } };
};

/** MAIN phase, `turn` holds the turn with memory below 0 from its own view. */
function atMain(turn: Seat, b0: CardInstance[][], b1: CardInstance[][]): GameState {
  const base: GameState = {
    ...createInitialState(),
    phase: 'MAIN',
    turn,
    memory: turn === 0 ? -1 : 1,
  };
  const s0 = withSeat(
    0,
    { battleArea: b0.map((cards, i) => stack(`a${i}`, cards, { suspended: true })) },
    base,
  );
  return withSeat(1, { battleArea: b1.map((cards, i) => stack(`b${i}`, cards)) }, s0);
}

const pass = (s: GameState, seat: Seat) => ok(s, { type: 'nextPhase', seat });
const topKw = (s: GameState, seat: Seat, i: number) =>
  s.players[seat].battleArea[i]!.cards.at(-1)!.modifiers.keywords;

describe('withoutSickMarker', () => {
  it('removes SICK only, keeps the other keywords, DP and colours', () => {
    const m = {
      plusDp: 1000,
      plusSecurityAttacks: 1,
      keywords: ['Blocker', 'SICK', 'TAUNT'],
      colors: ['Red'],
    };
    expect(withoutSickMarker(m)).toEqual({ ...m, keywords: ['Blocker', 'TAUNT'] });
  });
});

describe('turn handover clears the ending seat’s SICK', () => {
  it('seat 0 passes: its SICK tops lose SICK; seat 1’s SICK stays', () => {
    const s = atMain(
      0,
      [[kw('x', ['SICK'])], [kw('y', ['SICK', 'Blocker'])]],
      [[kw('o', ['SICK'])]],
    );
    const n = pass(s, 0);
    expect(n.turn).toBe(1);
    expect(n.phase).toBe('UNSUSPEND');
    expect(topKw(n, 0, 0)).toEqual([]);
    expect(topKw(n, 0, 1)).toEqual(['Blocker']);
    expect(topKw(n, 1, 0)).toEqual(['SICK']);
    expect(n.players[1]).toBe(s.players[1]);
  });

  it('seat 1 passes: its SICK goes, seat 0’s stays', () => {
    const s = atMain(1, [[kw('x', ['SICK'])]], [[kw('o', ['SICK'])]]);
    const n = pass(s, 1);
    expect(n.turn).toBe(0);
    expect(topKw(n, 1, 0)).toEqual([]);
    expect(topKw(n, 0, 0)).toEqual(['SICK']);
    expect(n.players[0]).toBe(s.players[0]);
  });

  it('TAUNT / IMMUNE and tags stay; suspension untouched', () => {
    const s = atMain(0, [[kw('x', ['TAUNT', 'SICK', 'IMMUNE', 'Rush'])]], []);
    const n = pass(s, 0);
    expect(topKw(n, 0, 0)).toEqual(['TAUNT', 'IMMUNE', 'Rush']);
    expect(n.players[0].battleArea[0]!.suspended).toBe(true);
  });

  it('only the top card is looked at (as isSickStack); sources and linked cards keep theirs', () => {
    const src = kw('src', ['SICK']);
    const lnk = kw('lnk', ['SICK'], 'APP');
    const base = atMain(0, [[src, kw('top', ['SICK'])]], []);
    const s = withSeat(
      0,
      {
        battleArea: [{ ...base.players[0].battleArea[0]!, linked: [lnk] }],
      },
      base,
    );
    const n = pass(s, 0);
    const st = n.players[0].battleArea[0]!;
    expect(st.cards.at(-1)!.modifiers.keywords).toEqual([]);
    expect(st.cards[0]).toBe(src);
    expect(st.linked[0]).toBe(lnk);
  });

  it('untouched stacks and the breeding area keep their identity', () => {
    const base = atMain(0, [[kw('x', ['SICK'])], [up('y')]], []);
    const breeding = stack('br', [kw('egg', ['SICK'], 'EGG')]);
    const s = withSeat(0, { breedingArea: breeding }, base);
    const n = pass(s, 0);
    expect(n.players[0].battleArea[0]).not.toBe(s.players[0].battleArea[0]);
    expect(n.players[0].battleArea[1]).toBe(s.players[0].battleArea[1]);
    expect(n.players[0].breedingArea).toBe(breeding);
  });

  it('nothing sick: both players keep their identity', () => {
    const s = atMain(0, [[up('x')], [kw('t', ['TAUNT'])]], [[kw('o', ['SICK'])]]);
    const n = pass(s, 0);
    expect(n.players).toBe(s.players);
    expect(clearSickStacks(s.players[0])).toBe(s.players[0]);
  });

  it('phase steps without a handover leave SICK', () => {
    for (const phase of ['UNSUSPEND', 'DRAW', 'BREEDING'] as const) {
      const s = { ...atMain(0, [[kw('x', ['SICK'])]], []), phase };
      expect(pass(s, 0).players).toBe(s.players);
    }
  });

  it('a rejected pass (memory ≥ 0) changes nothing', () => {
    const s = { ...atMain(0, [[kw('x', ['SICK'])]], []), memory: 0 };
    const r = applyAction(s, { type: 'nextPhase', seat: 0 }, ctx);
    expect(r.rejected).toBe('memory-not-negative');
    expect(r.state).toBe(s);
  });

  it('game setup (setStartingPlayer) does not clear SICK', () => {
    const s = atMain(0, [[kw('x', ['SICK'])]], [[kw('o', ['SICK'])]]);
    const r = applyAction(s, { type: 'setStartingPlayer', seat: 0, startingPlayer: 1 }, ctx);
    expect(r.state.players).toBe(s.players);
  });

  it('auto-SICK from play survives the own turn and goes at its end', () => {
    const s0 = atMain(0, [], []);
    const s = withSeat(0, { hand: [card('h', 'D1')] }, s0);
    const played = ok(s, { type: 'moveCard', seat: 0, uid: 'h', to: { kind: 'newStack' } });
    expect(topKw(played, 0, 0)).toEqual(['SICK']);
    expect(topKw(pass(played, 0), 0, 0)).toEqual([]);
  });
});

describe('Set Modifiers adding Rush drops SICK (human 2026-11-11, divergence #121)', () => {
  const set = (s: GameState, uid: string, keywords: string[]) =>
    ok(s, {
      type: 'setModifiers',
      seat: 0,
      uid,
      modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords, colors: ['Red'] },
    });

  it('Rush newly added: SICK goes, the other tags stay', () => {
    const s = atMain(0, [[kw('x', ['SICK', 'Blocker'])]], []);
    expect(topKw(set(s, 'x', ['SICK', 'Blocker', 'Rush']), 0, 0)).toEqual(['Blocker', 'Rush']);
  });

  it('Rush already there: a later SICK mark stays', () => {
    const s = atMain(0, [[kw('x', ['Rush'])]], []);
    expect(topKw(set(s, 'x', ['Rush', 'SICK']), 0, 0)).toEqual(['Rush', 'SICK']);
  });

  it('no Rush: SICK is kept as sent', () => {
    const s = atMain(0, [[kw('x', [])]], []);
    expect(topKw(set(s, 'x', ['SICK']), 0, 0)).toEqual(['SICK']);
  });
});
