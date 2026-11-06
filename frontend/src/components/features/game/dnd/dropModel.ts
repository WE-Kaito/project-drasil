/**
 * dnd-kit zone model (ADR-038), as pure data: what is being dragged (`DragSource`), where it is
 * dropped (`DropTarget`) and the resulting action. The board computes positional details (new stack
 * index, hand index) from the DOM at drop time and passes them in; everything else lives here.
 */
import type { MoveTarget, PileZone, Seat } from '@drasil/shared';
import type { ClientAction } from '../../../../colyseus/relayTypes';

export type DragSource =
  /** One card from anywhere; `linked` = attached sideways to `stackId`. */
  | { kind: 'card'; uid: string; zone: string; stackId?: string; linked?: boolean }
  /** Stack drag (picked up by holding a card drag over its own stack): `cards[0..sliceIndex]`. */
  | { kind: 'stack'; stackId: string; sliceIndex: number; topUid: string };

export type DropTarget =
  | { kind: 'battle' }
  | { kind: 'stack'; stackId: string; position: 'top' | 'bottom' }
  | { kind: 'link'; stackId: string }
  | { kind: 'breeding' }
  | { kind: 'pile'; zone: Exclude<PileZone, 'security'>; position: 'top' | 'bottom' }
  /** The security pile (top) or its under zone, which lies to the RIGHT of the pile. */
  | { kind: 'security'; position: 'top' | 'bottom' };

export type DropResult =
  | { kind: 'action'; action: ClientAction }
  | { kind: 'invalid'; reason: 'not-linkable' | 'stack-not-accepted' | 'wrong-pile' };

export interface DropContext {
  seat: Seat;
  /** New-stack index (battle) or insert index (hand), computed from the pointer. */
  index?: number;
  /** Whether the dragged card may attach sideways (appmon stages). */
  linkable: boolean;
  /**
   * Pile type guard (divergence #95): whether the dragged card may go into a pile (no egg into
   * the deck, only eggs into the egg deck). Omitted = every pile fits.
   */
  fits?: (zone: PileZone) => boolean;
}

/** Legacy droppable `accept` lists: stacks may go to the field, the breeding area and the trash. */
const STACK_PILES: readonly string[] = ['trash'];

/** `moveCard`, or `detachLinked` for a card attached sideways (same target semantics). */
export function cardMove(
  source: Extract<DragSource, { kind: 'card' }>,
  seat: Seat,
  to: MoveTarget,
  faceUp?: boolean,
): ClientAction {
  const base = { seat, uid: source.uid, to, ...(faceUp === undefined ? {} : { faceUp }) };
  return source.linked ? { type: 'detachLinked', ...base } : { type: 'moveCard', ...base };
}

/**
 * Choose mode (ADR-052, human 2026-10-29): several cards in selection order to one target as one
 * `moveCards`. The first selected card ends up highest in the moved block: onto the top of a deck /
 * egg deck / security / trash the cards are placed last-selected first; to a bottom, the hand and
 * the battle area (one new stack per card) they are placed in selection order.
 */
export function cardsMove(
  selected: readonly string[],
  seat: Seat,
  to: MoveTarget,
  faceUp?: boolean,
): ClientAction {
  const ontoTop = to.kind === 'pile' && to.position === 'top' && STACKED_PILES.includes(to.zone);
  const uids = ontoTop ? [...selected].reverse() : [...selected];
  return { type: 'moveCards', seat, uids, to, ...(faceUp === undefined ? {} : { faceUp }) };
}

/** Piles whose top the next placed card covers (hand / reveal append side by side instead). */
const STACKED_PILES: readonly string[] = ['deck', 'eggDeck', 'security', 'trash'];

export function pileTarget(zone: PileZone, position: 'top' | 'bottom', index?: number): MoveTarget {
  return index === undefined
    ? { kind: 'pile', zone, position }
    : { kind: 'pile', zone, position, index };
}

export function dropToAction(
  source: DragSource,
  target: DropTarget,
  { seat, index, linkable, fits }: DropContext,
): DropResult | null {
  if (source.kind === 'stack') {
    const move = (to: MoveTarget): DropResult => ({
      kind: 'action',
      action: {
        type: 'moveStack',
        seat,
        stackId: source.stackId,
        sliceIndex: source.sliceIndex,
        to,
      },
    });
    switch (target.kind) {
      case 'battle':
        return move(index === undefined ? { kind: 'newStack' } : { kind: 'newStack', index });
      case 'stack':
        if (target.stackId === source.stackId) return null;
        return move({ kind: 'stack', stackId: target.stackId, position: target.position });
      case 'breeding':
        return move({ kind: 'breeding' });
      case 'pile':
        return STACK_PILES.includes(target.zone)
          ? move(pileTarget(target.zone, target.position))
          : { kind: 'invalid', reason: 'stack-not-accepted' };
      case 'link':
      case 'security':
        return { kind: 'invalid', reason: 'stack-not-accepted' };
    }
  }

  const act = (to: MoveTarget): DropResult => ({
    kind: 'action',
    action: cardMove(source, seat, to),
  });
  switch (target.kind) {
    case 'battle':
      return act(index === undefined ? { kind: 'newStack' } : { kind: 'newStack', index });
    case 'stack':
      return act({ kind: 'stack', stackId: target.stackId, position: target.position });
    case 'link':
      if (source.linked && source.stackId === target.stackId) return null;
      if (!linkable) return { kind: 'invalid', reason: 'not-linkable' };
      return {
        kind: 'action',
        action: { type: 'attachLinked', seat, uid: source.uid, stackId: target.stackId },
      };
    case 'breeding':
      return act({ kind: 'breeding' });
    case 'pile':
      if (fits && !fits(target.zone)) return { kind: 'invalid', reason: 'wrong-pile' };
      return act(
        pileTarget(target.zone, target.position, target.zone === 'hand' ? index : undefined),
      );
    case 'security':
      // Like a stack: onto the pile = top, its under zone = bottom; security cards land face down.
      return {
        kind: 'action',
        action: cardMove(source, seat, pileTarget('security', target.position), false),
      };
  }
}

/** Stable droppable / draggable ids. */
export const dropId = (t: DropTarget): string => {
  switch (t.kind) {
    case 'battle':
    case 'breeding':
      return t.kind;
    case 'security':
      return `security:${t.position}`;
    case 'stack':
      return `stack-${t.position}:${t.stackId}`;
    case 'link':
      return `link:${t.stackId}`;
    case 'pile':
      return `pile:${t.zone}:${t.position}`;
  }
};
export const dragId = (s: DragSource): string =>
  s.kind === 'card' ? `card:${s.uid}` : `slice:${s.stackId}:${s.sliceIndex}`;

/**
 * Insert index among `centers` (left → right x centres of the existing items) for pointer `x`.
 * `selfIndex`: the dragged item's own position when it is removed before the insert (reorder).
 */
export function insertIndex(centers: readonly number[], x: number, selfIndex = -1): number {
  let n = 0;
  centers.forEach((c, i) => {
    if (i !== selfIndex && c < x) n++;
  });
  return n;
}
