import type { Action, GameState } from '@drasil/shared';
import { describe, expect, it } from 'vitest';
import {
  describeAction,
  formatLogLine,
} from '../../src/components/features/game/log/describeAction';
import { ctx, play, seq, setupAction } from './helpers';

const booted = () =>
  play([
    setupAction(),
    { type: 'dealStartingHand', seat: 0 },
    { type: 'dealSecurity', seat: 0 },
    { type: 'setBootStage', seat: 0, stage: 3 },
  ]);

function describeOn(state: GameState, action: Action): string | null {
  const next = play([action], state);
  return describeAction(seq(action, 1), state, next, ctx);
}

describe('describeAction (legacy log lines)', () => {
  const s = booted();
  const p = s.players[0];

  it('draw / hatch', () => {
    expect(describeOn(s, { type: 'draw', seat: 0 })).toBe('[FIELD_UPDATE]≔【Draw Card】');
    expect(describeOn(s, { type: 'hatch', seat: 0 })).toBe(
      '[FIELD_UPDATE]≔【Gigimon】﹕Egg-Deck ➟ Breeding',
    );
  });

  it('hand → battle area names the card (face up afterwards)', () => {
    const uid = p.hand[0]!.uid;
    expect(describeOn(s, { type: 'moveCard', seat: 0, uid, to: { kind: 'newStack' } })).toBe(
      '[FIELD_UPDATE]≔【Guilmon】﹕Hand ➟ Battle Area',
    );
  });

  it('hidden cards stay ❔: hand → deck bottom, security → hand', () => {
    expect(
      describeOn(s, {
        type: 'moveCard',
        seat: 0,
        uid: p.hand[0]!.uid,
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      }),
    ).toBe('[FIELD_UPDATE]≔【❔】﹕Hand ➟ Deck Bottom');
    expect(
      describeOn(s, {
        type: 'moveCard',
        seat: 0,
        uid: p.security[0]!.uid,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      }),
    ).toBe('[FIELD_UPDATE]≔【❔】﹕Security Top ➟ Hand');
  });

  it('security drop buttons: SS Top/Bottom with the face', () => {
    expect(
      describeOn(s, {
        type: 'moveCard',
        seat: 0,
        uid: p.hand[0]!.uid,
        to: { kind: 'pile', zone: 'security', position: 'bottom' },
        faceUp: false,
      }),
    ).toBe('[FIELD_UPDATE]≔【❔】﹕Hand ➟ SS Bottom(face down)');
  });

  it('deck utilities', () => {
    expect(describeOn(s, { type: 'revealFromDeck', seat: 0, position: 'top' })).toBe(
      `[FIELD_UPDATE]≔【${p.deck[0]!.cardId === 'D1' ? 'Guilmon' : 'Growlmon'}】﹕Deck ➟ Reveal`,
    );
    expect(describeOn(s, { type: 'revealFromDeck', seat: 0, position: 'bottom' })).toMatch(
      /﹕Deck Bottom ➟ Reveal$/,
    );
    expect(describeOn(s, { type: 'deckTopToSecurity', seat: 0 })).toBe(
      '[FIELD_UPDATE]≔【Top Deck Card】﹕➟ Security Top',
    );
    expect(
      describeOn(s, { type: 'shuffle', seat: 0, zone: 'security', order: [4, 3, 2, 1, 0] }),
    ).toBe('[FIELD_UPDATE]≔【↻ Security Stack】');
  });

  it('memory: old±new from the acting seat', () => {
    const m = play([{ type: 'setMemory', seat: 0, value: 2 }], s);
    expect(describeOn(m, { type: 'setMemory', seat: 0, value: -3 })).toBe(
      '[FIELD_UPDATE]≔【MEMORY】﹕2±-3',
    );
  });

  it('flip logs the new face (#40 fixed)', () => {
    const uid = p.hand[0]!.uid;
    expect(describeOn(s, { type: 'flip', seat: 0, uid })).toBe(
      '[FIELD_UPDATE]≔【Guilmon】 at Hand﹕➟ Face Up',
    );
  });

  it('effect / target highlights, tokens, mulligan', () => {
    const uid = p.hand[0]!.uid;
    expect(describeOn(s, { type: 'addHighlight', seat: 0, cardId: uid, kind: 'effect' })).toBe(
      '[FIELD_UPDATE]≔【Guilmon】 at Hand﹕✨ EFFECT ✨',
    );
    expect(describeOn(s, { type: 'addHighlight', seat: 0, cardId: uid, kind: 'target' })).toMatch(
      /💥 TARGETED 💥$/,
    );
    expect(
      describeOn(s, { type: 'createToken', seat: 0, tokenId: 'BT14-018-Amon-TOKEN', uid: 't1' }),
    ).toMatch(/^\[FIELD_UPDATE\]≔【Spawn .+-Token】$/);
    const pre = play([setupAction(), { type: 'dealStartingHand', seat: 0 }]);
    expect(
      describeOn(pre, {
        type: 'mulligan',
        seat: 0,
        order: Array.from({ length: 20 }, (_, i) => 19 - i),
      }),
    ).toBe('[FIELD_UPDATE]≔【MULLIGAN】✅');
  });

  it('stack moves and links', () => {
    const [a, b] = p.hand;
    const field = play(
      [
        { type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } },
        {
          type: 'moveCard',
          seat: 0,
          uid: b!.uid,
          to: { kind: 'stack', stackId: `s-${a!.uid}`, position: 'top' },
        },
      ],
      s,
    );
    expect(
      describeOn(field, {
        type: 'moveStack',
        seat: 0,
        stackId: `s-${a!.uid}`,
        sliceIndex: 1,
        to: { kind: 'pile', zone: 'trash', position: 'top' },
      }),
    ).toBe('[FIELD_UPDATE]≔【Guilmon +1】﹕Battle Area ➟ Trash');
    expect(describeOn(field, { type: 'training', seat: 0, stackId: `s-${a!.uid}` })).toBe(
      '[FIELD_UPDATE]≔【Guilmon】 at Battle Area﹕➟ Training',
    );
  });

  it('silent actions return null', () => {
    expect(describeOn(s, { type: 'unsuspendAll', seat: 0 })).toBeNull();
    expect(describeOn(s, { type: 'nextPhase', seat: 0 })).toBeNull();
  });
});

describe('formatLogLine', () => {
  it('joins name and detail like the legacy chat log', () => {
    expect(formatLogLine('[FIELD_UPDATE]≔【Guilmon】﹕Hand ➟ Battle Area', true)).toBe(
      '【Guilmon】 Hand ➟ Battle Area',
    );
    expect(formatLogLine('[FIELD_UPDATE]≔【Draw Card】', true)).toBe('【Draw Card】');
  });

  it('memory as old ➟ new, mirrored for the opponent', () => {
    expect(formatLogLine('[FIELD_UPDATE]≔【MEMORY】﹕2±-3', true)).toBe('【MEMORY】 2 ➟ -3');
    expect(formatLogLine('[FIELD_UPDATE]≔【MEMORY】﹕2±-3', false)).toBe('【MEMORY】 -2 ➟ 3');
  });
});
