/**
 * The game reducer (handbook G1): `applyAction(state, action, ctx)`. Pure: no I/O, no clock, no
 * randomness. A failed precondition returns the unchanged state plus a `rejected` reason; the room then
 * drops the action. Seat authority (who may act on which seat) is the server's job; the reducer only
 * ever touches the acting seat's zones.
 */
import type { Action, MoveTarget } from '../types/actions';
import type { CardInstance, GameState, Highlight, Phase, PlayerState, Seat } from '../types/state';
import {
  MARKER_KEYWORDS,
  addModifiers,
  battleAreaClearTargets,
  battleAreaModifierTargets,
  defaultModifiers,
  gainsRush,
  validateModifiers,
  withoutSickMarker,
} from '../automations/modifiers';
import { clearSickStacks, makeStackId, unsuspendStacks } from '../automations/stacks';
import { printedColors, resolveCard, tokenLookup, type ReducerContext } from './context';
import { createInitialState } from './initialState';
import {
  cardWith,
  findCard,
  findStack,
  moveOne,
  removeCard,
  replaceStack,
  type PlaceResult,
} from './zones';

export interface ApplyResult {
  state: GameState;
  /** Set when a precondition failed; `state` is then the input state (same reference). */
  rejected?: string;
}

/**
 * A card may be attached sideways to a stack (legacy link fields) when it has a link effect
 * (human 2026-11-06: every card with a link effect, not only appmon stages).
 */
export function isLinkableCard(card: { linkEffect: string | null } | null | undefined): boolean {
  return !!card?.linkEffect?.trim();
}

export const MEMORY_MIN = -10;
export const MEMORY_MAX = 10;
export const STARTING_HAND_SIZE = 5;
export const SECURITY_SIZE = 5;

const NEXT_PHASE: Record<Phase, Phase> = {
  UNSUSPEND: 'DRAW',
  DRAW: 'BREEDING',
  BREEDING: 'MAIN',
  MAIN: 'UNSUSPEND',
};

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

const reject = (state: GameState, reason: string): ApplyResult => ({ state, rejected: reason });

/** Replace one seat's PlayerState; the other seat keeps its identity. */
function withPlayer(state: GameState, seat: Seat, player: PlayerState): GameState {
  if (state.players[seat] === player) return state;
  const players: [PlayerState, PlayerState] =
    seat === 0 ? [player, state.players[1]] : [state.players[0], player];
  return { ...state, players };
}

/** Memory the opponent gets when PASS TURN finds the memory not yet on its side (#126). */
export const PASS_TURN_MEMORY = 3;

/**
 * Turn handover (passing from MAIN, PASS TURN): the other seat's UNSUSPEND, no attack phase; the
 * ending seat's SICK markers go (human 2026-11-11, divergence #119).
 */
function handOver(state: GameState, seat: Seat): GameState {
  const handedOver = withPlayer(state, seat, clearSickStacks(state.players[seat]));
  return { ...handedOver, phase: 'UNSUSPEND', turn: other(seat), attackPhase: null };
}

/** Memory as seen by `seat` (the gauge is stored from seat 0's perspective). */
export const memoryOf = (state: GameState, seat: Seat): number =>
  seat === 0 ? state.memory : 0 - state.memory;

function isPermutation(order: number[], length: number): boolean {
  if (order.length !== length) return false;
  const seen = new Set<number>();
  for (const i of order) {
    if (!Number.isInteger(i) || i < 0 || i >= length || seen.has(i)) return false;
    seen.add(i);
  }
  return true;
}

const permute = <T>(items: T[], order: number[]): T[] => order.map((i) => items[i]!);

function newCard(
  ctx: ReducerContext,
  uid: string,
  cardId: string,
  owner: Seat,
  faceUp: boolean,
): CardInstance {
  return { uid, cardId, faceUp, owner, modifiers: defaultModifiers(printedColors(ctx, cardId)) };
}

/** Take up to `count` cards from the top of the deck, face down. */
function dealFromDeck(
  p: PlayerState,
  count: number,
): { taken: CardInstance[]; deck: CardInstance[] } {
  const taken = p.deck.slice(0, count).map((c) => (c.faceUp ? { ...c, faceUp: false } : c));
  return { taken, deck: p.deck.slice(count) };
}

/** Run a single-card move on the acting seat and fold it into the state. */
function move(
  state: GameState,
  seat: Seat,
  uid: string,
  to: MoveTarget,
  faceUp: boolean | undefined,
  ctx: ReducerContext,
): ApplyResult {
  const r = moveOne(state.players[seat], uid, to, faceUp, ctx);
  if ('rejected' in r) return reject(state, r.rejected);
  return { state: withPlayer(state, seat, r.player) };
}

/**
 * A lone stack card with linked cards (human 2026-10-26, divergence #65): a plain card move takes
 * the linked cards along. Into the battle area (a new stack, or onto / under a battle-area stack)
 * it is the whole-stack move (`moveStack` sliceIndex 0: the linked cards stay with the card, or
 * are appended to the target stack's `linked`). Anywhere else (piles, the breeding area) the card
 * moves as usual and the linked cards go to the owner's trash in order (trash rules: face up,
 * modifiers reset). Null when the rule does not apply (not such a card, or its own stack).
 */
function moveLoneWithLinked(
  state: GameState,
  action: Extract<Action, { type: 'moveCard' }>,
  ctx: ReducerContext,
): ApplyResult | null {
  const { seat, uid, to, faceUp } = action;
  const me = state.players[seat];
  const found = findCard(me, uid);
  if (!found || !('linked' in found) || found.linked) return null;
  const hit = findStack(me, found.stackId);
  if (!hit || hit.stack.cards.length !== 1 || hit.stack.linked.length === 0) return null;
  if (
    (to.kind === 'stack' && to.stackId === hit.stack.id) ||
    (to.kind === 'breeding' && hit.zone === 'breedingArea')
  )
    return null;
  const intoBattle =
    to.kind === 'newStack' ||
    (to.kind === 'stack' && findStack(me, to.stackId)?.zone === 'battleArea');
  if (intoBattle)
    return applyAction(
      state,
      {
        type: 'moveStack',
        seat,
        stackId: hit.stack.id,
        sliceIndex: 0,
        to,
        ...(faceUp === undefined ? {} : { faceUp }),
      },
      ctx,
    );
  const r = moveOne(me, uid, to, faceUp, ctx);
  if ('rejected' in r) return reject(state, r.rejected);
  let player = r.player;
  for (const linkedCard of hit.stack.linked) {
    const t = moveOne(
      player,
      linkedCard.uid,
      { kind: 'pile', zone: 'trash', position: 'top' },
      undefined,
      ctx,
    );
    if ('rejected' in t) return reject(state, t.rejected);
    player = t.player;
  }
  return { state: withPlayer(state, seat, player) };
}

export function applyAction(state: GameState, action: Action, ctx: ReducerContext): ApplyResult {
  const seat = action.seat;
  const me = state.players[seat];

  switch (action.type) {
    // ------------------------------------------------------------------ setup
    case 'setup': {
      const { deck, egg, uids, deckOrder, eggOrder } = action;
      if (uids.length !== deck.length + egg.length) return reject(state, 'uid-count-mismatch');
      if (new Set(uids).size !== uids.length) return reject(state, 'duplicate-uid');
      if (!isPermutation(deckOrder, deck.length) || !isPermutation(eggOrder, egg.length))
        return reject(state, 'bad-order');
      const built = deck.map((id, i) => newCard(ctx, uids[i]!, id, seat, false));
      const builtEgg = egg.map((id, i) => newCard(ctx, uids[deck.length + i]!, id, seat, false));
      const player: PlayerState = {
        hand: [],
        deck: permute(built, deckOrder),
        eggDeck: permute(builtEgg, eggOrder),
        security: [],
        trash: [],
        reveal: [],
        breedingArea: null,
        battleArea: [],
      };
      return { state: withPlayer(state, seat, player) };
    }

    case 'dealStartingHand': {
      if (me.deck.length === 0) return reject(state, 'empty-deck');
      const { taken, deck } = dealFromDeck(me, STARTING_HAND_SIZE);
      return { state: withPlayer(state, seat, { ...me, hand: [...me.hand, ...taken], deck }) };
    }

    case 'mulligan': {
      // Legacy `redistributeCardsAfterMulligan`: original hand + deck reshuffled, 5 dealt again.
      const pool = [...me.hand, ...me.deck];
      if (!isPermutation(action.order, pool.length)) return reject(state, 'bad-order');
      const shuffled = permute(pool, action.order).map((c) =>
        c.faceUp ? { ...c, faceUp: false } : c,
      );
      const player = {
        ...me,
        hand: shuffled.slice(0, STARTING_HAND_SIZE),
        deck: shuffled.slice(STARTING_HAND_SIZE),
      };
      return { state: withPlayer(state, seat, player) };
    }

    case 'dealSecurity': {
      if (me.deck.length === 0) return reject(state, 'empty-deck');
      const { taken, deck } = dealFromDeck(me, SECURITY_SIZE);
      return {
        state: withPlayer(state, seat, { ...me, security: [...taken, ...me.security], deck }),
      };
    }

    case 'setBootStage': {
      if (![0, 1, 2, 3].includes(action.stage)) return reject(state, 'bad-boot-stage');
      return { state: { ...state, bootStage: action.stage } };
    }

    case 'setStartingPlayer': {
      // Legacy [STARTING_PLAYER]: turn goes to the starting player, boot stage SHOW_STARTING_PLAYER.
      const s = action.startingPlayer;
      if (s !== 0 && s !== 1) return reject(state, 'bad-seat');
      return { state: { ...state, startingPlayer: s, turn: s, bootStage: 1 } };
    }

    // ------------------------------------------------------------------ piles
    case 'draw': {
      const count = action.count ?? 1;
      if (!Number.isInteger(count) || count < 1) return reject(state, 'bad-count');
      // Approved divergence: an empty deck is a no-op (legacy crashed on `myDeckField[0].id`).
      if (me.deck.length === 0) return reject(state, 'empty-deck');
      let player = me;
      for (let i = 0; i < count && player.deck.length > 0; i++) {
        const r = moveOne(
          player,
          player.deck[0]!.uid,
          { kind: 'pile', zone: 'hand', position: 'top' },
          undefined,
          ctx,
        );
        if ('rejected' in r) return reject(state, r.rejected);
        player = r.player;
      }
      return { state: withPlayer(state, seat, player) };
    }

    case 'hatch': {
      const egg = me.eggDeck[0];
      if (!egg) return reject(state, 'empty-egg-deck');
      return move(state, seat, egg.uid, { kind: 'breeding' }, undefined, ctx);
    }

    case 'shuffle': {
      const pile = me[action.zone];
      if (!isPermutation(action.order, pile.length)) return reject(state, 'bad-order');
      return {
        state: withPlayer(state, seat, { ...me, [action.zone]: permute(pile, action.order) }),
      };
    }

    case 'revealFromDeck': {
      // Legacy reveal button: disabled while the opponent's reveal area is not empty.
      if (state.players[other(seat)].reveal.length > 0) return reject(state, 'opponent-revealing');
      const card = action.position === 'top' ? me.deck[0] : me.deck.at(-1);
      if (!card) return reject(state, 'empty-deck');
      return move(
        state,
        seat,
        card.uid,
        { kind: 'pile', zone: 'reveal', position: 'top' },
        undefined,
        ctx,
      );
    }

    case 'deckTopToTrash': {
      const card = me.deck[0];
      if (!card) return reject(state, 'empty-deck');
      return move(
        state,
        seat,
        card.uid,
        { kind: 'pile', zone: 'trash', position: 'top' },
        undefined,
        ctx,
      );
    }

    case 'deckTopToSecurity': {
      const card = me.deck[0];
      if (!card) return reject(state, 'empty-deck');
      return move(
        state,
        seat,
        card.uid,
        { kind: 'pile', zone: 'security', position: 'top' },
        false,
        ctx,
      );
    }

    case 'securityTopToReveal': {
      const card = me.security[0];
      if (!card) return reject(state, 'empty-security');
      return move(
        state,
        seat,
        card.uid,
        { kind: 'pile', zone: 'reveal', position: 'top' },
        undefined,
        ctx,
      );
    }

    // ------------------------------------------------------------------ cards and stacks
    case 'moveCard':
      return (
        moveLoneWithLinked(state, action, ctx) ??
        move(state, seat, action.uid, action.to, action.faceUp, ctx)
      );

    case 'moveCards': {
      // Choose mode (ADR-052): exactly the single moves in sequence, all or nothing.
      const { uids, to, faceUp } = action;
      if (uids.length === 0) return reject(state, 'no-cards');
      if (new Set(uids).size !== uids.length) return reject(state, 'duplicate-uid');
      let next = state;
      for (const uid of uids) {
        const r = applyAction(
          next,
          { type: 'moveCard', seat, uid, to, ...(faceUp === undefined ? {} : { faceUp }) },
          ctx,
        );
        if (r.rejected) return reject(state, r.rejected);
        next = r.state;
      }
      return { state: next };
    }

    case 'moveStack': {
      const hit = findStack(me, action.stackId);
      if (!hit) return reject(state, 'unknown-stack');
      const { stack, zone } = hit;
      const { sliceIndex, to } = action;
      if (!Number.isInteger(sliceIndex) || sliceIndex < 0 || sliceIndex >= stack.cards.length)
        return reject(state, 'bad-slice-index');
      if (
        (to.kind === 'stack' && to.stackId === stack.id) ||
        (to.kind === 'breeding' && zone === 'breedingArea')
      )
        return reject(state, 'same-stack');
      // Legacy `moveCardStack`: cards[0..sliceIndex] moved one at a time, bottom first, each a normal move.
      const uids = stack.cards.slice(0, sliceIndex + 1).map((c) => c.uid);
      // Under another stack the block keeps its order, so it is inserted top-down.
      if (to.kind === 'stack' && to.position === 'bottom') uids.reverse();
      let player = me;
      let target: MoveTarget = to;
      for (const uid of uids) {
        const r: PlaceResult = moveOne(player, uid, target, action.faceUp, ctx);
        if ('rejected' in r) return reject(state, r.rejected);
        player = r.player;
        if (to.kind === 'newStack' && r.createdStackId)
          target = { kind: 'stack', stackId: r.createdStackId, position: 'top' };
      }
      // Approved fix of legacy #37: a whole stack moves as a unit. A new stack keeps the
      // suspension; the linked cards go along (onto the destination stack, or into the pile).
      if (sliceIndex === stack.cards.length - 1) {
        const destId =
          target.kind === 'stack'
            ? target.stackId
            : to.kind === 'breeding'
              ? (player.breedingArea?.id ?? null)
              : null;
        if (to.kind === 'newStack' && destId) {
          const dest = findStack(player, destId);
          if (dest && dest.stack.suspended !== stack.suspended)
            player = replaceStack(player, destId, { ...dest.stack, suspended: stack.suspended });
        }
        for (const linkedCard of stack.linked) {
          if (destId) {
            const found = findCard(player, linkedCard.uid);
            if (!found) continue;
            const removed = removeCard(player, found).player;
            const dest = findStack(removed, destId);
            if (!dest) return reject(state, 'unknown-stack');
            const c = found.card.faceUp ? found.card : { ...found.card, faceUp: true };
            player = replaceStack(removed, destId, {
              ...dest.stack,
              linked: [...dest.stack.linked, c],
            });
          } else {
            const r = moveOne(player, linkedCard.uid, to, action.faceUp, ctx);
            if ('rejected' in r) return reject(state, r.rejected);
            player = r.player;
          }
        }
      }
      return { state: withPlayer(state, seat, player) };
    }

    case 'attachLinked': {
      const found = findCard(me, action.uid);
      if (!found) return reject(state, 'unknown-card');
      const hit = findStack(me, action.stackId);
      if (!hit || hit.zone !== 'battleArea') return reject(state, 'unknown-stack');
      if (!isLinkableCard(resolveCard(ctx, found.card.cardId)))
        return reject(state, 'not-linkable');
      if ('linked' in found && found.linked && found.stackId === action.stackId)
        return reject(state, 'already-linked');
      const { player } = removeCard(me, found);
      const target = findStack(player, action.stackId);
      if (!target) return reject(state, 'unknown-stack');
      const card = found.card.faceUp ? found.card : { ...found.card, faceUp: true };
      const next = replaceStack(player, target.stack.id, {
        ...target.stack,
        linked: [...target.stack.linked, card],
      });
      return { state: withPlayer(state, seat, next) };
    }

    case 'detachLinked': {
      const found = findCard(me, action.uid);
      if (!found) return reject(state, 'unknown-card');
      if (!('linked' in found) || !found.linked) return reject(state, 'not-linked');
      return move(state, seat, action.uid, action.to, action.faceUp, ctx);
    }

    case 'toggleSuspend': {
      const hit = findStack(me, action.stackId);
      if (!hit) return reject(state, 'unknown-stack');
      if (hit.stack.cards.length === 0) return reject(state, 'empty-stack');
      const next = replaceStack(me, hit.stack.id, {
        ...hit.stack,
        suspended: !hit.stack.suspended,
      });
      return { state: withPlayer(state, seat, next) };
    }

    case 'unsuspendAll':
      return { state: withPlayer(state, seat, unsuspendStacks(me)) };

    case 'flip': {
      if (!findCard(me, action.uid)) return reject(state, 'unknown-card');
      return {
        state: withPlayer(
          state,
          seat,
          cardWith(me, action.uid, (c) => ({ ...c, faceUp: !c.faceUp })),
        ),
      };
    }

    case 'flipCards': {
      const { uids } = action;
      if (uids.length === 0) return reject(state, 'no-cards');
      if (new Set(uids).size !== uids.length) return reject(state, 'duplicate-uid');
      let player = me;
      for (const uid of uids) {
        if (!findCard(player, uid)) return reject(state, 'unknown-card');
        player = cardWith(player, uid, (c) => ({ ...c, faceUp: !c.faceUp }));
      }
      return { state: withPlayer(state, seat, player) };
    }

    case 'setModifiers': {
      if (!findCard(me, action.uid)) return reject(state, 'unknown-card');
      const reason = validateModifiers(action.modifiers);
      if (reason) return reject(state, reason);
      const m = action.modifiers;
      const modifiers = {
        plusDp: m.plusDp,
        plusSecurityAttacks: m.plusSecurityAttacks,
        keywords: [...m.keywords],
        colors: [...m.colors],
      };
      return {
        state: withPlayer(
          state,
          seat,
          cardWith(me, action.uid, (c) => ({
            ...c,
            modifiers: gainsRush(c.modifiers, modifiers) ? withoutSickMarker(modifiers) : modifiers,
          })),
        ),
      };
    }

    case 'clearModifiers': {
      if (!findCard(me, action.uid)) return reject(state, 'unknown-card');
      return {
        state: withPlayer(
          state,
          seat,
          cardWith(me, action.uid, (c) => ({
            ...c,
            modifiers: defaultModifiers(printedColors(ctx, c.cardId)),
          })),
        ),
      };
    }

    case 'modifyBattleArea': {
      const { plusDp, plusSecurityAttacks, markers } = action;
      if (!Number.isFinite(plusDp) || !Number.isFinite(plusSecurityAttacks))
        return reject(state, 'bad-modifier-value');
      const keys = Object.keys(markers);
      if (keys.some((k) => !MARKER_KEYWORDS.includes(k))) return reject(state, 'bad-marker');
      const marked = keys.filter((k) => typeof markers[k as keyof typeof markers] === 'boolean');
      if (plusDp === 0 && plusSecurityAttacks === 0 && marked.length === 0)
        return reject(state, 'no-change');
      const targets = battleAreaModifierTargets(me, (id) => resolveCard(ctx, id));
      if (targets.length === 0) return reject(state, 'no-eligible-cards');
      // Tags and colours stay as they are, so no limit can be crossed: no per-card validation.
      let player = me;
      for (const t of targets) {
        const modifiers = addModifiers(t.modifiers, { plusDp, plusSecurityAttacks, markers });
        player = cardWith(player, t.uid, (c) => ({ ...c, modifiers }));
      }
      return { state: withPlayer(state, seat, player) };
    }

    case 'clearBattleAreaModifiers': {
      // Same reset as the single-card `clearModifiers`: defaults with the printed colours.
      const targets = battleAreaClearTargets(me, (id) => resolveCard(ctx, id));
      if (targets.length === 0) return reject(state, 'no-change');
      let player = me;
      for (const t of targets)
        player = cardWith(player, t.uid, (c) => ({
          ...c,
          modifiers: defaultModifiers(printedColors(ctx, c.cardId)),
        }));
      return { state: withPlayer(state, seat, player) };
    }

    case 'createToken': {
      const token = tokenLookup(ctx)(action.tokenId);
      if (!token) return reject(state, 'unknown-token');
      if (findCard(state.players[0], action.uid) || findCard(state.players[1], action.uid))
        return reject(state, 'duplicate-uid');
      // Legacy createToken: face up, modifiers with the token's colours, placed as a new stack (end of row).
      const card = newCard(ctx, action.uid, action.tokenId, seat, true);
      const stack = { id: makeStackId(me, card.uid), cards: [card], linked: [], suspended: false };
      return { state: withPlayer(state, seat, { ...me, battleArea: [...me.battleArea, stack] }) };
    }

    case 'training': {
      const hit = findStack(me, action.stackId);
      if (!hit) return reject(state, 'unknown-stack');
      const card = me.deck[0];
      if (!card) return reject(state, 'empty-deck');
      return move(
        state,
        seat,
        card.uid,
        { kind: 'stack', stackId: hit.stack.id, position: 'bottom' },
        false,
        ctx,
      );
    }

    // ------------------------------------------------------------------ shared gauges
    case 'setMemory': {
      const v = action.value;
      if (!Number.isInteger(v) || v < MEMORY_MIN || v > MEMORY_MAX)
        return reject(state, 'bad-memory');
      const memory = seat === 0 ? v : 0 - v;
      return { state: memory === state.memory ? state : { ...state, memory } };
    }

    case 'nextPhase': {
      if (seat !== state.turn) return reject(state, 'not-your-turn');
      if (state.phase === 'MAIN') {
        // Legacy QoL: passing the turn needs the acting seat's memory below 0.
        if (memoryOf(state, seat) >= 0) return reject(state, 'memory-not-negative');
        return { state: handOver(state, seat) };
      }
      return { state: { ...state, phase: NEXT_PHASE[state.phase], attackPhase: null } };
    }

    // PASS TURN (human 2026-11-12, divergence #126): from any phase but UNSUSPEND, once the game
    // runs. Memory not yet on the opponent's side (≥ 0 for the passing seat) → the opponent gets 3.
    case 'passTurn': {
      if (state.bootStage !== 3) return reject(state, 'not-started');
      if (seat !== state.turn) return reject(state, 'not-your-turn');
      if (state.phase === 'UNSUSPEND') return reject(state, 'unsuspend-phase');
      const handedOver = handOver(state, seat);
      if (memoryOf(state, seat) < 0) return { state: handedOver };
      const memory = seat === 0 ? -PASS_TURN_MEMORY : PASS_TURN_MEMORY;
      return { state: { ...handedOver, memory } };
    }

    case 'setAttackPhase':
      return { state: { ...state, attackPhase: action.step ? { seat, step: action.step } : null } };

    // ------------------------------------------------------------------ indicators and highlights
    case 'addIndicator': {
      if (state.indicators.some((i) => i.id === action.id))
        return reject(state, 'duplicate-indicator');
      const { id, fromCardId, toCardId, kind } = action;
      return {
        state: { ...state, indicators: [...state.indicators, { id, fromCardId, toCardId, kind }] },
      };
    }

    case 'clearIndicator': {
      if (!state.indicators.some((i) => i.id === action.id))
        return reject(state, 'unknown-indicator');
      return {
        state: { ...state, indicators: state.indicators.filter((i) => i.id !== action.id) },
      };
    }

    case 'clearIndicators':
      return { state: state.indicators.length === 0 ? state : { ...state, indicators: [] } };

    case 'addHighlight': {
      // Legacy kept one `cardIdWithEffect` and one `cardIdWithTarget`: a new highlight replaces its kind.
      const highlights = [
        ...state.highlights.filter((h) => h.kind !== action.kind),
        { cardId: action.cardId, kind: action.kind },
      ];
      return { state: { ...state, highlights } };
    }

    case 'clearHighlight': {
      // With `kind`, only that highlight goes: a timed effect clear never takes the card's target.
      const hit = (h: Highlight) =>
        h.cardId === action.cardId && (action.kind === undefined || h.kind === action.kind);
      if (!state.highlights.some(hit)) return { state };
      return { state: { ...state, highlights: state.highlights.filter((h) => !hit(h)) } };
    }

    // ------------------------------------------------------------------ game end and rematch
    // Human 2026-11-07 (ADR-063): `result` blocks nothing; the board stays playable after it.
    case 'finishingBlow':
    case 'objectFinishingBlow':
      // Log / dialog only (`describeAction`, the client's action stream).
      return { state };

    case 'admitDefeat':
      return { state: { ...state, result: { winner: other(seat), reason: 'admitted' } } };

    case 'surrender':
      return { state: { ...state, result: { winner: other(seat), reason: 'surrendered' } } };

    case 'forfeit':
      // Relay-only (#105): a seat left / timed out. An existing result stays.
      if (action.reason !== 'left' && action.reason !== 'timeout')
        return reject(state, 'bad-reason');
      if (state.result) return { state };
      return { state: { ...state, result: { winner: other(seat), reason: action.reason } } };

    // Relay-only (human 2026-12-31, ADR-067 revision): the inactive turn seat's opponent takes
    // over the turn. PASS TURN's handover and memory rule, from every phase (also UNSUSPEND: an
    // absent player never left it).
    case 'claimTurn': {
      if (state.bootStage !== 3) return reject(state, 'not-started');
      if (state.result) return reject(state, 'game-over');
      if (seat !== state.turn) return reject(state, 'not-your-turn');
      const handedOver = handOver(state, seat);
      if (memoryOf(state, seat) < 0) return { state: handedOver };
      const memory = seat === 0 ? -PASS_TURN_MEMORY : PASS_TURN_MEMORY;
      return { state: { ...handedOver, memory } };
    }

    case 'resetGame':
      return { state: createInitialState() };
  }
}
