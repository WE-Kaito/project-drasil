import { describe, expect, it } from 'vitest';
import {
  anySuspended,
  automationDelayMs,
  createInitialState,
  defaultModifiers,
  destroysToken,
  faceUpAfterMove,
  inheritModifiers,
  isSickStack,
  makeStackId,
  resetsModifiers,
  suggestedAutomation,
  validateModifiers,
  type Action,
  type GameState,
  type ZoneKind,
} from '../../src';
import { board, card, ok, stack, up, withSeat } from './helpers';

describe('faceUpAfterMove', () => {
  it.each<[ZoneKind, ZoneKind, boolean, boolean]>([
    ['battleArea', 'hand', true, false],
    ['trash', 'deck', true, false],
    ['breedingArea', 'eggDeck', true, false],
    ['eggDeck', 'hand', true, false],
    ['eggDeck', 'breedingArea', false, true],
    ['deck', 'reveal', false, true],
    ['security', 'trash', false, true],
    ['hand', 'battleArea', false, true],
    ['hand', 'security', false, true],
    ['deck', 'battleArea', false, false],
    ['battleArea', 'security', true, true],
    ['security', 'battleArea', false, false],
    ['reveal', 'security', true, true],
  ])('%s → %s (was %s) gives %s', (from, to, current, expected) => {
    expect(faceUpAfterMove(from, to, current)).toBe(expected);
  });
});

describe('zone rules', () => {
  it.each<[ZoneKind, boolean]>([
    ['hand', true],
    ['deck', true],
    ['eggDeck', true],
    ['trash', true],
    ['security', false],
    ['reveal', false],
    ['battleArea', false],
    ['breedingArea', false],
  ])('resetsModifiers(%s) = %s', (zone, expected) => {
    expect(resetsModifiers(zone)).toBe(expected);
  });
  it.each<[ZoneKind, boolean]>([
    ['hand', true],
    ['security', true],
    ['breedingArea', true],
    ['reveal', false],
    ['battleArea', false],
  ])('destroysToken(%s) = %s', (zone, expected) => {
    expect(destroysToken(zone)).toBe(expected);
  });
});

describe('modifier helpers', () => {
  it('defaultModifiers copies the colours', () => {
    const colors = ['Red'];
    const m = defaultModifiers(colors);
    expect(m).toEqual({ plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: ['Red'] });
    expect(m.colors).not.toBe(colors);
  });
  it('inheritModifiers is pure (inputs untouched)', () => {
    const a = card('a');
    const b = card('b', 'D2', {
      modifiers: { plusDp: 1, plusSecurityAttacks: 1, keywords: ['K'], colors: ['Red'] },
    });
    const snapshot = JSON.stringify([a, b]);
    const r = inheritModifiers(a, b, ['Blue']);
    expect(JSON.stringify([a, b])).toBe(snapshot);
    expect(r.prevTop.modifiers.colors).toEqual(['Blue']);
    expect(r.incoming.modifiers.keywords).toEqual(['K']);
    expect(r.incoming.modifiers.keywords).not.toBe(b.modifiers.keywords);
  });
  it('validateModifiers accepts defaults with a colour', () => {
    expect(validateModifiers(defaultModifiers(['Red']))).toBeNull();
  });
});

describe('stack helpers', () => {
  it('makeStackId is deterministic and avoids taken ids', () => {
    const p = board({
      battleArea: [stack('s-a', [up('x')]), stack('s-a~2', [up('y')])],
      breedingArea: stack('s-b', [up('z')]),
    }).players[0];
    expect(makeStackId(p, 'a')).toBe('s-a~3');
    expect(makeStackId(p, 'b')).toBe('s-b~2');
    expect(makeStackId(p, 'c')).toBe('s-c');
  });
  it('isSickStack looks at the top card only', () => {
    const sick = up('s', 'D1', {
      modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: ['SICK'], colors: ['Red'] },
    });
    expect(isSickStack(stack('a', [up('x'), sick]))).toBe(true);
    expect(isSickStack(stack('a', [sick, up('x')]))).toBe(false);
    expect(isSickStack(stack('a', []))).toBe(false);
  });
  it('anySuspended covers the battle area and breeding', () => {
    expect(anySuspended(board({}).players[0])).toBe(false);
    expect(
      anySuspended(board({ breedingArea: stack('b', [up('e')], { suspended: true }) }).players[0]),
    ).toBe(true);
    expect(
      anySuspended(board({ battleArea: [stack('b', [up('e')], { suspended: true })] }).players[0]),
    ).toBe(true);
  });
});

describe('suggestedAutomation', () => {
  const after = (prev: GameState, action: Action) => {
    const next = ok(prev, action);
    return suggestedAutomation(next, action, prev);
  };
  const deckBoard = (phase: GameState['phase'], turn: 0 | 1 = 0) =>
    board({ deck: [card('d')], eggDeck: [card('e', 'EGG')] }, { phase, turn });

  it('draw in DRAW on own turn → nextPhase', () => {
    expect(after(deckBoard('DRAW'), { type: 'draw', seat: 0 })).toEqual({
      type: 'nextPhase',
      seat: 0,
    });
  });
  it('draw in DRAW waits 920 ms', () => {
    expect(automationDelayMs({ type: 'draw', seat: 0 })).toBe(920);
    expect(automationDelayMs({ type: 'hatch', seat: 0 })).toBe(0);
  });
  it('draw in MAIN → nothing', () => {
    expect(after(deckBoard('MAIN'), { type: 'draw', seat: 0 })).toBeNull();
  });
  it('draw on the opponent turn → nothing', () => {
    expect(after(deckBoard('DRAW', 1), { type: 'draw', seat: 0 })).toBeNull();
  });
  it('hatch in BREEDING on own turn → nextPhase', () => {
    expect(after(deckBoard('BREEDING'), { type: 'hatch', seat: 0 })).toEqual({
      type: 'nextPhase',
      seat: 0,
    });
  });
  it('hatch outside BREEDING → nothing', () => {
    expect(after(deckBoard('MAIN'), { type: 'hatch', seat: 0 })).toBeNull();
  });
  it('moving the breeding card out in BREEDING → nextPhase', () => {
    const prev = board({ breedingArea: stack('b', [up('e', 'EGG')]) }, { phase: 'BREEDING' });
    expect(after(prev, { type: 'moveCard', seat: 0, uid: 'e', to: { kind: 'newStack' } })).toEqual({
      type: 'nextPhase',
      seat: 0,
    });
  });
  it('choose mode: moving breeding cards out with moveCards in BREEDING → one nextPhase', () => {
    const prev = board(
      { breedingArea: stack('b', [up('e', 'EGG'), up('r')]) },
      { phase: 'BREEDING' },
    );
    expect(
      after(prev, {
        type: 'moveCards',
        seat: 0,
        uids: ['r', 'e'],
        to: { kind: 'pile', zone: 'trash', position: 'top' },
      }),
    ).toEqual({ type: 'nextPhase', seat: 0 });
  });
  it('choose mode: moveCards without a breeding card → nothing', () => {
    const prev = board(
      { trash: [up('t')], breedingArea: stack('b', [up('e', 'EGG')]) },
      { phase: 'BREEDING' },
    );
    expect(
      after(prev, {
        type: 'moveCards',
        seat: 0,
        uids: ['t'],
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      }),
    ).toBeNull();
  });
  it('moving the breeding stack out in BREEDING → nextPhase', () => {
    const prev = board(
      { breedingArea: stack('b', [up('e', 'EGG'), up('r')]) },
      { phase: 'BREEDING' },
    );
    expect(
      after(prev, {
        type: 'moveStack',
        seat: 0,
        stackId: 'b',
        sliceIndex: 1,
        to: { kind: 'newStack' },
      }),
    ).toEqual({ type: 'nextPhase', seat: 0 });
  });
  it('playing onto the breeding stack does not count as leaving it', () => {
    const prev = board(
      { hand: [card('h')], breedingArea: stack('b', [up('e', 'EGG')]) },
      { phase: 'BREEDING' },
    );
    expect(
      after(prev, { type: 'moveCard', seat: 0, uid: 'h', to: { kind: 'breeding' } }),
    ).toBeNull();
    expect(
      after(prev, {
        type: 'moveCard',
        seat: 0,
        uid: 'h',
        to: { kind: 'stack', stackId: 'b', position: 'top' },
      }),
    ).toBeNull();
  });
  it('moving a hand card in BREEDING → nothing', () => {
    const prev = board({ hand: [card('h')] }, { phase: 'BREEDING' });
    expect(
      after(prev, { type: 'moveCard', seat: 0, uid: 'h', to: { kind: 'newStack' } }),
    ).toBeNull();
  });
  it('unsuspendAll in UNSUSPEND on own turn → nextPhase', () => {
    const prev = board(
      { battleArea: [stack('s', [up('1')], { suspended: true })] },
      { phase: 'UNSUSPEND' },
    );
    expect(after(prev, { type: 'unsuspendAll', seat: 0 })).toEqual({ type: 'nextPhase', seat: 0 });
  });
  it('unsuspendAll outside UNSUSPEND → nothing', () => {
    const prev = board(
      { battleArea: [stack('s', [up('1')], { suspended: true })] },
      { phase: 'MAIN' },
    );
    expect(after(prev, { type: 'unsuspendAll', seat: 0 })).toBeNull();
  });
  it('passing the turn to a seat with nothing suspended → nextPhase for that seat', () => {
    const prev = board({}, { phase: 'MAIN', memory: -1 });
    expect(after(prev, { type: 'nextPhase', seat: 0 })).toEqual({ type: 'nextPhase', seat: 1 });
  });
  it('passing the turn to a seat with a suspended stack → nothing (it unsuspends by hand)', () => {
    const prev = withSeat(
      1,
      { battleArea: [stack('s', [up('1')], { suspended: true })] },
      board({}, { phase: 'MAIN', memory: -1 }),
    );
    expect(after(prev, { type: 'nextPhase', seat: 0 })).toBeNull();
  });
  it('a SICK suspended stack still counts as suspended (legacy areCardsSuspended)', () => {
    const sick = up('1', 'D1', {
      modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: ['SICK'], colors: ['Red'] },
    });
    const prev = withSeat(
      1,
      { battleArea: [stack('s', [sick], { suspended: true })] },
      board({}, { phase: 'MAIN', memory: -1 }),
    );
    expect(after(prev, { type: 'nextPhase', seat: 0 })).toBeNull();
  });
  it('other phase changes → nothing', () => {
    expect(after(board({}, { phase: 'DRAW' }), { type: 'nextPhase', seat: 0 })).toBeNull();
  });
  it('a rejected action (same state) → nothing', () => {
    const s = createInitialState();
    expect(suggestedAutomation(s, { type: 'draw', seat: 0 }, s)).toBeNull();
  });
  it('unrelated actions → nothing', () => {
    const prev = board({ hand: [card('h')] }, { phase: 'DRAW' });
    expect(after(prev, { type: 'flip', seat: 0, uid: 'h' })).toBeNull();
  });
});
