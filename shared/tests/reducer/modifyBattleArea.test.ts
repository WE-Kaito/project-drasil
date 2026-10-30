import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  applyAction,
  battleAreaModifierTargets,
  describeAction,
  type Action,
  type Card,
  type GameState,
  type ReducerContext,
} from '../../src';
import { CARDS, board, card, p0, stack, up } from './helpers';

const def = (id: string, patch: Partial<Card>): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: id,
  ...patch,
});

/** The shared test catalog plus the card types the battle-area modifiers distinguish. */
const CATALOG: Record<string, Card> = {
  ...CARDS,
  DOPT: def('DOPT', { cardType: 'Digimon/Option', color: ['Red'] }),
  OPT: def('OPT', { cardType: 'Option', color: ['Red'] }),
  // Legacy `numbersWithModifiers`: a tamer with DP.
  TDP: def('TDP', { cardType: 'Tamer', cardNumber: 'BT12-092', color: ['Yellow'] }),
};
const ctx: ReducerContext = { catalog: (id) => CATALOG[id] };
const run = (s: GameState, a: Action) => applyAction(s, a, ctx);

const mods = (plusDp = 0, plusSecurityAttacks = 0, keywords: string[] = [], colors = ['Red']) => ({
  plusDp,
  plusSecurityAttacks,
  keywords,
  colors,
});

const action = (patch: Partial<Extract<Action, { type: 'modifyBattleArea' }>> = {}): Action => ({
  type: 'modifyBattleArea',
  seat: 0,
  plusDp: 0,
  plusSecurityAttacks: 0,
  markers: {},
  ...patch,
});

/**
 * a: D1 (under) + D2 top, b: a plain tamer, c: a tamer with DP, d: an option, e: a face-down
 * Digimon top, f: Digimon/Option top with a linked Appmon, g: linked only. Breeding: D3.
 */
const area = () =>
  board({
    battleArea: [
      stack('a', [
        up('a1', 'D1', { modifiers: mods(1000, 1, ['Blocker', 'SICK']) }),
        up('a2', 'D2', { modifiers: mods(2000, 0, ['TAUNT'], ['Blue']) }),
      ]),
      stack('b', [up('b1', 'TAMER')]),
      stack('c', [up('c1', 'TDP')]),
      stack('d', [up('d1', 'OPT')]),
      stack('e', [card('e1', 'D1')]),
      stack('f', [up('f1', 'DOPT')], { linked: [up('f2', 'APP')] }),
      stack('g', [], { linked: [up('g1', 'APP')] }),
    ],
    breedingArea: stack('br', [up('br1', 'D3')]),
  });

const all = (s: GameState) => {
  const p = p0(s);
  return new Map(
    [...p.battleArea, ...(p.breedingArea ? [p.breedingArea] : [])]
      .flatMap((x) => [...x.cards, ...x.linked])
      .map((c) => [c.uid, c.modifiers]),
  );
};

describe('battleAreaModifierTargets (divergence #78)', () => {
  it('face-up tops with the Set Modifiers menu: Digimon, Digimon/Option, tamers with DP', () => {
    const targets = battleAreaModifierTargets(p0(area()), (id) => CATALOG[id]);
    expect(targets.map((c) => c.uid)).toEqual(['a2', 'c1', 'f1']);
  });
  it('no battle area: none', () => {
    expect(battleAreaModifierTargets(p0(board({})), (id) => CATALOG[id])).toEqual([]);
  });
});

describe('modifyBattleArea (divergence #78)', () => {
  it('adds DP and security attacks to every eligible top card, nothing else changes', () => {
    const before = area();
    const r = run(before, action({ plusDp: 1000, plusSecurityAttacks: 1 }));
    expect(r.rejected).toBeUndefined();
    const m = all(r.state);
    expect(m.get('a2')).toEqual(mods(3000, 1, ['TAUNT'], ['Blue']));
    expect(m.get('c1')).toEqual(mods(1000, 1, [], ['Red']));
    expect(m.get('f1')).toEqual(mods(1000, 1, [], ['Red']));
    // Sources, linked cards, plain tamers, options, face-down tops and the breeding area stay.
    const old = all(before);
    for (const uid of ['a1', 'b1', 'd1', 'e1', 'f2', 'g1', 'br1'])
      expect(m.get(uid)).toBe(old.get(uid));
    expect(r.state.players[1]).toBe(before.players[1]);
  });

  it('negative values subtract', () => {
    const r = run(area(), action({ plusDp: -3000, plusSecurityAttacks: -1 }));
    expect(all(r.state).get('a2')).toEqual(mods(-1000, -1, ['TAUNT'], ['Blue']));
  });

  it('markers: true marks, false unmarks, absent leaves', () => {
    const r = run(area(), action({ markers: { SICK: true, TAUNT: false } }));
    expect(r.rejected).toBeUndefined();
    const m = all(r.state);
    expect(m.get('a2')!.keywords).toEqual(['SICK']);
    expect(m.get('c1')!.keywords).toEqual(['SICK']);
    // Marking an already marked card keeps one marker; IMMUNE untouched.
    const again = run(r.state, action({ markers: { SICK: true, IMMUNE: true } }));
    expect(all(again.state).get('a2')!.keywords).toEqual(['SICK', 'IMMUNE']);
  });

  it('keeps keyword tags and their order', () => {
    const s = board({
      battleArea: [
        stack('a', [up('x', 'D1', { modifiers: mods(0, 0, ['Blocker', 'TAUNT', 'Raid']) })]),
      ],
    });
    const r = run(s, action({ markers: { TAUNT: false, SICK: true } }));
    expect(all(r.state).get('x')!.keywords).toEqual(['Blocker', 'Raid', 'SICK']);
  });

  it('copies the arrays (no aliasing with the previous modifiers)', () => {
    const s = area();
    const r = run(s, action({ plusDp: 1000 }));
    const before = all(s).get('a2')!;
    const after = all(r.state).get('a2')!;
    expect(after.keywords).not.toBe(before.keywords);
    expect(after.colors).not.toBe(before.colors);
  });

  it('rejects when no card is eligible', () => {
    const s = board({ battleArea: [stack('b', [up('b1', 'TAMER')]), stack('e', [card('e1')])] });
    const r = run(s, action({ plusDp: 1000 }));
    expect(r.rejected).toBe('no-eligible-cards');
    expect(r.state).toBe(s);
  });

  it('rejects an action that changes nothing', () => {
    const s = area();
    const r = run(s, action());
    expect(r.rejected).toBe('no-change');
    expect(r.state).toBe(s);
  });

  it('rejects non-finite values and unknown markers', () => {
    const s = area();
    expect(run(s, action({ plusDp: Number.NaN })).rejected).toBe('bad-modifier-value');
    expect(run(s, action({ plusSecurityAttacks: Infinity })).rejected).toBe('bad-modifier-value');
    expect(
      run(s, action({ markers: { BLOCKER: true } as unknown as { SICK: boolean } })).rejected,
    ).toBe('bad-marker');
  });

  it('acts on the acting seat only', () => {
    const s = area();
    const r = run(s, { ...action({ plusDp: 1000 }), seat: 1 });
    expect(r.rejected).toBe('no-eligible-cards');
  });
});

describe('describeAction: modifyBattleArea (divergence #78)', () => {
  it('one entry naming every changed card with the values and marker changes', () => {
    const s = area();
    const a = action({ plusDp: 1000, plusSecurityAttacks: 0, markers: { SICK: true } });
    const next = run(s, a).state;
    expect(describeAction(s, a, next, ctx)).toEqual({
      kind: 'modifyMany',
      seat: 0,
      cards: ['a2', 'c1', 'f1'].map((uid) => ({
        uid,
        cardId: expect.any(String),
        name: expect.any(String),
        owner: 0,
        hidden: false,
      })),
      plusDp: 1000,
      plusSecurityAttacks: 0,
      markers: { SICK: true },
    });
  });
  it('no eligible card: no line', () => {
    const s = board({});
    expect(describeAction(s, action({ plusDp: 1000 }), s, ctx)).toBeNull();
  });
});

describe('clearBattleAreaModifiers (divergence #78)', () => {
  const clear: Action = { type: 'clearBattleAreaModifiers', seat: 0 };

  it('resets every eligible top card with modifiers to the defaults (printed colours), nothing else', () => {
    const s = board({
      battleArea: [
        stack('a', [
          up('a1', 'D1', { modifiers: mods(1000, 1, ['SICK']) }),
          up('a2', 'D2', { modifiers: mods(2000, 1, ['Blocker', 'TAUNT'], ['Red', 'Blue']) }),
        ]),
        stack('b', [up('b1', 'TAMER', { modifiers: mods(0, 0, ['SICK']) })]),
        stack('c', [up('c1', 'TDP', { modifiers: mods(1000) })]),
        stack('d', [card('d1', 'D1', { modifiers: mods(1000) })]),
        stack('e', [up('e1', 'D3')]),
      ],
    });
    const r = run(s, clear);
    expect(r.rejected).toBeUndefined();
    const m = all(r.state);
    expect(m.get('a2')).toEqual(mods(0, 0, [], ['Blue']));
    expect(m.get('c1')).toEqual(mods(0, 0, [], ['Yellow']));
    const old = all(s);
    for (const uid of ['a1', 'b1', 'd1', 'e1']) expect(m.get(uid)).toBe(old.get(uid));
  });

  it('rejects when no eligible card has a modifier', () => {
    const s = board({
      battleArea: [
        stack('a', [up('a1', 'D1')]),
        stack('b', [up('b1', 'TAMER', { modifiers: mods(0, 0, ['SICK']) })]),
      ],
    });
    const r = run(s, clear);
    expect(r.rejected).toBe('no-change');
    expect(r.state).toBe(s);
  });

  it('one log entry naming the reset cards', () => {
    const s = board({
      battleArea: [
        stack('a', [up('a1', 'D1', { modifiers: mods(1000) })]),
        stack('b', [up('b1', 'D2', { modifiers: mods(0, 0, [], ['Blue']) })]),
      ],
    });
    const next = run(s, clear).state;
    expect(describeAction(s, clear, next, ctx)).toMatchObject({
      kind: 'clearMany',
      seat: 0,
      cards: [{ uid: 'a1' }],
    });
    expect(describeAction(next, clear, next, ctx)).toBeNull();
  });
});
