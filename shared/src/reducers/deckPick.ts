import { STARTER_DECKS, type StarterDeckId } from '../data/starterDecks';
import type { DeckPickResolution } from '../types/gameRoom';
import type { Seat } from '../types/state';

/**
 * The fixed Starter Quick Play matchups (human 2026-11-07, ADR-066), newest first (human
 * 2026-11-08: Seven Code vs Gaiamon added on top; 2026-12-24: ST-25 vs ST-26 on top). The order
 * inside a pair is the display order (left, right) of the deck-pick stage; the list order is the
 * info dialog's.
 */
export const STARTER_MATCHUPS: readonly (readonly [StarterDeckId, StarterDeckId])[] = [
  ['starter-rubeusdramon', 'starter-yukinamon'], // ST-25 vs ST-26
  ['starter-eater', 'starter-hudie'], // Eater vs Hudie
  ['starter-seven-code', 'starter-gaiamon'], // Seven Code vs Gaiamon
  ['starter-digimon-beatbreak', 'starter-digimon-data-squad'], // ST-23 vs ST-24
  ['starter-protector-of-light', 'starter-hero-of-hope'], // ST-20 vs ST-21
  ['starter-vortex-warriors', 'starter-fable-waltz'], // ST-18 vs ST-19
  ['starter-dragon-of-courage', 'starter-wolf-of-friendship'], // ST-15 vs ST-16
  ['starter-beelzemon', 'starter-double-typhoon'], // ST-14 vs ST-17
  ['starter-jesmon', 'starter-ragnaloardmon'], // ST-12 vs ST-13
  ['starter-ultimate-ancient-dragon', 'starter-parallel-world-tactician'], // ST-9 vs ST-10
  ['starter-gallantmon', 'starter-ulforceveedramon'], // ST-7 vs ST-8
];

export const isKnownStarterDeckId = (value: unknown): value is StarterDeckId =>
  STARTER_DECKS.some((d) => d.id === value);

/**
 * The matchup index for a uniform `rand` in [0, n) (`n` = `STARTER_MATCHUPS.length`), avoiding
 * `current` when given: then `rand` must be in [0, n - 1) and the indices above `current` shift by
 * one, so every other matchup is equally likely and `current` never returns.
 */
export function nextMatchup(current: number | null, rand: number): number {
  const n = STARTER_MATCHUPS.length;
  if (current === null) return ((rand % n) + n) % n;
  const r = ((rand % (n - 1)) + (n - 1)) % (n - 1);
  return r >= current ? r + 1 : r;
}

/**
 * The decks both seats play once both locked their choice. Different decks: each its own.
 * The same deck: `coin` (server randomness) decides which seat gets the first deck of `matchup`;
 * the other seat the second one, `forced: true`.
 */
export function resolveDeckPick(
  matchup: readonly [StarterDeckId, StarterDeckId],
  chosen: readonly [StarterDeckId, StarterDeckId],
  coin: Seat,
): DeckPickResolution {
  if (chosen[0] !== chosen[1]) return { decks: [chosen[0], chosen[1]], forced: false };
  const decks: [StarterDeckId, StarterDeckId] =
    coin === 0 ? [matchup[0], matchup[1]] : [matchup[1], matchup[0]];
  return { decks, forced: true };
}
