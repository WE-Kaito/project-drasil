import type { Card } from '../types/card';
import type { CardInstance } from '../types/state';

/**
 * One digivolution source whose inherited effect the details view lists under "DIGIVOLUTION
 * CARDS" (legacy `InheritedCardInfo` { id, name, level, effect }): the instance uid and its
 * catalog card (name, level and `inheritedEffect` come from it).
 */
export interface InheritedSource {
  uid: string;
  card: Card;
}

type Lookup = (cardId: string) => Card | undefined;

/** Shared empty result, so "nothing inherited" is one stable reference. */
export const NO_INHERITED_SOURCES: readonly InheritedSource[] = Object.freeze([]);

/**
 * Legacy `Card.tsx` `topCardInfo(locationCards)`: every card except the last one (the top of a
 * stack; arrays are bottom → top) that is face up and has an inherited effect, nearest the top
 * first (the old `.reverse()`). Fewer than two cards → none. No de-duplication: two copies of the
 * same card list twice. Cards missing from the catalog have no effect text and are skipped.
 */
export function inheritedSources(
  cards: readonly CardInstance[],
  catalog: Lookup,
): readonly InheritedSource[] {
  if (cards.length <= 1) return NO_INHERITED_SOURCES;
  const out: InheritedSource[] = [];
  for (let i = cards.length - 2; i >= 0; i--) {
    const c = cards[i]!;
    if (!c.faceUp) continue;
    const card = catalog(c.cardId);
    if (card?.inheritedEffect) out.push({ uid: c.uid, card });
  }
  return out.length ? out : NO_INHERITED_SOURCES;
}

/**
 * Legacy "LINKED CARDS" box (`Card.tsx` `topCardInfoLink` + `EffectCard.tsx` `LinkEffectCard`):
 * the summed `linkDP` and the `linkEffect` texts joined by line breaks, last attached first.
 */
export interface LinkedCardsInfo {
  /** Sum of the linked cards' `linkDP` (missing → 0). */
  dp: number;
  /** `linkEffect` per linked card (missing → ""), joined with "\n". */
  effect: string;
}

/**
 * Every face-up linked card counts; face-down ones are skipped so their text never leaks (human
 * 2026-11-06, legacy had no face filter, divergence #98). A card missing from the catalog adds 0
 * DP and an empty line. No face-up linked cards → null (no box).
 */
export function linkedCardsInfo(
  linked: readonly CardInstance[],
  catalog: Lookup,
): LinkedCardsInfo | null {
  const open = linked.filter((c) => c.faceUp);
  if (!open.length) return null;
  const cards = [...open].reverse().map((c) => catalog(c.cardId));
  return {
    dp: cards.reduce((sum, card) => sum + (card?.linkDP ?? 0), 0),
    effect: cards.map((card) => card?.linkEffect ?? '').join('\n'),
  };
}
