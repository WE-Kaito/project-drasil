/**
 * Game state contract (handbook D3). Human-approved; shape changes only via ADR.
 *
 * Derived from the legacy board model (`useGameBoardStates.ts`, `types.ts` BoardState,
 * `GameRoom.java`/`BoardState.java`) with the decided deviations:
 * - one `battleArea` of auto-arranged stacks instead of `Digi1..21` (no tamer slots, no field offset);
 * - appmon/link cards attach sideways to a stack (`Stack.linked`) instead of `Link1..16`;
 * - card instances reference the catalog by id instead of carrying a full card copy;
 * - suspension lives on the stack (legacy: only the top card was tiltable, tilt moved to the new top).
 *
 * Added by ADR-063 (human 2026-11-07): `result`, the end of a game (finishing blow admitted or a
 * surrender). Set by actions, cleared only by a rematch; it blocks no action (manual simulator).
 * ADR-063 revision (human 2026-11-07, #105): two more `GameResult.reason` values, `left` (a seat
 * left the running online game) and `timeout` (inactivity countdown expired), both set by the
 * relay-only `forfeit`; a value extension, the shape is unchanged.
 *
 * Pure data: no classes, no functions, JSON-serialisable. Time and randomness never live here; they
 * arrive as action fields (handbook G1).
 */

/** Player seat. Seat 0 is the room creator; in the single-player test mode seat 1 is an empty PlayerState. */
export type Seat = 0 | 1;

/** Legacy `phase` on GameRoom: UNSUSPEND | DRAW | BREEDING | MAIN (initial BREEDING). */
export type Phase = 'UNSUSPEND' | 'DRAW' | 'BREEDING' | 'MAIN';

/** Legacy `bootStage`: 0 CLEAR, 1 SHOW_STARTING_PLAYER, 2 MULLIGAN, 3 GAME_IN_PROGRESS. */
export type BootStage = 0 | 1 | 2 | 3;

/** Legacy `CardModifiers` (plusDp, plusSecurityAttacks, keywords, colors). `colors` defaults to the printed colours. */
export interface Modifiers {
  plusDp: number;
  plusSecurityAttacks: number;
  /** Battle keywords incl. the special markers SICK / TAUNT / IMMUNE (max 10 tags besides the markers; legacy 6). */
  keywords: string[];
  /** Effective colours (legacy max 3). */
  colors: string[];
}

/** One physical card on the board. Legacy `GameCard` minus the catalog copy. */
export interface CardInstance {
  /** Legacy `id` (UUID). Created server-side (setup action / createToken) — never on the client. */
  uid: string;
  /** Catalog `uniqueCardNumber`, or a token id from the token catalog (legacy `uniqueCardNumber` containing "TOKEN"). */
  cardId: string;
  /** Legacy `isFaceUp`. In hand it means "shown to the opponent". */
  faceUp: boolean;
  /** Legacy `modifiers`. Reset when entering hand/deck/eggDeck/trash (automation). */
  modifiers: Modifiers;
  /** Seat that owns the physical card (tokens belong to the seat that created them). */
  owner: Seat;
}

/**
 * A stack on the battle area or in the breeding area. Replaces legacy `DigiN` / `Link N` / `BreedingArea` arrays.
 * `cards[0]` is the bottom (oldest digivolution source), `cards[cards.length - 1]` is the top (legacy DigiN order).
 */
export interface Stack {
  id: string;
  cards: CardInstance[];
  /** Appmon/link cards attached sideways, half under the stack. Replaces legacy `Link1..16`. Order = attach order. */
  linked: CardInstance[];
  /** Legacy `isTilted` of the top card. Suspend/unsuspend acts on the whole stack. */
  suspended: boolean;
}

/** Everything one seat owns. Legacy `my*` / `player1*` fields. */
export interface PlayerState {
  /** Legacy `Hand`. Order = hand order (left → right). */
  hand: CardInstance[];
  /** Legacy `DeckField`. `[0]` is the top; draw takes `[0]`. */
  deck: CardInstance[];
  /** Legacy `EggDeck`. `[0]` is the top; hatch takes `[0]`. */
  eggDeck: CardInstance[];
  /** Legacy `Security`. `[0]` is the top; "bottom" is the last element. */
  security: CardInstance[];
  /** Legacy `Trash`. Append; the top is the last element. */
  trash: CardInstance[];
  /** Legacy `Reveal`. Transient, face up; reveal is blocked while the opponent's reveal is non-empty. */
  reveal: CardInstance[];
  /** Legacy `BreedingArea`. One stack or empty. */
  breedingArea: Stack | null;
  /** Replaces legacy `Digi1..21` (Digimon + tamer/option slots). Order = arrangement order (left → right). */
  battleArea: Stack[];
}

/** Attack / effect arrow between two cards (handbook D11). Both players see the same indicators. */
export interface Indicator {
  id: string;
  /** `CardInstance.uid` of the source (top card of a stack). */
  fromCardId: string;
  /** `CardInstance.uid` of the target, or a zone marker uid for security attacks. */
  toCardId: string;
  kind: 'attack' | 'effect';
}

/** Legacy `cardIdWithEffect` (2.6 s) / `cardIdWithTarget` (3.5 s) pulses, made shared state so both players see them. */
export interface Highlight {
  cardId: string;
  kind: 'effect' | 'target';
}

/** Legacy `myAttackPhase` / `opponentAttackPhase` ("WHEN ATTACKING" | "COUNTER＋BLOCK" | "RESOLVE ATTACK"). */
export interface AttackPhase {
  seat: Seat;
  step: 'WHEN_ATTACKING' | 'COUNTER_BLOCK' | 'RESOLVE_ATTACK';
}

/**
 * How a game ended (human 2026-11-07, ADR-063): the defender admitted a finishing blow, a seat
 * surrendered, or (online, relay-issued `forfeit`, ADR-063 revision / #105) a seat left the running
 * game (`left`) or ran out of time after the inactivity countdown (`timeout`, ADR-067). `winner`
 * is the other seat in every case.
 */
export interface GameResult {
  winner: Seat;
  reason: 'admitted' | 'surrendered' | 'left' | 'timeout';
}

/** The whole game. Plain object held by the room and every client; identical by construction (handbook D2). */
export interface GameState {
  players: [PlayerState, PlayerState];
  /** Legacy shared memory gauge seen from seat 0: positive = seat 0 has memory, range -10..10. Seat 1 reads `-memory`. */
  memory: number;
  phase: Phase;
  /** Legacy `usernameTurn`, as a seat. */
  turn: Seat;
  bootStage: BootStage;
  /** Legacy starting player (`[STARTING_PLAYER]`), chosen server-side. */
  startingPlayer: Seat | null;
  attackPhase: AttackPhase | null;
  indicators: Indicator[];
  highlights: Highlight[];
  /**
   * The game's end, null while it runs (initial). Shown as the end screen; the board stays fully
   * playable afterwards. A rematch starts from a fresh state (null again).
   */
  result: GameResult | null;
}

/** Sent on join/reconnect and on request (handbook D2). */
export interface Snapshot {
  seq: number;
  state: GameState;
}

/** Non-stack zones a card can be addressed in. Stacks are addressed by `Stack.id`. */
export type PileZone = 'hand' | 'deck' | 'eggDeck' | 'security' | 'trash' | 'reveal';

/** Where a card currently is. Used by actions and the registry, never stored redundantly in state. */
export type CardLocation =
  | { seat: Seat; zone: PileZone; index: number }
  | {
      seat: Seat;
      zone: 'breedingArea' | 'battleArea';
      stackId: string;
      index: number;
      linked: boolean;
    };
