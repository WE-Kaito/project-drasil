import type { CardInstance, GameState, Seat } from '../types/state';

/**
 * "Look at top card" on a seat's own deck / egg deck (human 2026-11-11, divergence #120; shown to
 * the other seat and spectators face down since human 2026-11-12, divergence #125, ADR-085).
 * Transient room metadata beside the action stream, never `GameState`: no action, no reducer, no
 * log line; a snapshot does not carry it (the room re-sends the status on join / reconnect).
 */
export type PeekPile = 'deck' | 'eggDeck';

export const PEEK_PILES: readonly PeekPile[] = ['deck', 'eggDeck'];

/**
 * Client ↔ room: `PilePeekRequest` (seat → room) opens / closes the seat's own look; the room
 * answers every change with `PilePeekStatus` to every connection.
 */
export const GAME_PILE_PEEK = 'pilePeek';

/**
 * Seat → room. `uid`: the top card the seat opened its look on (opening only); the room opens only
 * when it is still the pile's top card, so an in-flight change never opens a stale look. It never
 * leaves the room: the status carries the pile kind only.
 */
export interface PilePeekRequest {
  pile: PeekPile;
  open: boolean;
  uid?: string;
}

/** Which piles a seat looks at. */
export type PilePeekFlags = Record<PeekPile, boolean>;

/** Room → every connection, on join / reconnect / snapshot and on every change. Index = `Seat`. */
export interface PilePeekStatus {
  seats: [PilePeekFlags, PilePeekFlags];
}

export const NO_PILE_PEEK: PilePeekFlags = { deck: false, eggDeck: false };

export const isPeekPile = (value: unknown): value is PeekPile =>
  value === 'deck' || value === 'eggDeck';

export function isPilePeekRequest(value: unknown): value is PilePeekRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isPeekPile(v.pile) &&
    typeof v.open === 'boolean' &&
    (v.uid === undefined || typeof v.uid === 'string')
  );
}

/**
 * Did the pile change in a way that ends a look: another top card (draw, mill, hatch, mulligan,
 * a card moved on top, the card dragged away, the pile emptied, a new game) or a reorder of the
 * same cards (a shuffle, even one that happens to leave the top card in place). A card put under
 * the pile keeps it open. The owner's client and the room derive the end alike.
 */
export function peekEnds(
  peeked: string,
  prev: readonly CardInstance[],
  next: readonly CardInstance[],
): boolean {
  if (next[0]?.uid !== peeked) return true;
  return prev.length === next.length && prev.some((c, i) => c.uid !== next[i]!.uid);
}

/**
 * The looks a committed change ends (room side): every open one whose pile changed (`peekEnds`),
 * every one once the game has a result. `open`: the peeked uid per seat and pile, null = closed.
 */
export function endedPeeks(
  open: readonly [Record<PeekPile, string | null>, Record<PeekPile, string | null>],
  prev: GameState,
  next: GameState,
): { seat: Seat; pile: PeekPile }[] {
  const ended: { seat: Seat; pile: PeekPile }[] = [];
  for (const seat of [0, 1] as const) {
    for (const pile of PEEK_PILES) {
      const uid = open[seat][pile];
      if (!uid) continue;
      const before = prev.players[seat][pile];
      const after = next.players[seat][pile];
      if (next.result !== null || (before !== after && peekEnds(uid, before, after)))
        ended.push({ seat, pile });
    }
  }
  return ended;
}
