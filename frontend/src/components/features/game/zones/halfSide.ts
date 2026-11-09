import { createContext, use } from 'react';

/**
 * Which half a read-only (opponent-style) zone renders (ADR-081): `top` — the other seat, mirrored
 * vertically (the opponent half, as always); `bottom` — the seat at the bottom, for spectators,
 * whose both halves are read-only. Set by `PlayerHalf`; the zones read the seat, sleeves, stack
 * badges, orientation details and test ids from it. A context, not props: the zone components
 * stay plain `ComponentType`s in the half's zone table.
 */
export type HalfSide = 'top' | 'bottom';

export const HalfSideContext = createContext<HalfSide>('top');

export const useHalfSide = (): HalfSide => use(HalfSideContext);

/** Test-id prefix of a read-only half: `opp-…` on top, `spec-…` for the spectator's bottom half. */
export const halfPrefix = (side: HalfSide) => (side === 'top' ? 'opp' : 'spec');
