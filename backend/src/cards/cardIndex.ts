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
import { getCards, getEtag } from './cardStore';

interface Derived {
  etag: string;
  index: CardIndex;
  starters: StarterDeckDto[] | null;
  traits: string[] | null;
}

let derived: Derived | null = null;

/** Lookup tables over the current card set, rebuilt only when the card store's ETag changes. */
function current(): Derived | null {
  const etag = getEtag();
  const cards = getCards();
  if (etag === null || cards === null) return null;
  if (derived?.etag !== etag)
    derived = { etag, index: indexCards(cards), starters: null, traits: null };
  return derived;
}

/** Card index for deck statistics and default covers, or null before the first card load. */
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
