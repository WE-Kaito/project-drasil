import { describe, expect, it } from 'vitest';
import type { Action, GameState } from '../../src';
import { TOKEN_ID, board, card, ok, stack, up, withSeat } from './helpers';

/** A full board on both seats, so identity checks cover every zone. */
const full = (): GameState =>
  withSeat(
    1,
    {
      hand: [card('oh', 'D1', { owner: 1 })],
      battleArea: [stack('os', [up('o1', 'D1', { owner: 1 })])],
    },
    board({
      hand: [card('h1'), card('h2')],
      deck: [card('d1'), card('d2')],
      eggDeck: [card('e1', 'EGG')],
      security: [card('s1')],
      trash: [up('t1')],
      reveal: [],
      breedingArea: stack('b', [up('b1', 'EGG')]),
      battleArea: [stack('x', [up('x1')]), stack('y', [up('y1')])],
    }),
  );

const ZONES = [
  'hand',
  'deck',
  'eggDeck',
  'security',
  'trash',
  'reveal',
  'breedingArea',
  'battleArea',
] as const;

const cases: [string, Action, (typeof ZONES)[number][]][] = [
  ['draw', { type: 'draw', seat: 0 }, ['hand', 'deck']],
  ['hatch onto breeding', { type: 'hatch', seat: 0 }, ['eggDeck', 'breedingArea']],
  [
    'hand → trash',
    { type: 'moveCard', seat: 0, uid: 'h1', to: { kind: 'pile', zone: 'trash', position: 'top' } },
    ['hand', 'trash'],
  ],
  [
    'hand → stack',
    { type: 'moveCard', seat: 0, uid: 'h1', to: { kind: 'stack', stackId: 'x', position: 'top' } },
    ['hand', 'battleArea'],
  ],
  ['flip in security', { type: 'flip', seat: 0, uid: 's1' }, ['security']],
  ['shuffle deck', { type: 'shuffle', seat: 0, zone: 'deck', order: [1, 0] }, ['deck']],
  ['toggleSuspend', { type: 'toggleSuspend', seat: 0, stackId: 'y' }, ['battleArea']],
  ['createToken', { type: 'createToken', seat: 0, tokenId: TOKEN_ID, uid: 'tk' }, ['battleArea']],
  ['training', { type: 'training', seat: 0, stackId: 'b' }, ['deck', 'breedingArea']],
];

describe('structural sharing', () => {
  it.each(cases)(
    '%s: only the touched zones change; the opponent keeps its identity',
    (_, action, touched) => {
      const before = full();
      const after = ok(before, action);
      expect(after.players[1]).toBe(before.players[1]);
      for (const zone of ZONES) {
        if (touched.includes(zone))
          expect(after.players[0][zone]).not.toBe(before.players[0][zone]);
        else expect(after.players[0][zone]).toBe(before.players[0][zone]);
      }
      expect(after.indicators).toBe(before.indicators);
      expect(after.highlights).toBe(before.highlights);
    },
  );

  it('untouched stacks inside a changed battle area keep their identity', () => {
    const before = full();
    const after = ok(before, { type: 'toggleSuspend', seat: 0, stackId: 'y' });
    expect(after.players[0].battleArea[0]).toBe(before.players[0].battleArea[0]);
  });

  it('untouched cards inside a changed pile keep their identity', () => {
    const before = full();
    const after = ok(before, { type: 'draw', seat: 0 });
    expect(after.players[0].hand[0]).toBe(before.players[0].hand[0]);
    expect(after.players[0].deck[0]).toBe(before.players[0].deck[1]);
  });

  it('the input state is never mutated', () => {
    const before = full();
    const snapshot = JSON.stringify(before);
    ok(before, {
      type: 'moveStack',
      seat: 0,
      stackId: 'x',
      sliceIndex: 0,
      to: { kind: 'stack', stackId: 'y', position: 'top' },
    });
    ok(before, {
      type: 'setModifiers',
      seat: 0,
      uid: 'x1',
      modifiers: { plusDp: 1, plusSecurityAttacks: 0, keywords: [], colors: ['Red'] },
    });
    ok(before, { type: 'unsuspendAll', seat: 0 });
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('a seat-1 action leaves seat 0 by reference', () => {
    const before = full();
    const after = ok(before, {
      type: 'moveCard',
      seat: 1,
      uid: 'oh',
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
    expect(after.players[0]).toBe(before.players[0]);
    expect(after.players[1].battleArea).toBe(before.players[1].battleArea);
  });
});
