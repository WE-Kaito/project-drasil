import { describe, expect, it } from 'vitest';
import type { MoveTarget, PileZone } from '../../src';
import { TOKEN_ID, board, ok, p0, rejects, stack, uids, up } from './helpers';

/** Divergence #65 (human 2026-10-26): a lone stack card drags its linked cards along. */
const mods = (plusDp: number) => ({
  plusDp,
  plusSecurityAttacks: 0,
  keywords: [],
  colors: ['White'],
});
const lone = (patch = {}) =>
  stack('a', [up('1')], {
    linked: [up('L', 'APP', { modifiers: mods(1000) }), up('M', 'APP2')],
    ...patch,
  });
const other = () => stack('b', [up('2')], { linked: [up('K', 'APP3')] });
const move = (uid: string, to: MoveTarget) => ({ type: 'moveCard', seat: 0, uid, to }) as const;
const pile = (zone: PileZone, position: 'top' | 'bottom' = 'top', index?: number): MoveTarget =>
  index === undefined ? { kind: 'pile', zone, position } : { kind: 'pile', zone, position, index };
const shape = (s: ReturnType<typeof ok>) =>
  p0(s).battleArea.map((x) => [uids(x.cards), uids(x.linked)]);

describe('lone card with linked cards: into the battle area the linked cards come along', () => {
  it('to empty battle space: a new stack with the card and its linked cards, the old one gone', () => {
    const s = ok(board({ battleArea: [lone(), other()] }), move('1', { kind: 'newStack' }));
    expect(shape(s)).toEqual([
      [['2'], ['K']],
      [['1'], ['L', 'M']],
    ]);
    expect(p0(s).trash).toEqual([]);
  });
  it('to empty battle space at an index counted with the source still in place; suspension kept', () => {
    const s = ok(
      board({ battleArea: [lone({ suspended: true }), other(), stack('c', [up('3')])] }),
      {
        type: 'moveCard',
        seat: 0,
        uid: '1',
        to: { kind: 'newStack', index: 2 },
      },
    );
    expect(shape(s).map(([c]) => c)).toEqual([['2'], ['1'], ['3']]);
    expect(p0(s).battleArea[1]!.suspended).toBe(true);
  });
  it.each(['top', 'bottom'] as const)(
    'onto another stack (%s): the card as usual, the linked cards appended to its linked',
    (position) => {
      const s = ok(
        board({ battleArea: [lone(), other()] }),
        move('1', { kind: 'stack', stackId: 'b', position }),
      );
      expect(shape(s)).toEqual([[position === 'top' ? ['2', '1'] : ['1', '2'], ['K', 'L', 'M']]]);
      expect(p0(s).trash).toEqual([]);
    },
  );
  it('from the breeding area to the battle area: the linked cards come along', () => {
    const s = ok(board({ breedingArea: lone() }), move('1', { kind: 'newStack' }));
    expect(p0(s).breedingArea).toBeNull();
    expect(shape(s)).toEqual([[['1'], ['L', 'M']]]);
  });
});

describe('lone card with linked cards: outside the battle area the linked cards go to the trash', () => {
  it.each([
    ['hand', pile('hand')],
    ['hand at an index', pile('hand', 'top', 0)],
    ['deck top', pile('deck', 'top')],
    ['deck bottom', pile('deck', 'bottom')],
    ['egg deck', pile('eggDeck')],
    ['security', pile('security')],
    ['reveal', pile('reveal')],
    ['empty breeding area', { kind: 'breeding' } as MoveTarget],
  ])('%s: the card goes there, the linked cards into the trash in order', (_, to) => {
    const s = ok(board({ battleArea: [lone(), other()], trash: [up('T')] }), move('1', to));
    const zone = to.kind === 'pile' ? to.zone : null;
    if (zone) expect(uids(p0(s)[zone])).toContain('1');
    else expect(uids(p0(s).breedingArea!.cards)).toEqual(['1']);
    expect(uids(p0(s).trash)).toEqual(['T', 'L', 'M']);
    expect(shape(s)).toEqual([[['2'], ['K']]]);
  });
  it('trash: the card on top, then its linked cards; linked modifiers reset, face up', () => {
    const s = ok(board({ battleArea: [lone()] }), move('1', pile('trash')));
    expect(uids(p0(s).trash)).toEqual(['1', 'L', 'M']);
    expect(p0(s).trash[1]!.modifiers.plusDp).toBe(0);
    expect(p0(s).trash.every((c) => c.faceUp)).toBe(true);
    expect(p0(s).battleArea).toEqual([]);
  });
  it('onto the breeding stack: the card on top, the linked cards into the trash', () => {
    const s = ok(
      board({ battleArea: [lone()], breedingArea: stack('br', [up('e', 'EGG')]) }),
      move('1', { kind: 'stack', stackId: 'br', position: 'top' }),
    );
    expect(uids(p0(s).breedingArea!.cards)).toEqual(['e', '1']);
    expect(uids(p0(s).breedingArea!.linked)).toEqual([]);
    expect(uids(p0(s).trash)).toEqual(['L', 'M']);
  });
  it('a lone token to a pile: destroyed, its linked cards still go to the trash', () => {
    const st = stack('a', [up('tok', TOKEN_ID)], { linked: [up('L', 'APP')] });
    const s = ok(board({ battleArea: [st] }), move('tok', pile('hand')));
    expect(p0(s).hand).toEqual([]);
    expect(uids(p0(s).trash)).toEqual(['L']);
    expect(p0(s).battleArea).toEqual([]);
  });
});

describe('lone card with linked cards: unchanged cases', () => {
  it('a rejected move changes nothing (no linked card trashed)', () => {
    rejects(
      board({ battleArea: [lone()] }),
      move('1', { kind: 'stack', stackId: 'nope', position: 'top' }),
      'unknown-stack',
    );
  });
  it('onto its own stack: a plain reorder, the linked cards stay', () => {
    const s = ok(
      board({ battleArea: [lone()] }),
      move('1', { kind: 'stack', stackId: 'a', position: 'bottom' }),
    );
    expect(shape(s)).toEqual([[['1'], ['L', 'M']]]);
  });
  it('a card of a taller stack moves alone; the linked cards stay on the stack', () => {
    const st = stack('a', [up('0'), up('1')], { linked: [up('L', 'APP')] });
    const s = ok(board({ battleArea: [st] }), move('1', pile('trash')));
    expect(uids(p0(s).trash)).toEqual(['1']);
    expect(shape(s)).toEqual([[['0'], ['L']]]);
  });
  it('a dragged linked card moves only itself', () => {
    const s = ok(board({ battleArea: [lone()] }), {
      type: 'detachLinked',
      seat: 0,
      uid: 'L',
      to: pile('trash'),
    });
    expect(uids(p0(s).trash)).toEqual(['L']);
    expect(shape(s)).toEqual([[['1'], ['M']]]);
  });
});
