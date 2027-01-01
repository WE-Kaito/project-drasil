/*
 * Deck formats (human 2026-11-09, ADR-080). Which formats a deck may play is a pure function of its
 * two lists and the card set; the backend computes it on every deck write and stores it on the
 * deck row (`allowed_formats`), the lobby rooms decide with the stored value. Every format shares
 * the base deck rule `deckReadiness` checked before (main deck exactly 50 cards; the egg deck size
 * is a save rule, not a format rule):
 *
 * - `standard`: base rule + ban / restriction list (`violatesRestrictions`) — exactly the old
 *   "ready" check (`deckReadiness` = `ready`).
 * - `unlimited`: base rule only.
 * - `highlander`: base rule + every base card number (the part before `_`, as the ban list counts)
 *   at most once over main and egg deck — no exemption for "any number of copies" cards — + the
 *   ban / restriction list.
 * - `pauper`: base rule + every main and egg entry has rarity C or U (the entry's card as the game
 *   resolves it: exact id, else its base art; an unknown card has no rarity and fails) + the ban /
 *   restriction list.
 *
 * A deck with a custom card (any `CUSTOM-…` entry, approved or not) plays none of them (human
 * 2027-01-01, ADR-096); only the room format "Unlimited + Custom Cards" takes it
 * (`lobbyDeckEligible`).
 */
import { deckHasCustomCards } from '../customCards/ids';
import { resolveCard, type CardIndex } from './resolveCard';
import { violatesRestrictions } from './readiness';
import { MAX_MAIN, type DeckLists } from './rules';
import type { CardRarity } from '../types/card';

/** In display order (deck tile icons top to bottom, format selects). */
export const DECK_FORMATS = ['standard', 'unlimited', 'highlander', 'pauper'] as const;

export type DeckFormat = (typeof DECK_FORMATS)[number];

export const isDeckFormat = (value: unknown): value is DeckFormat =>
  typeof value === 'string' && (DECK_FORMATS as readonly string[]).includes(value);

export const DECK_FORMAT_LABEL: Record<DeckFormat, string> = {
  standard: 'Standard',
  unlimited: 'Unlimited',
  highlander: 'Highlander',
  pauper: 'Pauper',
};

/** One-line rule summary (format selects' helper text). */
export const DECK_FORMAT_DESCRIPTION: Record<DeckFormat, string> = {
  standard: 'Ban list enabled',
  unlimited: 'No ban list',
  highlander: 'Each card number only once',
  pauper: 'Only C / U rarity',
};

/** Rarities a pauper deck may hold. */
export const PAUPER_RARITIES: ReadonlySet<CardRarity> = new Set(['C', 'U']);

/** Why a deck may not play a format; checked in this order. */
export type FormatBlock = 'custom' | 'incomplete' | 'banlist' | 'duplicates' | 'rarity';

export const FORMAT_BLOCK_TEXT: Record<FormatBlock, string> = {
  custom: 'custom cards',
  incomplete: 'main deck not 50 cards',
  banlist: 'banned / restricted cards',
  duplicates: 'duplicate cards',
  rarity: 'rare cards',
};

/** The base rule of every format: the main deck has exactly `MAX_MAIN` cards. */
export const isMainDeckComplete = (deck: { main: readonly string[] }): boolean =>
  deck.main.length === MAX_MAIN;

/** True when some base card number (part before `_`) appears more than once over both lists. */
export function hasDuplicateNumbers(deck: DeckLists): boolean {
  const seen = new Set<string>();
  for (const id of [...deck.main, ...deck.egg]) {
    const base = id.split('_')[0]!;
    if (seen.has(base)) return true;
    seen.add(base);
  }
  return false;
}

/** True when every entry's card (as the game resolves it) has a pauper rarity. */
export function onlyPauperRarities(deck: DeckLists, index: CardIndex): boolean {
  return [...deck.main, ...deck.egg].every((id) => {
    const rarity = resolveCard(index, id).rarity;
    return rarity !== null && rarity !== undefined && PAUPER_RARITIES.has(rarity);
  });
}

/**
 * The checks of `format` that need no card data, in order; null when they pass. Pauper's rarity
 * check needs the card set and is not part of it.
 */
function listBlock(format: DeckFormat, deck: DeckLists): FormatBlock | null {
  if (deckHasCustomCards(deck)) return 'custom';
  if (!isMainDeckComplete(deck)) return 'incomplete';
  if (format !== 'unlimited' && violatesRestrictions(deck.main, deck.egg)) return 'banlist';
  if (format === 'highlander' && hasDuplicateNumbers(deck)) return 'duplicates';
  return null;
}

/** Why `deck` may not play `format` with this card set, or null when it may. */
export function formatBlock(
  format: DeckFormat,
  deck: DeckLists,
  index: CardIndex,
): FormatBlock | null {
  const block = listBlock(format, deck);
  if (block !== null) return block;
  if (format === 'pauper' && !onlyPauperRarities(deck, index)) return 'rarity';
  return null;
}

/** The formats `deck` may play, in `DECK_FORMATS` order. */
export function allowedFormats(deck: DeckLists, index: CardIndex): DeckFormat[] {
  return DECK_FORMATS.filter((format) => formatBlock(format, deck, index) === null);
}

/**
 * Short reason for a format missing from a deck's stored `allowed`, without the card set (deck
 * tiles): the first failing list check, else `rarity` for pauper. Null when the format is allowed
 * (or no reason is known).
 */
export function formatBlockReason(
  format: DeckFormat,
  deck: DeckLists,
  allowed: readonly DeckFormat[],
): FormatBlock | null {
  if (allowed.includes(format)) return null;
  return listBlock(format, deck) ?? (format === 'pauper' ? 'rarity' : null);
}

/** A stored / received list, cleaned: known formats only, each once, in `DECK_FORMATS` order. */
export function normalizeFormats(value: unknown): DeckFormat[] {
  if (!Array.isArray(value)) return [];
  return DECK_FORMATS.filter((format) => value.includes(format));
}
