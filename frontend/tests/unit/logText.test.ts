import { describe, expect, it } from 'vitest';
import { fromLabel, plainText, toLabel } from '../../src/components/features/game/log/logText';

describe('log wording (legacy labels)', () => {
  it('from: legacy convertForLog names', () => {
    expect(fromLabel({ zone: 'hand' })).toBe('Hand');
    expect(fromLabel({ zone: 'deck', end: 'bottom' })).toBe('Deck Bottom');
    expect(fromLabel({ zone: 'security', end: 'top' })).toBe('Security Top');
    expect(fromLabel({ zone: 'security', end: 'bottom' })).toBe('Security Bot');
    expect(fromLabel({ zone: 'security' })).toBe('Security');
    expect(fromLabel({ zone: 'eggDeck' })).toBe('Egg-Deck');
    expect(fromLabel({ zone: 'link' })).toBe('Link');
  });

  it('to: security drop labels with the face, bottoms, under a stack', () => {
    expect(toLabel({ zone: 'security', end: 'bottom' }, false)).toBe('SS Bottom(face down)');
    expect(toLabel({ zone: 'security', end: 'top' })).toBe('SS Top');
    expect(toLabel({ zone: 'deck', end: 'bottom' })).toBe('Deck Bottom');
    expect(toLabel({ zone: 'eggDeck', end: 'bottom' })).toBe('Egg-Deck Bottom');
    expect(toLabel({ zone: 'battleArea', under: true })).toBe('Battle Area (under)');
    expect(toLabel({ zone: 'breeding' })).toBe('Breeding');
  });

  it('plain lines; memory mirrored for the opponent', () => {
    expect(plainText({ kind: 'draw', count: 1, seat: 0 }, true)).toBe('Draw Card');
    expect(plainText({ kind: 'mulligan', taken: false, seat: 0 }, true)).toBe('Mulligan ❌');
    expect(plainText({ kind: 'shuffle', zone: 'security', seat: 0 }, true)).toBe(
      '↻ Security Stack',
    );
    expect(plainText({ kind: 'memory', from: 2, to: -3, seat: 0 }, true)).toBe('Memory 2 ➟ -3');
    expect(plainText({ kind: 'memory', from: 2, to: -3, seat: 1 }, false)).toBe('Memory -2 ➟ 3');
    expect(
      plainText(
        {
          kind: 'token',
          card: { uid: 't', cardId: 'X', name: 'X', owner: 0, hidden: false },
          seat: 0,
        },
        true,
      ),
    ).toBeNull();
  });
});

describe('log wording: game end and rematch (ADR-063)', () => {
  it('plain lines after the You / Opp tag', () => {
    expect(plainText({ kind: 'finishingBlow', seat: 0 }, true)).toBe('attempts a finishing blow');
    expect(plainText({ kind: 'objectFinishingBlow', seat: 1 }, false)).toBe(
      'objected finishing blow',
    );
    expect(plainText({ kind: 'admitDefeat', seat: 1 }, false)).toBe('admitted defeat');
    expect(plainText({ kind: 'surrender', seat: 0 }, true)).toBe('surrendered');
    expect(plainText({ kind: 'rematch', seat: 0 }, true)).toBe('Rematch');
  });
});

describe('log wording: live ban (ADR-083)', () => {
  it('the room-made line names the banned seat', () => {
    expect(plainText({ kind: 'banned', seat: 1 }, false)).toBe('was banned');
  });
});
