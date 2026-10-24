import type { Card } from '../types/card';
import { findToken } from '../data/tokens';

/** Lookups the pure reducer needs. Passed in, never imported, so the reducer stays free of I/O. */
export interface ReducerContext {
  /** Catalog card by `uniqueCardNumber` (deck cards). */
  catalog: (cardId: string) => Card | undefined;
  /** Token catalog by token id. Defaults to the shared `findToken`. */
  tokenCatalog?: (tokenId: string) => Card | undefined;
}

export const tokenLookup = (ctx: ReducerContext) => ctx.tokenCatalog ?? findToken;

/** Catalog entry of a card instance's `cardId`: token catalog first, then the card catalog. */
export const resolveCard = (ctx: ReducerContext, cardId: string): Card | undefined =>
  tokenLookup(ctx)(cardId) ?? ctx.catalog(cardId);

/** Legacy `uniqueCardNumber.includes("TOKEN")`, now a token-catalog membership test. */
export const isToken = (ctx: ReducerContext, cardId: string): boolean =>
  tokenLookup(ctx)(cardId) !== undefined;

/** Printed colours (legacy `card.color`); empty when the id is unknown. */
export const printedColors = (ctx: ReducerContext, cardId: string): string[] => [
  ...(resolveCard(ctx, cardId)?.color ?? []),
];
