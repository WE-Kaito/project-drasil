/**
 * Spectators (human 2026-11-09, ADR-081): what a watcher of an online game may receive. The room
 * keeps the full `GameState` and sends its players everything (unchanged); spectators get a
 * redacted copy instead, so no hidden card identity ever reaches them over the wire:
 *
 * - `redactForSpectator`: every card the opponent view hides becomes a placeholder (`HIDDEN_CARD_ID`
 *   / `HIDDEN_EGG_ID`, default modifiers) that keeps its zone, position, face and owner, so counts
 *   and layout stay intact. Hidden = the deck and the egg deck always; hand, security, trash and
 *   the battle / breeding stacks (linked cards too) while face down; the reveal area never.
 * - Card uids go through `alias` (the room's per-game alias map): after a shuffle or a mulligan the
 *   cards of the shuffled zones get fresh aliases (`spectatorAliasRotation`), so a card a
 *   spectator once saw cannot be followed through a shuffle by its uid.
 * - `redactSpectatorAction`: the committed action without its hidden payload (deck lists, shuffle
 *   orders, uids of the setup, modifiers), uids aliased. Spectator clients never run the reducer
 *   on it; it only drives sounds, animations and the end screen.
 * - `spectatorPatch` / `applySpectatorPatch`: zone-level changes between two redacted states, the
 *   per-action transport (only the touched zones travel; untouched zones keep their references
 *   on the client, so one action re-renders only its zones).
 * - `redactLogEntry`: a log line with its hidden cards (`LogCard.hidden`) as placeholders.
 *
 * Pure: no randomness (fresh aliases are the room's), no I/O.
 */
import type { Action } from '../types/actions';
import type { LogEntry } from '../log/describeAction';
import type { CardInstance, GameState, PlayerState, Stack } from '../types/state';
import { resolveCard, type ReducerContext } from '../reducers/context';

/** Card id of a hidden card on a spectator's wire (main-deck sleeve). */
export const HIDDEN_CARD_ID = 'HIDDEN';

/** Card id of a hidden Digi-Egg (the opponent view shows the egg sleeve for it, so do spectators). */
export const HIDDEN_EGG_ID = 'HIDDEN-EGG';

export const isHiddenCardId = (cardId: string) =>
  cardId === HIDDEN_CARD_ID || cardId === HIDDEN_EGG_ID;

/** Maps a real card uid to the uid spectators see. */
export type SpectatorAlias = (uid: string) => string;

const identity: SpectatorAlias = (uid) => uid;

const DEFAULT_MODIFIERS = () => ({ plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: [] });

function placeholder(c: CardInstance, ctx: ReducerContext, alias: SpectatorAlias): CardInstance {
  const egg = resolveCard(ctx, c.cardId)?.cardType === 'Digi-Egg';
  return {
    uid: alias(c.uid),
    cardId: egg ? HIDDEN_EGG_ID : HIDDEN_CARD_ID,
    faceUp: c.faceUp,
    modifiers: DEFAULT_MODIFIERS(),
    owner: c.owner,
  };
}

function shown(c: CardInstance, alias: SpectatorAlias): CardInstance {
  const uid = alias(c.uid);
  return uid === c.uid ? c : { ...c, uid };
}

/** `always`: the deck / egg deck; `never`: the reveal area; `faceDown`: everything else. */
type Rule = 'always' | 'never' | 'faceDown';

function cards(
  list: readonly CardInstance[],
  rule: Rule,
  ctx: ReducerContext,
  alias: SpectatorAlias,
): CardInstance[] {
  return list.map((c) =>
    rule === 'always' || (rule === 'faceDown' && !c.faceUp)
      ? placeholder(c, ctx, alias)
      : shown(c, alias),
  );
}

function stack(s: Stack, ctx: ReducerContext, alias: SpectatorAlias): Stack {
  return {
    ...s,
    cards: cards(s.cards, 'faceDown', ctx, alias),
    linked: cards(s.linked, 'faceDown', ctx, alias),
  };
}

function player(p: PlayerState, ctx: ReducerContext, alias: SpectatorAlias): PlayerState {
  return {
    hand: cards(p.hand, 'faceDown', ctx, alias),
    deck: cards(p.deck, 'always', ctx, alias),
    eggDeck: cards(p.eggDeck, 'always', ctx, alias),
    security: cards(p.security, 'faceDown', ctx, alias),
    trash: cards(p.trash, 'faceDown', ctx, alias),
    reveal: cards(p.reveal, 'never', ctx, alias),
    breedingArea: p.breedingArea ? stack(p.breedingArea, ctx, alias) : null,
    battleArea: p.battleArea.map((s) => stack(s, ctx, alias)),
  };
}

/**
 * The game as a spectator may see it: hidden cards as placeholders (see the module comment), every
 * uid (cards, indicators, highlights) through `alias`.
 */
export function redactForSpectator(
  state: GameState,
  ctx: ReducerContext,
  alias: SpectatorAlias = identity,
): GameState {
  return {
    ...state,
    players: [player(state.players[0], ctx, alias), player(state.players[1], ctx, alias)],
    indicators: state.indicators.map((i) => ({
      ...i,
      fromCardId: alias(i.fromCardId),
      toCardId: alias(i.toCardId),
    })),
    highlights: state.highlights.map((h) => ({ ...h, cardId: alias(h.cardId) })),
  };
}

/**
 * Uids whose spectator alias must be renewed after `action` was applied (`next`): every card of a
 * shuffled zone, and hand + deck of a mulligan (both are permuted). Empty for anything else.
 */
export function spectatorAliasRotation(action: Action, next: GameState): string[] {
  const p = next.players[action.seat];
  switch (action.type) {
    case 'shuffle':
      return p[action.zone].map((c) => c.uid);
    case 'mulligan':
      return [...p.hand, ...p.deck].map((c) => c.uid);
    default:
      return [];
  }
}

/**
 * The committed action as spectators receive it: hidden payloads dropped (setup deck lists and
 * uids, shuffle / mulligan orders, modifiers), card uids aliased. Same `type` and `seat`.
 */
export function redactSpectatorAction(action: Action, alias: SpectatorAlias = identity): Action {
  switch (action.type) {
    case 'setup':
      return { ...action, deck: [], egg: [], uids: [], deckOrder: [], eggOrder: [] };
    case 'mulligan':
    case 'shuffle':
      return { ...action, order: [] };
    case 'moveCard':
    case 'attachLinked':
    case 'detachLinked':
    case 'flip':
    case 'clearModifiers':
    case 'createToken':
      return { ...action, uid: alias(action.uid) };
    case 'setModifiers':
      return { ...action, uid: alias(action.uid), modifiers: DEFAULT_MODIFIERS() };
    case 'moveCards':
    case 'flipCards':
      return { ...action, uids: action.uids.map(alias) };
    case 'addIndicator':
      return { ...action, fromCardId: alias(action.fromCardId), toCardId: alias(action.toCardId) };
    case 'addHighlight':
    case 'clearHighlight':
      return { ...action, cardId: alias(action.cardId) };
    default:
      return action;
  }
}

/** A `LogCard`-shaped object (uid, cardId, name, owner, hidden). */
function isLogCard(value: object): value is { uid: string; cardId: string; hidden: boolean } {
  return 'uid' in value && 'cardId' in value && 'hidden' in value && 'owner' in value;
}

function mapLog(value: unknown, alias: SpectatorAlias): unknown {
  if (Array.isArray(value)) return value.map((v) => mapLog(v, alias));
  if (typeof value !== 'object' || value === null) return value;
  if (isLogCard(value)) {
    return value.hidden
      ? { ...value, uid: alias(value.uid), cardId: HIDDEN_CARD_ID, name: '' }
      : { ...value, uid: alias(value.uid) };
  }
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) out[key] = mapLog(v, alias);
  return out;
}

/** A log line as spectators receive it: hidden cards without identity, uids aliased. */
export function redactLogEntry(entry: LogEntry, alias: SpectatorAlias = identity): LogEntry {
  return mapLog(entry, alias) as LogEntry;
}

const PLAYER_KEYS = [
  'hand',
  'deck',
  'eggDeck',
  'security',
  'trash',
  'reveal',
  'breedingArea',
  'battleArea',
] as const satisfies readonly (keyof PlayerState)[];

const REST_KEYS = [
  'memory',
  'phase',
  'turn',
  'bootStage',
  'startingPlayer',
  'attackPhase',
  'indicators',
  'highlights',
  'result',
] as const satisfies readonly (keyof GameState)[];

/** Zone-level changes between two redacted states: only the keys that differ, whole values. */
export interface SpectatorPatch {
  players: [Partial<PlayerState>, Partial<PlayerState>];
  rest: Partial<Omit<GameState, 'players'>>;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The zones (per seat) and gauges whose content differs from `prev` to `next`. */
export function spectatorPatch(prev: GameState, next: GameState): SpectatorPatch {
  const players: SpectatorPatch['players'] = [{}, {}];
  for (const seat of [0, 1] as const) {
    const a = prev.players[seat];
    const b = next.players[seat];
    for (const key of PLAYER_KEYS) {
      if (!same(a[key], b[key])) (players[seat] as Record<string, unknown>)[key] = b[key];
    }
  }
  const rest: SpectatorPatch['rest'] = {};
  for (const key of REST_KEYS) {
    if (!same(prev[key], next[key])) (rest as Record<string, unknown>)[key] = next[key];
  }
  return { players, rest };
}

/**
 * `state` with `patch` applied. Untouched zones and seats keep their references (the client's
 * per-zone store re-renders only what changed).
 */
export function applySpectatorPatch(state: GameState, patch: SpectatorPatch): GameState {
  const seatPatch = (seat: 0 | 1): PlayerState => {
    const changes = patch.players?.[seat] ?? {};
    return Object.keys(changes).length > 0
      ? { ...state.players[seat], ...changes }
      : state.players[seat];
  };
  const p0 = seatPatch(0);
  const p1 = seatPatch(1);
  const players: GameState['players'] =
    p0 === state.players[0] && p1 === state.players[1] ? state.players : [p0, p1];
  const rest = patch.rest ?? {};
  if (players === state.players && Object.keys(rest).length === 0) return state;
  return { ...state, ...rest, players };
}

/** True when the patch changes nothing. */
export const emptySpectatorPatch = (patch: SpectatorPatch) =>
  Object.keys(patch.players[0]).length === 0 &&
  Object.keys(patch.players[1]).length === 0 &&
  Object.keys(patch.rest).length === 0;
