import { describe, expect, it } from 'vitest';
import { board, card, ok, p0, rejects, stack, uids, up } from './helpers';

const attach = (uid: string, stackId = 's') =>
  ({ type: 'attachLinked', seat: 0, uid, stackId }) as const;

describe('attachLinked', () => {
  it.each(['APP', 'APP2', 'APP3', 'LINKD'])(
    'attaches a %s card (has a link effect) face up, appended to stack.linked',
    (id) => {
      const s = ok(
        board({
          hand: [card('L', id)],
          battleArea: [stack('s', [up('1')], { linked: [up('L0', 'APP')] })],
        }),
        attach('L'),
      );
      expect(p0(s).battleArea[0]!.linked).toEqual([up('L0', 'APP'), up('L', id)]);
      expect(p0(s).hand).toEqual([]);
    },
  );
  it.each(['GOD', 'APPX', 'D1', 'TAMER'])('rejects a %s card without a link effect', (id) => {
    rejects(
      board({ hand: [card('L', id)], battleArea: [stack('s', [up('1')])] }),
      attach('L'),
      'not-linkable',
    );
  });
  it('rejects a card unknown to the catalog', () => {
    rejects(
      board({ hand: [card('L', 'MISSING')], battleArea: [stack('s', [up('1')])] }),
      attach('L'),
      'not-linkable',
    );
  });
  it('rejects a breeding stack as the target', () => {
    rejects(
      board({ hand: [card('L', 'APP')], breedingArea: stack('b', [up('e', 'EGG')]) }),
      attach('L', 'b'),
      'unknown-stack',
    );
  });
  it('rejects an unknown card or stack', () => {
    rejects(board({ battleArea: [stack('s', [up('1')])] }), attach('nope'), 'unknown-card');
    rejects(board({ hand: [card('L', 'APP')] }), attach('L'), 'unknown-stack');
  });
  it('moves a linked card from one stack to another', () => {
    const s = ok(
      board({
        battleArea: [stack('a', [up('1')], { linked: [up('L', 'APP')] }), stack('s', [up('2')])],
      }),
      attach('L'),
    );
    expect(p0(s).battleArea.map((x) => uids(x.linked))).toEqual([[], ['L']]);
  });
  it('rejects re-attaching to the same stack', () => {
    rejects(
      board({ battleArea: [stack('s', [up('1')], { linked: [up('L', 'APP')] })] }),
      attach('L'),
      'already-linked',
    );
  });
  it('rejects attaching the only card of the target stack to itself (stack would vanish)', () => {
    rejects(board({ battleArea: [stack('s', [up('L', 'APP')])] }), attach('L'), 'unknown-stack');
  });
});

describe('detachLinked', () => {
  const st = () =>
    stack('s', [up('1')], {
      linked: [
        up('L', 'APP', {
          modifiers: { plusDp: 1000, plusSecurityAttacks: 0, keywords: [], colors: ['White'] },
        }),
      ],
    });
  it('moves a linked card to the hand (face down, reset)', () => {
    const s = ok(board({ battleArea: [st()] }), {
      type: 'detachLinked',
      seat: 0,
      uid: 'L',
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
    expect(p0(s).hand).toEqual([card('L', 'APP')]);
    expect(p0(s).battleArea[0]!.linked).toEqual([]);
  });
  it('moves a linked card to a new stack', () => {
    const s = ok(board({ battleArea: [st()] }), {
      type: 'detachLinked',
      seat: 0,
      uid: 'L',
      to: { kind: 'newStack' },
    });
    expect(uids(p0(s).battleArea[1]!.cards)).toEqual(['L']);
  });
  it('removes a stack that only held that linked card', () => {
    const s = ok(board({ battleArea: [stack('s', [], { linked: [up('L', 'APP')] })] }), {
      type: 'detachLinked',
      seat: 0,
      uid: 'L',
      to: { kind: 'pile', zone: 'trash', position: 'top' },
    });
    expect(p0(s).battleArea).toEqual([]);
  });
  it('rejects a card that is not linked', () => {
    rejects(
      board({ battleArea: [st()] }),
      { type: 'detachLinked', seat: 0, uid: '1', to: { kind: 'newStack' } },
      'not-linked',
    );
  });
  it('rejects an unknown card', () => {
    rejects(
      board({}),
      { type: 'detachLinked', seat: 0, uid: 'x', to: { kind: 'newStack' } },
      'unknown-card',
    );
  });
  it('flip reaches linked cards', () => {
    const s = ok(board({ battleArea: [st()] }), { type: 'flip', seat: 0, uid: 'L' });
    expect(p0(s).battleArea[0]!.linked[0]!.faceUp).toBe(false);
  });
});
