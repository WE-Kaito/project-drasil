import { STARTER_DECKS, type Card } from '@drasil/shared';

/** Numbers of the Digimon Alysion cards (the extra upstream list, ADR-093): BD / SD / ED sets. */
const ALYSION_NUMBER = /^(BD|SD|ED)\d/;

/** Every card id a starter deck holds (main deck, egg deck and cover). */
const STARTER_CARD_IDS: ReadonlySet<string> = new Set(
  STARTER_DECKS.flatMap((deck) => [
    deck.coverCardNumber,
    ...deck.main.map((entry) => entry.card),
    ...deck.egg.map((entry) => entry.card),
  ]),
);

/**
 * Whether the card belongs to the card set we serve (human 2026-12-31, ADR-093 revision): of the
 * Alysion cards only the ones a starter deck holds (ST-25 / ST-26, 20 ids today); every other card
 * always. Applied to what a sync stores and to the rows loaded at boot (rows are never deleted,
 * so Alysion cards stored before this rule stay in the table and are left out here).
 */
export const isOfferedCard = (card: Pick<Card, 'uniqueCardNumber'>) =>
  !ALYSION_NUMBER.test(card.uniqueCardNumber) || STARTER_CARD_IDS.has(card.uniqueCardNumber);
