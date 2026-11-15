/**
 * Immutable zone primitives on one PlayerState. Every function returns a new PlayerState in which only
 * the zones it changed are new objects (structural sharing for per-zone store slices).
 */
import type { CardInstance, PileZone, PlayerState, Stack } from '../types/state';
import type { MoveTarget } from '../types/actions';
import { faceUpAfterMove } from '../automations/faceRules';
import {
  defaultModifiers,
  entersSick,
  inheritModifiers,
  withSickMarker,
} from '../automations/modifiers';
import { isEmptyStack, makeStackId } from '../automations/stacks';
import { destroysToken, resetsModifiers, type ZoneKind } from '../automations/zoneRules';
import { isToken, printedColors, resolveCard, type ReducerContext } from './context';

export type Found =
  | { zone: PileZone; index: number; card: CardInstance }
  | {
      zone: 'battleArea' | 'breedingArea';
      stackId: string;
      index: number;
      linked: boolean;
      card: CardInstance;
    };

export const PILE_ZONES: readonly PileZone[] = [
  'hand',
  'deck',
  'eggDeck',
  'security',
  'trash',
  'reveal',
];

export function findCard(p: PlayerState, uid: string): Found | null {
  for (const zone of PILE_ZONES) {
    const index = p[zone].findIndex((c) => c.uid === uid);
    if (index >= 0) return { zone, index, card: p[zone][index]! };
  }
  const inStack = (s: Stack, zone: 'battleArea' | 'breedingArea'): Found | null => {
    let index = s.cards.findIndex((c) => c.uid === uid);
    if (index >= 0) return { zone, stackId: s.id, index, linked: false, card: s.cards[index]! };
    index = s.linked.findIndex((c) => c.uid === uid);
    if (index >= 0) return { zone, stackId: s.id, index, linked: true, card: s.linked[index]! };
    return null;
  };
  for (const s of p.battleArea) {
    const f = inStack(s, 'battleArea');
    if (f) return f;
  }
  return p.breedingArea ? inStack(p.breedingArea, 'breedingArea') : null;
}

/** Stack by id in the battle area or the breeding area. */
export function findStack(
  p: PlayerState,
  stackId: string,
): { stack: Stack; zone: 'battleArea' | 'breedingArea' } | null {
  const stack = p.battleArea.find((s) => s.id === stackId);
  if (stack) return { stack, zone: 'battleArea' };
  if (p.breedingArea?.id === stackId) return { stack: p.breedingArea, zone: 'breedingArea' };
  return null;
}

/** Replace (or, with `null`, remove) a stack wherever it lives. */
export function replaceStack(p: PlayerState, stackId: string, next: Stack | null): PlayerState {
  if (p.breedingArea?.id === stackId) return { ...p, breedingArea: next };
  const i = p.battleArea.findIndex((s) => s.id === stackId);
  if (i < 0) return p;
  const battleArea = next
    ? p.battleArea.map((s, k) => (k === i ? next : s))
    : p.battleArea.filter((_, k) => k !== i);
  return { ...p, battleArea };
}

export function cardWith(
  p: PlayerState,
  uid: string,
  f: (c: CardInstance) => CardInstance,
): PlayerState {
  const found = findCard(p, uid);
  if (!found) return p;
  const next = f(found.card);
  if (found.zone === 'battleArea' || found.zone === 'breedingArea') {
    const { stack } = findStack(p, found.stackId)!;
    const key = found.linked ? 'linked' : 'cards';
    return replaceStack(p, found.stackId, {
      ...stack,
      [key]: stack[key].map((c, k) => (k === found.index ? next : c)),
    });
  }
  return { ...p, [found.zone]: p[found.zone].map((c, k) => (k === found.index ? next : c)) };
}

/**
 * Take a card out of its zone. `carried` is the suspension the card takes with it: legacy kept the tilt
 * on the top card, so removing the top of a suspended stack carries the suspension and leaves the rest
 * unsuspended; removing a lower card leaves the stack's suspension alone. Emptied stacks disappear.
 */
export function removeCard(
  p: PlayerState,
  found: Found,
): { player: PlayerState; carried: boolean } {
  if (found.zone !== 'battleArea' && found.zone !== 'breedingArea') {
    return {
      player: { ...p, [found.zone]: p[found.zone].filter((_, k) => k !== found.index) },
      carried: false,
    };
  }
  const { stack } = findStack(p, found.stackId)!;
  if (found.linked) {
    const next = { ...stack, linked: stack.linked.filter((_, k) => k !== found.index) };
    return { player: replaceStack(p, stack.id, isEmptyStack(next) ? null : next), carried: false };
  }
  const isTop = found.index === stack.cards.length - 1;
  const next: Stack = {
    ...stack,
    cards: stack.cards.filter((_, k) => k !== found.index),
    suspended: isTop ? false : stack.suspended,
  };
  return {
    player: replaceStack(p, stack.id, isEmptyStack(next) ? null : next),
    carried: isTop && stack.suspended,
  };
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.trunc(n)));

/** Insert into a pile per the position semantics documented on `MoveTarget`. */
export function insertIntoPile(
  pile: CardInstance[],
  card: CardInstance,
  zone: PileZone,
  position: 'top' | 'bottom',
  index?: number,
): CardInstance[] {
  if ((zone === 'hand' || zone === 'reveal') && index !== undefined) {
    const at = clamp(index, pile.length);
    return [...pile.slice(0, at), card, ...pile.slice(at)];
  }
  const atStart =
    zone === 'trash' || zone === 'hand' || zone === 'reveal'
      ? position === 'bottom'
      : position === 'top';
  return atStart ? [card, ...pile] : [...pile, card];
}

/** The zone a target lands in (for the face / reset / token rules). */
export function targetZone(p: PlayerState, to: MoveTarget): ZoneKind | null {
  switch (to.kind) {
    case 'pile':
      return PILE_ZONES.includes(to.zone) ? to.zone : null;
    case 'stack':
      return findStack(p, to.stackId)?.zone ?? null;
    case 'newStack':
      return 'battleArea';
    case 'breeding':
      return 'breedingArea';
  }
}

/** Put a card onto the top of a stack: modifier inheritance from the old top, stack suspension stays. */
function stackOnTop(
  stack: Stack,
  card: CardInstance,
  carried: boolean,
  ctx: ReducerContext,
): Stack {
  const prevTop = stack.cards.at(-1);
  if (!prevTop) return { ...stack, cards: [card], suspended: carried };
  const r = inheritModifiers(card, prevTop, printedColors(ctx, prevTop.cardId));
  return { ...stack, cards: [...stack.cards.slice(0, -1), r.prevTop, r.incoming] };
}

const newStack = (p: PlayerState, card: CardInstance, carried: boolean): Stack => ({
  id: makeStackId(p, card.uid),
  cards: [card],
  linked: [],
  suspended: carried,
});

export type PlaceResult = { player: PlayerState; createdStackId?: string } | { rejected: string };

/** Place an already removed (and already face/modifier-adjusted) card. */
export function placeCard(
  p: PlayerState,
  card: CardInstance,
  to: MoveTarget,
  carried: boolean,
  ctx: ReducerContext,
): PlaceResult {
  switch (to.kind) {
    case 'pile':
      return {
        player: {
          ...p,
          [to.zone]: insertIntoPile(p[to.zone], card, to.zone, to.position, to.index),
        },
      };
    case 'stack': {
      const hit = findStack(p, to.stackId);
      if (!hit) return { rejected: 'unknown-stack' };
      const { stack } = hit;
      const next =
        to.position === 'top' || stack.cards.length === 0
          ? stackOnTop(stack, card, carried, ctx)
          : { ...stack, cards: [card, ...stack.cards] };
      return { player: replaceStack(p, stack.id, next) };
    }
    case 'newStack': {
      const s = newStack(p, card, carried);
      const at =
        to.index === undefined ? p.battleArea.length : clamp(to.index, p.battleArea.length);
      return {
        player: { ...p, battleArea: [...p.battleArea.slice(0, at), s, ...p.battleArea.slice(at)] },
        createdStackId: s.id,
      };
    }
    case 'breeding': {
      if (p.breedingArea)
        return { player: { ...p, breedingArea: stackOnTop(p.breedingArea, card, carried, ctx) } };
      const s = newStack(p, card, carried);
      return { player: { ...p, breedingArea: s }, createdStackId: s.id };
    }
  }
}

/** Same container → plain reorder (approved divergence #26: no legacy re-append / 10 ms / facing hacks). */
function reorder(
  p: PlayerState,
  found: Found,
  to: MoveTarget,
  faceUp: boolean | undefined,
): PlaceResult | null {
  const card =
    faceUp === undefined || faceUp === found.card.faceUp ? found.card : { ...found.card, faceUp };
  if (to.kind === 'pile' && found.zone === to.zone) {
    const rest = p[to.zone].filter((_, k) => k !== found.index);
    return {
      player: { ...p, [to.zone]: insertIntoPile(rest, card, to.zone, to.position, to.index) },
    };
  }
  if (found.zone !== 'battleArea' && found.zone !== 'breedingArea') return null;
  if (found.linked) return null;
  const { stack } = findStack(p, found.stackId)!;
  const sameStack =
    (to.kind === 'stack' && to.stackId === stack.id) ||
    (to.kind === 'breeding' && found.zone === 'breedingArea');
  if (sameStack) {
    const rest = stack.cards.filter((_, k) => k !== found.index);
    const top = to.kind === 'breeding' || to.position === 'top';
    return {
      player: replaceStack(p, stack.id, {
        ...stack,
        cards: top ? [...rest, card] : [card, ...rest],
      }),
    };
  }
  // A lone card in the battle area dropped on a new position: the stack itself moves (keeps id and suspension).
  if (
    to.kind === 'newStack' &&
    found.zone === 'battleArea' &&
    stack.cards.length === 1 &&
    stack.linked.length === 0
  ) {
    const others = p.battleArea.filter((s) => s.id !== stack.id);
    const at = to.index === undefined ? others.length : clamp(to.index, others.length);
    const moved = card === found.card ? stack : { ...stack, cards: [card] };
    return { player: { ...p, battleArea: [...others.slice(0, at), moved, ...others.slice(at)] } };
  }
  return null;
}

/**
 * Move one card (legacy server `updateBoardStateForCardMove` / `updateBoardStateForStackMove` merged):
 * remove → token destruction → modifier reset → facing → auto-SICK → place (with stacking inheritance).
 */
export function moveOne(
  p: PlayerState,
  uid: string,
  to: MoveTarget,
  faceUp: boolean | undefined,
  ctx: ReducerContext,
): PlaceResult {
  const found = findCard(p, uid);
  if (!found) return { rejected: 'unknown-card' };
  const toZone = targetZone(p, to);
  if (!toZone) return { rejected: to.kind === 'stack' ? 'unknown-stack' : 'unknown-zone' };
  const same = reorder(p, found, to, faceUp);
  if (same) return same;

  const { player, carried } = removeCard(p, found);
  if (destroysToken(toZone) && isToken(ctx, found.card.cardId)) return { player };

  let card = found.card;
  if (resetsModifiers(toZone))
    card = { ...card, modifiers: defaultModifiers(printedColors(ctx, card.cardId)) };
  const face = faceUp ?? faceUpAfterMove(found.zone, toZone, card.faceUp);
  if (face !== card.faceUp) card = { ...card, faceUp: face };
  // Auto-SICK (divergence #119): hand → new battle-area stack, face up, Digimon / tamer with DP without ＜Rush＞.
  if (
    found.zone === 'hand' &&
    to.kind === 'newStack' &&
    card.faceUp &&
    entersSick(resolveCard(ctx, card.cardId))
  )
    card = { ...card, modifiers: withSickMarker(card.modifiers) };
  return placeCard(player, card, to, carried, ctx);
}
