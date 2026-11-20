import {
  STARTER_DECKS,
  allowedFormats,
  cardSetTraits,
  deckStatistics,
  expandDeck,
  indexCards,
  type CardIndex,
  type StarterDeckDto,
} from '@drasil/shared';
import { approvedCustomCardsVersion, getApprovedCustomCards } from '../customCards/approvedCards';
import { getCards, getEtag } from './cardStore';

interface Derived {
  etag: string;
  /** `approvedCustomCardsVersion` the index was built with (ADR-091). */
  customVersion: number;
  index: CardIndex;
  starters: StarterDeckDto[] | null;
  traits: string[] | null;
}

let derived: Derived | null = null;

/**
 * Lookup tables over the current card set plus the approved custom cards (ADR-091), rebuilt only
 * when the card store's ETag or the custom card set changes. Starters and traits stay upstream-only
 * (they hold no custom card).
 */
function current(): Derived | null {
  const etag = getEtag();
  const cards = getCards();
  if (etag === null || cards === null) return null;
  const customVersion = approvedCustomCardsVersion();
  if (derived?.etag !== etag) {
    derived = {
      etag,
      customVersion,
      index: indexCards([...cards, ...getApprovedCustomCards()]),
      starters: null,
      traits: null,
    };
  } else if (derived.customVersion !== customVersion) {
    derived = {
      ...derived,
      customVersion,
      index: indexCards([...cards, ...getApprovedCustomCards()]),
    };
  }
  return derived;
}

/**
 * Card index (upstream + approved custom cards) for deck statistics, formats, default covers and
 * the game rooms' card lookup, or null before the first card load.
 */
export const getCardIndex = (): CardIndex | null => current()?.index ?? null;

/** The starter decks with statistics and formats (ADR-080), cached per card set; null before the first load. */
export function getStarterDtos(): StarterDeckDto[] | null {
  const state = current();
  if (!state) return null;
  state.starters ??= STARTER_DECKS.map((deck) => {
    const main = expandDeck(deck.main);
    const egg = expandDeck(deck.egg);
    return {
      id: deck.id,
      ownerId: null,
      name: deck.name,
      main,
      egg,
      coverCardNumber: deck.coverCardNumber,
      mainSleeveId: deck.mainSleeveId,
      eggSleeveId: deck.eggSleeveId,
      statistics: deckStatistics(main, egg, state.index),
      allowedFormats: allowedFormats({ main, egg }, state.index),
    };
  });
  return state.starters;
}

/** Every trait of the card set (`cardSetTraits`, ADR-082), cached per card set; null before the first load. */
export function getCardSetTraits(): string[] | null {
  const state = current();
  if (!state) return null;
  state.traits ??= cardSetTraits(getCards() ?? []);
  return state.traits;
}
