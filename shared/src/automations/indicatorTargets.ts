/**
 * Attack / effect targeting (human 2026-10-27, ADR-049). An `Indicator.toCardId` is either a card
 * uid or a zone marker: a stable id for one seat's whole zone, `zone:<seat>:<zone>`. The board
 * registers the zone's element under that id in its card registry, so the indicator layer draws
 * to it like to a card. Card uids are UUIDs and never start with `zone:`.
 *
 * Which ids a source may aim at is a pure function of the state (the board highlights them, the
 * tests pin them); the reducer does not enforce it (manual simulator).
 */
import type { GameState, Indicator, Seat } from '../types/state';

export type MarkerZone = 'security' | 'trash' | 'battleArea';

const MARKER_ZONES: readonly MarkerZone[] = ['security', 'trash', 'battleArea'];
const PREFIX = 'zone:';

/** The marker id of `seat`'s `zone`, e.g. `zone:1:security`. */
export function zoneMarkerId(seat: Seat, zone: MarkerZone): string {
  return `${PREFIX}${seat}:${zone}`;
}

export function isZoneMarker(id: string): boolean {
  return parseZoneMarker(id) !== null;
}

/** `{ seat, zone }` of a marker id, null for anything else (card uids). */
export function parseZoneMarker(id: string): { seat: Seat; zone: MarkerZone } | null {
  if (!id.startsWith(PREFIX)) return null;
  const [seat, zone, ...rest] = id.slice(PREFIX.length).split(':');
  if (rest.length > 0 || (seat !== '0' && seat !== '1')) return null;
  if (!MARKER_ZONES.includes(zone as MarkerZone)) return null;
  return { seat: Number(seat) as Seat, zone: zone as MarkerZone };
}

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** True when `uid` is the top card of one of `seat`'s battle-area stacks (the menu's source). */
export function isBattleTopCard(state: GameState, seat: Seat, uid: string): boolean {
  return state.players[seat].battleArea.some((s) => s.cards.at(-1)?.uid === uid);
}

/**
 * "Attack…": the top card of every opponent battle-area stack, and the opponent's security
 * stack as a whole (its marker, also while it is empty: an attack on an empty security is a
 * direct attack).
 */
export function attackTargets(state: GameState, seat: Seat): string[] {
  const opp = other(seat);
  const out: string[] = [];
  for (const s of state.players[opp].battleArea) {
    const top = s.cards.at(-1);
    if (top) out.push(top.uid);
  }
  out.push(zoneMarkerId(opp, 'security'));
  return out;
}

/**
 * "Use effect on…": every individual card of either seat on the board — battle-area and breeding
 * stack cards (every card of a stack), linked cards, security cards, hand cards (the opponent's
 * stay face down: the target is the card, never its face) and revealed cards — plus both trashes
 * and both battle areas as a whole. Not the deck / egg deck, not single trash cards (the trash is
 * aimed at as a pile), never the source card itself.
 */
export function effectTargets(state: GameState, sourceUid: string): string[] {
  const out: string[] = [];
  for (const seat of [0, 1] as const) {
    const p = state.players[seat];
    const stacks = p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;
    for (const s of stacks) for (const c of [...s.cards, ...s.linked]) out.push(c.uid);
    for (const c of [...p.security, ...p.hand, ...p.reveal]) out.push(c.uid);
    out.push(zoneMarkerId(seat, 'trash'), zoneMarkerId(seat, 'battleArea'));
  }
  return out.filter((id) => id !== sourceUid);
}

/** The ids `kind` from `sourceUid` (owned by `seat`) may aim at. */
export function indicatorTargets(
  state: GameState,
  seat: Seat,
  kind: Indicator['kind'],
  sourceUid: string,
): string[] {
  return kind === 'attack' ? attackTargets(state, seat) : effectTargets(state, sourceUid);
}
