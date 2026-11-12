import {
  BLANK_TOKEN_ID,
  applyAction,
  createInitialState,
  type Action,
  type GameState,
  type MoveTarget,
  type Seat,
} from '@drasil/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { soundForAction } from '../../src/sound/soundForAction';
import { ctx, play, setupAction } from './helpers';

/** Both seats set up (seat 1 with its own uids), hands and security dealt, seat 0 to move. */
function started(): GameState {
  const s0 = setupAction();
  const s1 = { ...setupAction(), seat: 1 as const, uids: s0.uids.map((_, i) => `v${i}`) };
  return play([
    s0,
    s1,
    { type: 'dealStartingHand', seat: 0 },
    { type: 'dealStartingHand', seat: 1 },
    { type: 'dealSecurity', seat: 0 },
    { type: 'dealSecurity', seat: 1 },
    { type: 'setStartingPlayer', seat: 0, startingPlayer: 0 },
    { type: 'setBootStage', seat: 0, stage: 3 },
  ]);
}

/** Applies `action` to `state` and returns the sound `viewer` hears, plus the next state. */
function hear(state: GameState, action: Action, viewer: Seat = 0) {
  const r = applyAction(state, action, ctx);
  if (r.rejected) throw new Error(`${action.type} rejected: ${r.rejected}`);
  return { sound: soundForAction(state, action, r.state, viewer), next: r.state };
}

/** The sound for the acting seat and for the other seat. */
function both(state: GameState, action: Action) {
  return [
    hear(state, action, action.seat).sound,
    hear(state, action, action.seat === 0 ? 1 : 0).sound,
  ];
}

const handUid = (s: GameState, seat: Seat, i = 0) => s.players[seat].hand[i]!.uid;

/** Plays the first hand card of `seat` into a new battle-area stack; returns state + stack id. */
function withStack(state: GameState, seat: Seat) {
  const next = play(
    [{ type: 'moveCard', seat, uid: handUid(state, seat), to: { kind: 'newStack' } }],
    state,
  );
  return { state: next, stackId: next.players[seat].battleArea.at(-1)!.id };
}

/**
 * `withStack`, then the auto-SICK (divergence #119) cleared: `unsuspendAll` leaves sick stacks
 * suspended (legacy `unsuspendStacks`), so the unsuspend sound needs a stack that is not sick.
 */
function withAwakeStack(state: GameState, seat: Seat) {
  const r = withStack(state, seat);
  const top = r.state.players[seat].battleArea.at(-1)!.cards.at(-1)!;
  return { ...r, state: play([{ type: 'clearModifiers', seat, uid: top.uid }], r.state) };
}

describe('soundForAction', () => {
  let s: GameState;
  beforeEach(() => {
    s = started();
  });

  it('is silent for a no-op (unchanged state)', () => {
    const action: Action = { type: 'setMemory', seat: 0, value: 0 };
    expect(soundForAction(s, action, s, 0)).toBeNull();
  });

  describe('boot', () => {
    it('setup / dealSecurity / setBootStage are silent', () => {
      const init = createInitialState();
      expect(hear(init, setupAction()).sound).toBeNull();
      const set = play([setupAction(), { type: 'dealStartingHand', seat: 0 }]);
      expect(hear(set, { type: 'dealSecurity', seat: 0 }).sound).toBeNull();
      expect(hear(set, { type: 'setBootStage', seat: 0, stage: 2 }).sound).toBeNull();
    });

    it('dealStartingHand / mulligan: draw sound for the own seat only', () => {
      const set = play([setupAction()]);
      expect(hear(set, { type: 'dealStartingHand', seat: 0 }, 0).sound).toBe('draw-card');
      expect(hear(set, { type: 'dealStartingHand', seat: 0 }, 1).sound).toBeNull();
      const dealt = play([{ type: 'dealStartingHand', seat: 0 }], set);
      const n = dealt.players[0].hand.length + dealt.players[0].deck.length;
      const mulligan: Action = {
        type: 'mulligan',
        seat: 0,
        order: Array.from({ length: n }, (_, i) => n - 1 - i),
      };
      expect(hear(dealt, mulligan, 0).sound).toBe('draw-card');
      expect(hear(dealt, mulligan, 1).sound).toBeNull();
    });

    it('setStartingPlayer: coin flip for both', () => {
      const set = play([setupAction()]);
      expect(both(set, { type: 'setStartingPlayer', seat: 0, startingPlayer: 1 })).toEqual([
        'coin-flip',
        'coin-flip',
      ]);
    });
  });

  describe('piles', () => {
    it('draw → draw-card for both', () => {
      expect(both(s, { type: 'draw', seat: 0 })).toEqual(['draw-card', 'draw-card']);
    });
    it('hatch → draw-card own, place-card for the other side (#89)', () => {
      expect(both(s, { type: 'hatch', seat: 0 })).toEqual(['draw-card', 'place-card']);
    });
    it('shuffle (deck / security / egg deck) → shuffle-deck for both', () => {
      for (const zone of ['deck', 'security', 'eggDeck'] as const) {
        const n = s.players[0][zone].length;
        const order = Array.from({ length: n }, (_, i) => n - 1 - i);
        expect(both(s, { type: 'shuffle', seat: 0, zone, order })).toEqual([
          'shuffle-deck',
          'shuffle-deck',
        ]);
      }
    });
    it('revealFromDeck → reveal-card for both', () => {
      expect(both(s, { type: 'revealFromDeck', seat: 0, position: 'top' })).toEqual([
        'reveal-card',
        'reveal-card',
      ]);
    });
    it('deckTopToTrash → trash-card for both', () => {
      expect(both(s, { type: 'deckTopToTrash', seat: 0 })).toEqual(['trash-card', 'trash-card']);
    });
    it('deckTopToSecurity → unsuspend for both', () => {
      expect(both(s, { type: 'deckTopToSecurity', seat: 0 })).toEqual(['unsuspend', 'unsuspend']);
    });
    it('securityTopToReveal → security-reveal for both', () => {
      expect(both(s, { type: 'securityTopToReveal', seat: 0 })).toEqual([
        'security-reveal',
        'security-reveal',
      ]);
    });
  });

  describe('moveCard / moveStack / detachLinked by target', () => {
    const move = (uid: string, to: MoveTarget): Action => ({
      type: 'moveCard',
      seat: 0,
      uid,
      to,
    });

    it('to the field (new stack, onto / under a stack, breeding) → place-card on both sides (#89)', () => {
      expect(both(s, move(handUid(s, 0), { kind: 'newStack' }))).toEqual([
        'place-card',
        'place-card',
      ]);
      const { state, stackId } = withStack(s, 0);
      for (const position of ['top', 'bottom'] as const) {
        expect(both(state, move(handUid(state, 0), { kind: 'stack', stackId, position }))).toEqual([
          'place-card',
          'place-card',
        ]);
      }
      expect(both(s, move(handUid(s, 0), { kind: 'breeding' }))).toEqual([
        'place-card',
        'place-card',
      ]);
    });

    it('to the trash → trash-card for both', () => {
      expect(
        both(s, move(handUid(s, 0), { kind: 'pile', zone: 'trash', position: 'top' })),
      ).toEqual(['trash-card', 'trash-card']);
    });

    it('to the hand: card-to-hand locally only; from security → card-to-hand for both', () => {
      const { state, stackId } = withStack(s, 0);
      const top = state.players[0].battleArea.find((x) => x.id === stackId)!.cards[0]!.uid;
      expect(both(state, move(top, { kind: 'pile', zone: 'hand', position: 'top' }))).toEqual([
        'card-to-hand',
        null,
      ]);
      // Hand reordering also played it (legacy handleDropToHand).
      expect(
        both(s, move(handUid(s, 0), { kind: 'pile', zone: 'hand', position: 'bottom', index: 3 })),
      ).toEqual(['card-to-hand', null]);
      const sec = s.players[0].security[0]!.uid;
      expect(both(s, move(sec, { kind: 'pile', zone: 'hand', position: 'top' }))).toEqual([
        'card-to-hand',
        'card-to-hand',
      ]);
    });

    it('to deck / egg deck → place-card locally only', () => {
      for (const zone of ['deck', 'eggDeck'] as const) {
        expect(both(s, move(handUid(s, 0), { kind: 'pile', zone, position: 'bottom' }))).toEqual([
          'place-card',
          null,
        ]);
      }
    });

    it('to security → silent', () => {
      expect(
        both(s, move(handUid(s, 0), { kind: 'pile', zone: 'security', position: 'top' })),
      ).toEqual([null, null]);
    });

    it('to the reveal area → place-card on both sides (#89)', () => {
      expect(
        both(s, move(handUid(s, 0), { kind: 'pile', zone: 'reveal', position: 'top' })),
      ).toEqual(['place-card', 'place-card']);
    });

    it('moveStack uses the same target rules', () => {
      const { state, stackId } = withStack(s, 0);
      const stack = (to: MoveTarget): Action => ({
        type: 'moveStack',
        seat: 0,
        stackId,
        sliceIndex: 0,
        to,
      });
      expect(both(state, stack({ kind: 'pile', zone: 'trash', position: 'top' }))).toEqual([
        'trash-card',
        'trash-card',
      ]);
      expect(both(state, stack({ kind: 'breeding' }))).toEqual(['place-card', 'place-card']);
    });

    it('attachLinked / detachLinked', () => {
      const { state, stackId } = withStack(s, 0);
      const app = state.players[0].deck.find((c) => c.cardId === 'APP')!.uid;
      // Bring the appmon to hand first (a plain move from deck to hand).
      const inHand = play([move(app, { kind: 'pile', zone: 'hand', position: 'top' })], state);
      const attach: Action = { type: 'attachLinked', seat: 0, uid: app, stackId };
      expect(both(inHand, attach)).toEqual(['place-card', 'place-card']);
      const linked = play([attach], inHand);
      expect(
        both(linked, {
          type: 'detachLinked',
          seat: 0,
          uid: app,
          to: { kind: 'pile', zone: 'trash', position: 'top' },
        }),
      ).toEqual(['trash-card', 'trash-card']);
    });
  });

  describe('choose mode batches (ADR-052): one sound per batch', () => {
    const trash: MoveTarget = { kind: 'pile', zone: 'trash', position: 'top' };
    const hand: MoveTarget = { kind: 'pile', zone: 'hand', position: 'top' };
    it('moveCards to the trash → trash-card once, for both', () => {
      const uids = [handUid(s, 0, 0), handUid(s, 0, 1), handUid(s, 0, 2)];
      expect(both(s, { type: 'moveCards', seat: 0, uids, to: trash })).toEqual([
        'trash-card',
        'trash-card',
      ]);
    });
    it('moveCards trash → hand: card-to-hand for the actor, silent for the other seat', () => {
      const uids = [handUid(s, 0, 0), handUid(s, 0, 1)];
      const t = hear(s, { type: 'moveCards', seat: 0, uids, to: trash }).next;
      expect(both(t, { type: 'moveCards', seat: 0, uids, to: hand })).toEqual([
        'card-to-hand',
        null,
      ]);
    });
    it('moveCards into the battle area → place-card on both sides (#89)', () => {
      const uids = [handUid(s, 0, 0), handUid(s, 0, 1)];
      expect(both(s, { type: 'moveCards', seat: 0, uids, to: { kind: 'newStack' } })).toEqual([
        'place-card',
        'place-card',
      ]);
    });
    it('flipCards: silent like single flips outside security', () => {
      const { state, stackId } = withStack(s, 0);
      const top = state.players[0].battleArea.find((x) => x.id === stackId)!.cards[0]!.uid;
      expect(both(state, { type: 'flipCards', seat: 0, uids: [top] })).toEqual([null, null]);
    });
    it('flipCards turning face-down security cards up: silent (human 2026-11-11)', () => {
      const sec = s.players[0].security.slice(0, 2).map((c) => c.uid);
      expect(both(s, { type: 'flipCards', seat: 0, uids: sec })).toEqual([null, null]);
    });
  });

  describe('stacks, tokens, modifiers', () => {
    it('toggleSuspend → suspend, then unsuspend, for both', () => {
      const { state, stackId } = withStack(s, 0);
      const { next } = hear(state, { type: 'toggleSuspend', seat: 0, stackId });
      expect(both(state, { type: 'toggleSuspend', seat: 0, stackId })).toEqual([
        'suspend',
        'suspend',
      ]);
      expect(both(next, { type: 'toggleSuspend', seat: 0, stackId })).toEqual([
        'unsuspend',
        'unsuspend',
      ]);
    });

    it('unsuspendAll → unsuspend locally only', () => {
      const { state, stackId } = withAwakeStack(s, 0);
      const suspended = play([{ type: 'toggleSuspend', seat: 0, stackId }], state);
      expect(both(suspended, { type: 'unsuspendAll', seat: 0 })).toEqual(['unsuspend', null]);
    });

    it('setModifiers / clearModifiers → modify-card locally only', () => {
      const { state, stackId } = withStack(s, 0);
      const uid = state.players[0].battleArea.find((x) => x.id === stackId)!.cards[0]!.uid;
      const set: Action = {
        type: 'setModifiers',
        seat: 0,
        uid,
        modifiers: { plusDp: 1000, plusSecurityAttacks: 0, keywords: [], colors: ['Red'] },
      };
      expect(both(state, set)).toEqual(['modify-card', null]);
      expect(both(play([set], state), { type: 'clearModifiers', seat: 0, uid })).toEqual([
        'modify-card',
        null,
      ]);
    });

    it('modifyBattleArea → one modify-card locally only (divergence #78)', () => {
      const { state } = withStack(withStack(s, 0).state, 0);
      const action: Action = {
        type: 'modifyBattleArea',
        seat: 0,
        plusDp: 1000,
        plusSecurityAttacks: 0,
        markers: { SICK: true },
      };
      expect(both(state, action)).toEqual(['modify-card', null]);
      expect(both(play([action], state), { type: 'clearBattleAreaModifiers', seat: 0 })).toEqual([
        'modify-card',
        null,
      ]);
    });

    it('createToken → place-card on both sides (#89)', () => {
      expect(
        both(s, { type: 'createToken', seat: 0, tokenId: BLANK_TOKEN_ID, uid: 'tok' }),
      ).toEqual(['place-card', 'place-card']);
    });

    it('flip (outside security) and training are silent', () => {
      const { state, stackId } = withStack(s, 0);
      expect(both(s, { type: 'flip', seat: 0, uid: handUid(s, 0) })).toEqual([null, null]);
      expect(both(state, { type: 'training', seat: 0, stackId })).toEqual([null, null]);
    });
  });

  describe('gauges', () => {
    it("setMemory → memory-plus / memory-minus from each viewer's side", () => {
      // seat 0 gains: plus for seat 0, minus for seat 1
      expect(both(s, { type: 'setMemory', seat: 0, value: 3 })).toEqual([
        'memory-plus',
        'memory-minus',
      ]);
      // seat 0 spends: minus for seat 0, plus for seat 1
      expect(both(s, { type: 'setMemory', seat: 0, value: -2 })).toEqual([
        'memory-minus',
        'memory-plus',
      ]);
      // seat 1 acts (its own perspective): gaining 4 is plus for seat 1, minus for seat 0
      expect(both(s, { type: 'setMemory', seat: 1, value: 4 })).toEqual([
        'memory-plus',
        'memory-minus',
      ]);
      expect(hear(s, { type: 'setMemory', seat: 1, value: 4 }, 0).sound).toBe('memory-minus');
      // seat 1 hands memory over (its value negative): plus for seat 0
      const at = play([{ type: 'setMemory', seat: 0, value: 2 }], s);
      expect(hear(at, { type: 'setMemory', seat: 1, value: -5 }, 0).sound).toBe('memory-plus');
      expect(hear(at, { type: 'setMemory', seat: 1, value: -5 }, 1).sound).toBe('memory-minus');
      // across zero, downwards for seat 0
      expect(hear(at, { type: 'setMemory', seat: 0, value: -1 }, 0).sound).toBe('memory-minus');
    });

    it('phase and pass actions never change memory: their own sounds only', () => {
      const main = play(
        [
          { type: 'nextPhase', seat: 0 },
          { type: 'setMemory', seat: 0, value: -1 },
        ],
        s,
      );
      const r = applyAction(main, { type: 'nextPhase', seat: 0 }, ctx);
      expect(r.state.memory).toBe(main.memory);
      expect(both(main, { type: 'nextPhase', seat: 0 })).toEqual(['pass-turn', 'pass-turn']);
    });

    it('nextPhase → next-phase, from MAIN → pass-turn, for both', () => {
      expect(s.phase).toBe('BREEDING');
      expect(both(s, { type: 'nextPhase', seat: 0 })).toEqual(['next-phase', 'next-phase']);
      const main = play(
        [
          { type: 'nextPhase', seat: 0 },
          { type: 'setMemory', seat: 0, value: -1 },
        ],
        s,
      );
      expect(main.phase).toBe('MAIN');
      expect(both(main, { type: 'nextPhase', seat: 0 })).toEqual(['pass-turn', 'pass-turn']);
    });

    it('passTurn (#126) → pass-turn for both, also when it hands the opponent 3 memory', () => {
      expect(s.phase).toBe('BREEDING');
      expect(both(s, { type: 'passTurn', seat: 0 })).toEqual(['pass-turn', 'pass-turn']);
      expect(hear(s, { type: 'passTurn', seat: 0 }).next.memory).toBe(-3);
    });

    it('setAttackPhase → next-attack-phase locally only', () => {
      expect(both(s, { type: 'setAttackPhase', seat: 0, step: 'WHEN_ATTACKING' })).toEqual([
        'next-attack-phase',
        null,
      ]);
    });
  });

  describe('indicators and highlights', () => {
    it('addIndicator → attack / effect-attack for both', () => {
      const { state, stackId } = withStack(s, 0);
      const from = state.players[0].battleArea.find((x) => x.id === stackId)!.cards[0]!.uid;
      const to = state.players[1].hand[0]!.uid;
      expect(
        both(state, {
          type: 'addIndicator',
          seat: 0,
          id: 'i1',
          fromCardId: from,
          toCardId: to,
          kind: 'attack',
        }),
      ).toEqual(['attack', 'attack']);
      expect(
        both(state, {
          type: 'addIndicator',
          seat: 0,
          id: 'i2',
          fromCardId: from,
          toCardId: to,
          kind: 'effect',
        }),
      ).toEqual(['effect-attack', 'effect-attack']);
    });

    it('addHighlight target ("Target Card", dialogs only, #77) → effect-target for both', () => {
      const uid = handUid(s, 0);
      expect(both(s, { type: 'addHighlight', seat: 0, cardId: uid, kind: 'target' })).toEqual([
        'effect-target',
        'effect-target',
      ]);
    });

    it('addHighlight effect → activate-effect locally only; clears are silent', () => {
      const uid = handUid(s, 0);
      const add: Action = { type: 'addHighlight', seat: 0, cardId: uid, kind: 'effect' };
      expect(both(s, add)).toEqual(['activate-effect', null]);
      const lit = play([add], s);
      expect(both(lit, { type: 'clearHighlight', seat: 0, cardId: uid })).toEqual([null, null]);
      const { state, stackId } = withStack(s, 0);
      const from = state.players[0].battleArea.find((x) => x.id === stackId)!.cards[0]!.uid;
      const aimed = play(
        [
          {
            type: 'addIndicator',
            seat: 0,
            id: 'i1',
            fromCardId: from,
            toCardId: from,
            kind: 'attack',
          },
        ],
        state,
      );
      expect(both(aimed, { type: 'clearIndicator', seat: 0, id: 'i1' })).toEqual([null, null]);
      expect(both(aimed, { type: 'clearIndicators', seat: 0 })).toEqual([null, null]);
    });
  });

  describe('human rules 2026-10-29 (every route)', () => {
    const move = (uid: string, to: MoveTarget): Action => ({ type: 'moveCard', seat: 0, uid, to });
    const trash: MoveTarget = { kind: 'pile', zone: 'trash', position: 'top' };
    const hand: MoveTarget = { kind: 'pile', zone: 'hand', position: 'top' };

    it('1: revealing a security card → security-reveal (menu, move); a flip is silent', () => {
      const sec = s.players[0].security[0]!.uid;
      expect(both(s, { type: 'securityTopToReveal', seat: 0 })).toEqual([
        'security-reveal',
        'security-reveal',
      ]);
      expect(both(s, move(sec, { kind: 'pile', zone: 'reveal', position: 'top' }))).toEqual([
        'security-reveal',
        'security-reveal',
      ]);
      expect(s.players[0].security[0]!.faceUp).toBe(false);
      // Turning it face up in security is no reveal (human 2026-11-11).
      expect(both(s, { type: 'flip', seat: 0, uid: sec })).toEqual([null, null]);
      // Turning it face down again reveals nothing.
      const up = play([{ type: 'flip', seat: 0, uid: sec }], s);
      expect(both(up, { type: 'flip', seat: 0, uid: sec })).toEqual([null, null]);
    });

    it('2: anything into the trash → trash-card (hand, security, stack slice, mill, linked)', () => {
      const { state, stackId } = withStack(s, 0);
      expect(both(s, move(handUid(s, 0), trash))[0]).toBe('trash-card');
      expect(both(s, move(s.players[0].security[0]!.uid, trash))).toEqual([
        'trash-card',
        'trash-card',
      ]);
      expect(
        both(state, { type: 'moveStack', seat: 0, stackId, sliceIndex: 0, to: trash }),
      ).toEqual(['trash-card', 'trash-card']);
      expect(both(s, { type: 'deckTopToTrash', seat: 0 })).toEqual(['trash-card', 'trash-card']);
      const reveal = play([{ type: 'revealFromDeck', seat: 0, position: 'top' }], s);
      expect(both(reveal, move(reveal.players[0].reveal[0]!.uid, trash))[0]).toBe('trash-card');
    });

    it('3: suspend → suspend, unsuspend (single and all) → unsuspend', () => {
      const { state, stackId } = withAwakeStack(s, 0);
      const tapped = play([{ type: 'toggleSuspend', seat: 0, stackId }], state);
      expect(hear(state, { type: 'toggleSuspend', seat: 0, stackId }).sound).toBe('suspend');
      expect(hear(tapped, { type: 'toggleSuspend', seat: 0, stackId }).sound).toBe('unsuspend');
      expect(hear(tapped, { type: 'unsuspendAll', seat: 0 }).sound).toBe('unsuspend');
    });

    it('4: every modifier change → modify-card (set, change, clear)', () => {
      const uid = handUid(s, 0);
      const mods = (plusDp: number, keywords: string[]) => ({
        type: 'setModifiers' as const,
        seat: 0 as const,
        uid,
        modifiers: { plusDp, plusSecurityAttacks: 0, keywords, colors: ['Red'] },
      });
      const placed = withStack(s, 0).state;
      const top = placed.players[0].battleArea.at(-1)!.cards[0]!.uid;
      const set = { ...mods(1000, []), uid: top };
      expect(hear(placed, set).sound).toBe('modify-card');
      const once = play([set], placed);
      expect(hear(once, { ...mods(2000, ['SICK']), uid: top }).sound).toBe('modify-card');
      expect(hear(once, { type: 'clearModifiers', seat: 0, uid: top }).sound).toBe('modify-card');
    });

    it('5: anything into a hand → card-to-hand, only the draw action draws', () => {
      const { state, stackId } = withStack(s, 0);
      const top = state.players[0].battleArea.find((x) => x.id === stackId)!.cards[0]!.uid;
      expect(hear(s, { type: 'draw', seat: 0 }).sound).toBe('draw-card');
      expect(hear(s, move(s.players[0].deck[0]!.uid, hand)).sound).toBe('card-to-hand');
      expect(hear(s, move(s.players[0].security[0]!.uid, hand)).sound).toBe('card-to-hand');
      expect(hear(state, move(top, hand)).sound).toBe('card-to-hand');
      expect(
        hear(state, { type: 'moveStack', seat: 0, stackId, sliceIndex: 0, to: hand }).sound,
      ).toBe('card-to-hand');
      const trashed = play([move(handUid(s, 0), trash)], s);
      expect(hear(trashed, move(trashed.players[0].trash.at(-1)!.uid, hand)).sound).toBe(
        'card-to-hand',
      );
    });
  });
});

describe('soundForAction: game end and rematch (ADR-063)', () => {
  it('the end actions are silent; the rematch reset plays the rematch sound for everyone', () => {
    const s = started();
    for (const type of [
      'finishingBlow',
      'objectFinishingBlow',
      'admitDefeat',
      'surrender',
    ] as const)
      expect(both(s, { type, seat: 0 })).toEqual([null, null]);
    expect(both(s, { type: 'resetGame', seat: 1 })).toEqual(['rematch', 'rematch']);
  });
});
