/**
 * Structured game log (human 2026-10-26, divergence #67): one `LogEntry` per applied action,
 * derived from the action and the states before and after it. Pure, so every client derives the
 * same log from the same action stream; it is never part of `GameState`. The wording of the
 * legacy chat lines (`【name】﹕From ➟ To`, `【Draw Card】`, `【MEMORY】﹕old±new`, …) is kept by the
 * renderer; this module only carries the facts: acting seat, verb, card references, places,
 * values.
 *
 * Hidden information: a card whose face the other seat may not see (face down before and after
 * the move, e.g. deck → hand, hand → deck bottom, face-down security → hand) is marked
 * `hidden`, with its `owner`. The entry keeps the identity (both clients hold the full state
 * anyway in this manual simulator); showing it only to its owner and "❔" to the other seat is a
 * presentation rule of the log view (ADR-046).
 */
import type { Action, MoveTarget, ServerAction } from '../types/actions';
import type {
  AttackPhase,
  BootStage,
  CardInstance,
  GameState,
  Modifiers,
  Phase,
  PlayerState,
  Seat,
} from '../types/state';
import { memoryOf } from '../reducers/applyAction';
import { printedColors, resolveCard, type ReducerContext } from '../reducers/context';
import { findCard, findStack, type Found } from '../reducers/zones';
import { parseZoneMarker, type MarkerZone } from '../automations/indicatorTargets';
import {
  battleAreaClearTargets,
  battleAreaModifierTargets,
  type MarkerChanges,
} from '../automations/modifiers';

/** A zone as the log names it (legacy `convertForLog`); `link` = attached sideways to a stack. */
export type LogZone =
  | 'hand'
  | 'deck'
  | 'eggDeck'
  | 'security'
  | 'trash'
  | 'reveal'
  | 'breeding'
  | 'battleArea'
  | 'link';

export interface LogPlace {
  zone: LogZone;
  /** deck / egg deck / security: which end. Absent = the zone as a whole. */
  end?: 'top' | 'bottom';
  /** Breeding / battle area: under the stack instead of onto it. */
  under?: boolean;
}

/** A card named in an entry. `hidden`: face down for the other seat; only `owner` may see it. */
export interface LogCard {
  uid: string;
  cardId: string;
  name: string;
  owner: Seat;
  hidden: boolean;
}

export type LogEvent =
  | { kind: 'draw'; count: number }
  | { kind: 'mulligan'; taken: boolean }
  /** A card (and `extra` cards under it, a stack slice) moved; `faceUp` = the chosen face, if any. */
  | {
      kind: 'move';
      card: LogCard;
      extra: number;
      from: LogPlace;
      to: LogPlace;
      faceUp?: boolean;
    }
  /**
   * Choose mode (ADR-052): several cards moved by one `moveCards`, in the applied order, each with
   * where it was.
   */
  | {
      kind: 'moveMany';
      cards: { card: LogCard; from: LogPlace }[];
      to: LogPlace;
      faceUp?: boolean;
    }
  /** Legacy "Top Deck Card ➟ Security Top": the card is never named. */
  | { kind: 'deckTopToSecurity' }
  | { kind: 'shuffle'; zone: 'deck' | 'security' | 'eggDeck' }
  /** `faceUp` is the new face (#40). */
  | { kind: 'flip'; card: LogCard; at: LogPlace; faceUp: boolean }
  /** Choose mode (ADR-052): one `flipCards`, each card with its place and new face. */
  | { kind: 'flipMany'; cards: { card: LogCard; at: LogPlace; faceUp: boolean }[] }
  /**
   * Battle-area "Set Modifiers" (divergence #78): every card it changed (battle-area order), the
   * added DP / security-attack values and the marker changes (true = marked, false = unmarked).
   */
  | {
      kind: 'modifyMany';
      cards: LogCard[];
      plusDp: number;
      plusSecurityAttacks: number;
      markers: MarkerChanges;
    }
  /** Battle-area "Clear Modifiers" (divergence #78): every card it reset, battle-area order. */
  | { kind: 'clearMany'; cards: LogCard[] }
  | { kind: 'training'; card: LogCard }
  | { kind: 'token'; card: LogCard }
  /** Memory from the acting seat's perspective, before and after. */
  | { kind: 'memory'; from: number; to: number }
  | { kind: 'highlight'; card: LogCard; at: LogPlace; highlight: 'effect' | 'target' }
  /**
   * "Attack…" / "Use effect on…" (human 2026-10-27): the source card and its target — a card
   * (either seat; `hidden` while it is face down) or a whole zone of `owner`.
   */
  | {
      kind: 'indicator';
      indicator: 'attack' | 'effect';
      source: LogCard;
      target: { card: LogCard } | { zone: MarkerZone; owner: Seat };
    }
  /** Client-only line of the "Look at stack" toggle (no action is sent). */
  | { kind: 'securityPeek'; open: boolean }
  /**
   * Game end and rematch (human 2026-11-07, ADR-063): a finishing blow on the empty security, the
   * defender's objection or admission, a surrender, and the rematch reset.
   */
  | { kind: 'finishingBlow' }
  | { kind: 'objectFinishingBlow' }
  | { kind: 'admitDefeat' }
  | { kind: 'surrender' }
  /** Relay-issued (#105): the seat left the running game, or ran out of time (ADR-067). */
  | { kind: 'forfeit'; reason: 'left' | 'timeout' }
  /**
   * Relay-issued (human 2026-12-31, ADR-067 revision): the seat's inactivity countdown expired
   * and its opponent took over the turn; `memory` as for a passed turn.
   */
  | { kind: 'turnClaimed'; memory?: { from: number; to: number } }
  /**
   * Room-made (ADR-083): the seat's user was banned by an admin during the game; the room then
   * removes them and commits `forfeit` (`left`) for the seat.
   */
  | { kind: 'banned' }
  | { kind: 'rematch' }
  /*
   * Full visible log (human 2026-11-11, ADR-084): every applied action that changes something
   * visible gets a line. Game start: the boot stage moves on, the starting player is chosen (the
   * deck setup and the security / starting hand deals stay silent: human revision 2026-11-11).
   */
  | { kind: 'bootStage'; stage: BootStage }
  /** The entry's `seat` is the starting player. */
  | { kind: 'startingPlayer' }
  /** A stack tilted (`suspended` true) or straightened; `card` is its top card. */
  | { kind: 'suspend'; card: LogCard; at: LogPlace; suspended: boolean }
  /** "Unsuspend All": `count` stacks straightened (never 0). */
  | { kind: 'unsuspendAll'; count: number }
  /**
   * One card's "Set Modifiers": its new values. `colors` only when they differ from the printed
   * colours.
   */
  | {
      kind: 'modify';
      card: LogCard;
      at: LogPlace;
      plusDp: number;
      plusSecurityAttacks: number;
      keywords: string[];
      colors?: string[];
    }
  /** One card's "Clear Modifiers". */
  | { kind: 'clearModifiers'; card: LogCard; at: LogPlace }
  /**
   * "Next Phase": the new phase; `turnPassed`: MAIN → the other seat's UNSUSPEND. PASS TURN (#126)
   * writes the same entry (`turnPassed` true); `memory` only when it gave the opponent 3 memory
   * (from / to as the acting seat saw it, like the `memory` entry).
   */
  | { kind: 'phase'; phase: Phase; turnPassed: boolean; memory?: { from: number; to: number } }
  /** The attack phase step of the acting seat; null: the attack phase ended. */
  | { kind: 'attackPhase'; step: AttackPhase['step'] | null }
  /** Every attack / effect arrow removed at once (`count` > 0). */
  | { kind: 'clearIndicators'; count: number };

export type LogEntry = LogEvent & { seat: Seat };

/** Legacy `convertForLog` for a card's current place (linked cards: "Link"). */
export function placeOf(found: Found): LogPlace {
  if ('linked' in found && found.linked) return { zone: 'link' };
  switch (found.zone) {
    case 'deck':
      // Legacy: any deck card but the top one counts as "Deck Bottom".
      return found.index > 0 ? { zone: 'deck', end: 'bottom' } : { zone: 'deck' };
    case 'security':
      return { zone: 'security', end: found.index === 0 ? 'top' : 'bottom' };
    case 'breedingArea':
      return { zone: 'breeding' };
    default:
      return { zone: found.zone };
  }
}

function targetPlace(to: MoveTarget, prev: GameState, seat: Seat): LogPlace {
  switch (to.kind) {
    case 'pile':
      if (to.zone === 'security') return { zone: 'security', end: to.position };
      if ((to.zone === 'deck' || to.zone === 'eggDeck') && to.position === 'bottom')
        return { zone: to.zone, end: 'bottom' };
      return { zone: to.zone };
    case 'stack': {
      const zone = prev.players[seat].breedingArea?.id === to.stackId ? 'breeding' : 'battleArea';
      return to.position === 'bottom' ? { zone, under: true } : { zone };
    }
    case 'newStack':
      return { zone: 'battleArea' };
    case 'breeding':
      return { zone: 'breeding' };
  }
}

/**
 * The log entry of one applied action, or null for actions the log leaves out: since the full
 * visible log (human 2026-11-11, ADR-084) only no-ops (nothing visible changed), the timed
 * expiry of an arrow / highlight pulse and the setup / deals of the game start (revision
 * 2026-11-11).
 */
export function describeAction(
  prev: GameState,
  action: Action | ServerAction,
  next: GameState,
  ctx: ReducerContext,
): LogEntry | null {
  const event = describeEvent(prev, action, next, ctx);
  if (!event) return null;
  // The starting player's line belongs to the chosen seat, not to the seat the relay acted for.
  const seat = action.type === 'setStartingPlayer' ? action.startingPlayer : action.seat;
  return { ...event, seat };
}

const sameModifiers = (a: Modifiers, b: Modifiers) =>
  a.plusDp === b.plusDp &&
  a.plusSecurityAttacks === b.plusSecurityAttacks &&
  a.keywords.length === b.keywords.length &&
  a.keywords.every((k, i) => k === b.keywords[i]) &&
  a.colors.length === b.colors.length &&
  a.colors.every((c, i) => c === b.colors[i]);

const suspendedCount = (p: PlayerState) =>
  p.battleArea.filter((s) => s.suspended).length + (p.breedingArea?.suspended ? 1 : 0);

function describeEvent(
  prev: GameState,
  action: Action,
  next: GameState,
  ctx: ReducerContext,
): LogEvent | null {
  const seat = action.seat;
  const me = prev.players[seat];
  const named = (c: CardInstance, hidden = false): LogCard => ({
    uid: c.uid,
    cardId: c.cardId,
    name: resolveCard(ctx, c.cardId)?.name ?? c.cardId,
    owner: c.owner,
    hidden,
  });
  /** Hidden when the card is face down before and after the action. */
  const seen = (found: Found): LogCard => {
    const after = findCard(next.players[seat], found.card.uid);
    const shown = found.card.faceUp || (after?.card.faceUp ?? false);
    return named(found.card, !shown);
  };

  switch (action.type) {
    case 'draw':
      return { kind: 'draw', count: action.count ?? 1 };
    case 'hatch': {
      const egg = me.eggDeck[0];
      return egg
        ? {
            kind: 'move',
            card: named(egg),
            extra: 0,
            from: { zone: 'eggDeck' },
            to: { zone: 'breeding' },
          }
        : null;
    }
    case 'mulligan':
      return { kind: 'mulligan', taken: true };
    case 'revealFromDeck': {
      const card = action.position === 'top' ? me.deck[0] : me.deck.at(-1);
      if (!card) return null;
      return {
        kind: 'move',
        card: named(card),
        extra: 0,
        from: action.position === 'top' ? { zone: 'deck' } : { zone: 'deck', end: 'bottom' },
        to: { zone: 'reveal' },
      };
    }
    case 'deckTopToTrash':
      return me.deck[0]
        ? {
            kind: 'move',
            card: named(me.deck[0]),
            extra: 0,
            from: { zone: 'deck' },
            to: { zone: 'trash' },
          }
        : null;
    case 'deckTopToSecurity':
      return { kind: 'deckTopToSecurity' };
    case 'securityTopToReveal':
      return me.security[0]
        ? {
            kind: 'move',
            card: named(me.security[0]),
            extra: 0,
            from: { zone: 'security' },
            to: { zone: 'reveal' },
          }
        : null;
    case 'shuffle':
      return { kind: 'shuffle', zone: action.zone };
    case 'moveCard':
    case 'detachLinked': {
      const found = findCard(me, action.uid);
      if (!found) return null;
      return {
        kind: 'move',
        card: seen(found),
        extra: 0,
        from: placeOf(found),
        to: targetPlace(action.to, prev, seat),
        ...(action.faceUp === undefined ? {} : { faceUp: action.faceUp }),
      };
    }
    case 'moveCards': {
      const cards: { card: LogCard; from: LogPlace }[] = [];
      for (const uid of action.uids) {
        const found = findCard(me, uid);
        if (!found) return null;
        cards.push({ card: seen(found), from: placeOf(found) });
      }
      return {
        kind: 'moveMany',
        cards,
        to: targetPlace(action.to, prev, seat),
        ...(action.faceUp === undefined ? {} : { faceUp: action.faceUp }),
      };
    }
    case 'moveStack': {
      const stack =
        me.battleArea.find((s) => s.id === action.stackId) ??
        (me.breedingArea?.id === action.stackId ? me.breedingArea : null);
      const top = stack?.cards[action.sliceIndex];
      if (!stack || !top) return null;
      return {
        kind: 'move',
        card: named(top, !top.faceUp),
        extra: action.sliceIndex,
        from: me.breedingArea?.id === stack.id ? { zone: 'breeding' } : { zone: 'battleArea' },
        to: targetPlace(action.to, prev, seat),
        ...(action.faceUp === undefined ? {} : { faceUp: action.faceUp }),
      };
    }
    case 'attachLinked': {
      const found = findCard(me, action.uid);
      return found
        ? { kind: 'move', card: seen(found), extra: 0, from: placeOf(found), to: { zone: 'link' } }
        : null;
    }
    case 'flip': {
      const found = findCard(me, action.uid);
      // Named: the card is face up either before or after the flip.
      return found
        ? { kind: 'flip', card: named(found.card), at: placeOf(found), faceUp: !found.card.faceUp }
        : null;
    }
    case 'flipCards': {
      const cards: { card: LogCard; at: LogPlace; faceUp: boolean }[] = [];
      for (const uid of action.uids) {
        const found = findCard(me, uid);
        if (!found) return null;
        cards.push({ card: named(found.card), at: placeOf(found), faceUp: !found.card.faceUp });
      }
      return { kind: 'flipMany', cards };
    }
    case 'modifyBattleArea': {
      const targets = battleAreaModifierTargets(me, (id) => resolveCard(ctx, id));
      if (targets.length === 0) return null;
      return {
        kind: 'modifyMany',
        cards: targets.map((c) => named(c)),
        plusDp: action.plusDp,
        plusSecurityAttacks: action.plusSecurityAttacks,
        markers: { ...action.markers },
      };
    }
    case 'clearBattleAreaModifiers': {
      const targets = battleAreaClearTargets(me, (id) => resolveCard(ctx, id));
      return targets.length === 0
        ? null
        : { kind: 'clearMany', cards: targets.map((c) => named(c)) };
    }
    case 'training': {
      const top = me.battleArea.find((s) => s.id === action.stackId)?.cards.at(-1);
      return top ? { kind: 'training', card: named(top) } : null;
    }
    case 'createToken':
      return {
        kind: 'token',
        card: {
          uid: action.uid,
          cardId: action.tokenId,
          name: resolveCard(ctx, action.tokenId)?.name ?? action.tokenId,
          owner: seat,
          hidden: false,
        },
      };
    case 'setMemory':
      return { kind: 'memory', from: memoryOf(prev, seat), to: action.value };
    case 'addHighlight': {
      // "Target Card" may hit a card of the other seat (human 2026-11-05, divergence #92): it is
      // named only while face up (targeting never reveals an opponent hand / security card).
      const theirs =
        action.kind === 'target' && !findCard(me, action.cardId)
          ? findCard(prev.players[seat === 0 ? 1 : 0], action.cardId)
          : null;
      if (theirs)
        return {
          kind: 'highlight',
          card: named(theirs.card, !theirs.card.faceUp),
          at: placeOf(theirs),
          highlight: action.kind,
        };
      const found = findCard(me, action.cardId);
      if (!found) return null;
      // Activating a hand card shows it (legacy); a face-down card elsewhere stays hidden.
      const shown = found.card.faceUp || found.zone === 'hand';
      return {
        kind: 'highlight',
        card: named(found.card, !shown),
        at: placeOf(found),
        highlight: action.kind,
      };
    }
    case 'addIndicator': {
      const find = (uid: string) =>
        findCard(prev.players[0], uid) ?? findCard(prev.players[1], uid);
      // Face down for the other seat (an own hand card not shown, a face-down security card, …).
      const ref = (c: CardInstance) => named(c, !c.faceUp);
      const source = find(action.fromCardId);
      if (!source) return null;
      const marker = parseZoneMarker(action.toCardId);
      let target: { card: LogCard } | { zone: MarkerZone; owner: Seat };
      if (marker) target = { zone: marker.zone, owner: marker.seat };
      else {
        const found = find(action.toCardId);
        if (!found) return null;
        target = { card: ref(found.card) };
      }
      return { kind: 'indicator', indicator: action.kind, source: ref(source.card), target };
    }
    case 'finishingBlow':
      return { kind: 'finishingBlow' };
    case 'objectFinishingBlow':
      return { kind: 'objectFinishingBlow' };
    case 'admitDefeat':
      return { kind: 'admitDefeat' };
    case 'surrender':
      return { kind: 'surrender' };
    case 'forfeit':
      // Only the forfeit that ended the game is a line; one after a result changed nothing.
      return prev.result === null && next.result !== null
        ? { kind: 'forfeit', reason: action.reason }
        : null;
    case 'claimTurn': {
      const from = memoryOf(prev, seat);
      const to = memoryOf(next, seat);
      return { kind: 'turnClaimed', ...(from === to ? {} : { memory: { from, to } }) };
    }
    case 'resetGame':
      return { kind: 'rematch' };

    // ---- full visible log (human 2026-11-11, ADR-084) ----
    case 'setBootStage':
      return prev.bootStage === action.stage ? null : { kind: 'bootStage', stage: action.stage };
    case 'setStartingPlayer':
      return { kind: 'startingPlayer' };
    case 'toggleSuspend': {
      const hit = findStack(me, action.stackId);
      const top = hit?.stack.cards.at(-1);
      if (!hit || !top) return null;
      return {
        kind: 'suspend',
        card: named(top, !top.faceUp),
        at: hit.zone === 'breedingArea' ? { zone: 'breeding' } : { zone: 'battleArea' },
        suspended: !hit.stack.suspended,
      };
    }
    case 'unsuspendAll': {
      const count = suspendedCount(me) - suspendedCount(next.players[seat]);
      return count > 0 ? { kind: 'unsuspendAll', count } : null;
    }
    case 'setModifiers':
    case 'clearModifiers': {
      const found = findCard(me, action.uid);
      const after = findCard(next.players[seat], action.uid);
      if (!found || !after || sameModifiers(found.card.modifiers, after.card.modifiers))
        return null;
      const card = named(found.card, !found.card.faceUp);
      const at = placeOf(found);
      if (action.type === 'clearModifiers') return { kind: 'clearModifiers', card, at };
      const m = after.card.modifiers;
      const printed = printedColors(ctx, found.card.cardId);
      const sameColors =
        m.colors.length === printed.length && m.colors.every((c, i) => c === printed[i]);
      return {
        kind: 'modify',
        card,
        at,
        plusDp: m.plusDp,
        plusSecurityAttacks: m.plusSecurityAttacks,
        keywords: [...m.keywords],
        ...(sameColors ? {} : { colors: [...m.colors] }),
      };
    }
    case 'nextPhase':
      return { kind: 'phase', phase: next.phase, turnPassed: next.turn !== prev.turn };
    case 'passTurn': {
      const from = memoryOf(prev, seat);
      const to = memoryOf(next, seat);
      return {
        kind: 'phase',
        phase: next.phase,
        turnPassed: true,
        ...(from === to ? {} : { memory: { from, to } }),
      };
    }
    case 'setAttackPhase': {
      const before = prev.attackPhase;
      const after = next.attackPhase;
      if (before?.seat === after?.seat && before?.step === after?.step) return null;
      return { kind: 'attackPhase', step: after?.step ?? null };
    }
    case 'clearIndicators':
      return prev.indicators.length > 0
        ? { kind: 'clearIndicators', count: prev.indicators.length }
        : null;
    // Left out on purpose: the timed expiry of one arrow / one highlight pulse (relay-issued,
    // `timedClearFor`); the line was written when it appeared.
    case 'clearIndicator':
    case 'clearHighlight':
      return null;
    // Left out on purpose (human revision 2026-11-11, #123): the deck setup and the security /
    // starting hand deals of the game start; "Mulligan Phase", "Starting Player" and "Game Start"
    // mark the start instead.
    case 'setup':
    case 'dealSecurity':
    case 'dealStartingHand':
      return null;
    default:
      return null;
  }
}
