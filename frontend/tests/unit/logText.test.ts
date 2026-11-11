import { describe, expect, it } from 'vitest';
import {
  fromLabel,
  modifierValues,
  plainText,
  toLabel,
} from '../../src/components/features/game/log/logText';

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

describe('log wording: full visible log (ADR-084)', () => {
  it('plain lines of the newly logged actions', () => {
    expect(plainText({ kind: 'deckReady', main: 50, egg: 5, seat: 0 }, true)).toBe(
      'Deck Ready (50 Cards, 5 Eggs)',
    );
    expect(plainText({ kind: 'startingHand', count: 5, seat: 0 }, true)).toBe(
      'Starting Hand (5 Cards)',
    );
    expect(plainText({ kind: 'securitySet', count: 5, seat: 1 }, false)).toBe(
      'Security Set (5 Cards)',
    );
    expect(plainText({ kind: 'bootStage', stage: 2, seat: 0 }, true)).toBe('Mulligan Phase');
    expect(plainText({ kind: 'bootStage', stage: 3, seat: 0 }, true)).toBe('Game Start');
    expect(plainText({ kind: 'startingPlayer', seat: 1 }, false)).toBe('Starting Player');
    expect(plainText({ kind: 'unsuspendAll', count: 2, seat: 0 }, true)).toBe(
      'Unsuspend All (2 Stacks)',
    );
    expect(plainText({ kind: 'unsuspendAll', count: 1, seat: 0 }, true)).toBe(
      'Unsuspend All (1 Stack)',
    );
    expect(plainText({ kind: 'phase', phase: 'BREEDING', turnPassed: false, seat: 0 }, true)).toBe(
      'Phase ➟ Breeding',
    );
    expect(plainText({ kind: 'phase', phase: 'UNSUSPEND', turnPassed: true, seat: 0 }, true)).toBe(
      'Pass Turn',
    );
    expect(plainText({ kind: 'attackPhase', step: 'WHEN_ATTACKING', seat: 1 }, false)).toBe(
      'Attack Phase ➟ WHEN ATTACKING',
    );
    expect(plainText({ kind: 'attackPhase', step: null, seat: 1 }, false)).toBe('Attack Phase End');
    expect(plainText({ kind: 'clearIndicators', count: 3, seat: 0 }, true)).toBe('Clear Arrows');
  });

  it('a card line has no plain text; its modifier values read like the modifier dialog', () => {
    const card = { uid: 'u', cardId: 'X', name: 'X', owner: 0 as const, hidden: false };
    expect(
      plainText(
        { kind: 'suspend', card, at: { zone: 'battleArea' }, suspended: true, seat: 0 },
        true,
      ),
    ).toBeNull();
    const modify = {
      kind: 'modify' as const,
      card,
      at: { zone: 'battleArea' as const },
      plusDp: -1000,
      plusSecurityAttacks: 1,
      keywords: ['TAUNT', 'Blocker'],
      seat: 0 as const,
    };
    expect(modifierValues(modify)).toBe('DP -1000, Security Attack +1, Taunt 💢, Blocker');
    expect(modifierValues({ ...modify, plusDp: 0, plusSecurityAttacks: 0, keywords: [] })).toBe(
      'none',
    );
    expect(modifierValues({ ...modify, colors: ['Red', 'Yellow'] })).toContain(
      'Colors Red / Yellow',
    );
  });
});
