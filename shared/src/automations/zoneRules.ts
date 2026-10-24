import type { PileZone } from '../types/state';

/** Every zone a card can be in, for the face / reset / token rules. */
export type ZoneKind = PileZone | 'battleArea' | 'breedingArea';

/**
 * Legacy server `shouldResetModifiersOnMove`: hand, deck, eggDeck, trash. NOT security (the legacy
 * client also reset on security, the server did not; the server state is what both players saw, #29).
 */
export const RESET_MODIFIER_ZONES: ReadonlySet<ZoneKind> = new Set([
  'hand',
  'deck',
  'eggDeck',
  'trash',
]);

/** Legacy server `DESTROY_TOKEN_LOCATIONS`: a token moved here is removed from the game. */
export const DESTROY_TOKEN_ZONES: ReadonlySet<ZoneKind> = new Set([
  'hand',
  'deck',
  'eggDeck',
  'trash',
  'security',
  'breedingArea',
]);

export const resetsModifiers = (zone: ZoneKind): boolean => RESET_MODIFIER_ZONES.has(zone);
export const destroysToken = (zone: ZoneKind): boolean => DESTROY_TOKEN_ZONES.has(zone);
