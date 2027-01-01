/**
 * The board as per-zone Zustand slices. Exactly one write path: `applyServerAction` runs the shared
 * reducer on the held `GameState` and writes only the slices whose reference changed (the reducer
 * shares structure), so an action re-renders only the zone it touched. Components select one slice
 * (or one stack / one stack's info) and never the whole `game`.
 */
import {
  applyAction,
  applySpectatorPatch,
  createInitialState,
  resolveGameCard,
  type BoardStack,
  type GameState,
  type LogEntry,
  type LogEvent,
  type PlayerState,
  type ReducerContext,
  type RoomLogItem,
  type Seat,
  type ServerAction,
  type Snapshot,
  type SpectatorUpdate,
} from '@drasil/shared';
import { create } from 'zustand';
import { settleSnapshot } from './settledEffects';
import { warmStackDetails } from './inheritedInfo';
import { topCardInfo, type TopCardInfo } from './topCardInfo';

/** One line of the game log: a structured entry (shared `describeAction`), never game state. */
export interface LogItem {
  /** Running number, unique per game (React key). */
  id: number;
  /** `seq` of the action the line describes (0 for client-only lines such as "Look at stack"). */
  seq: number;
  entry: LogEntry;
  /**
   * When it happened (epoch ms, ADR-084): the room's time for online lines (history and live
   * actions), the local clock for test-mode and client-only lines; null: an older room sent none.
   */
  at: number | null;
}

/** Pure log describer (shared `describeAction`), injected by the game relay hook. */
export type DescribeAction = (
  prev: GameState,
  action: ServerAction,
  next: GameState,
  ctx: ReducerContext,
) => LogEntry | null;

type PlayerSlices = Pick<
  PlayerState,
  'hand' | 'deck' | 'eggDeck' | 'security' | 'trash' | 'reveal' | 'breedingArea' | 'battleArea'
>;

type GaugeSlices = Pick<
  GameState,
  | 'memory'
  | 'phase'
  | 'turn'
  | 'bootStage'
  | 'startingPlayer'
  | 'attackPhase'
  | 'indicators'
  | 'highlights'
  | 'result'
>;

export interface GameSlices extends PlayerSlices, GaugeSlices {
  seq: number;
  /** The local seat; every player slice above is this seat's. */
  seat: Seat;
  log: LogItem[];
  /** Precomputed top-card badges per stack id (battle area + breeding), recomputed on content change. */
  stackInfo: Readonly<Record<string, TopCardInfo | null>>;
  /** The same badges for the other seat's stacks (read-only opponent half), same write path. */
  oppStackInfo: Readonly<Record<string, TopCardInfo | null>>;
}

export interface GameStore extends GameSlices {
  /** Full state for the write path and non-React readers. Never select it in a component. */
  game: GameState;
  ctx: ReducerContext | null;
  describe: DescribeAction | null;
  /**
   * Resets the board for a new game at `snapshot` (seq 0, initial state for a fresh game), with
   * the room's log history when given.
   */
  init(options: {
    seat: Seat;
    ctx: ReducerContext;
    describe?: DescribeAction;
    snapshot?: Snapshot;
    log?: readonly RoomLogItem[];
  }): void;
  /** Applies one sequenced action; duplicates and stale actions (seq ≤ current) are ignored. */
  applyServerAction(action: ServerAction): void;
  /**
   * Spectators (ADR-081): applies one redacted update — the room's zone patch instead of the
   * reducer, the room's (redacted) log line instead of `describe`. Same slices, same rules.
   */
  applySpectatorUpdate(update: SpectatorUpdate): void;
  /** Spectators (ADR-081, "Swap perspective"): the seat shown at the bottom; all slices again. */
  setSeat(seat: Seat): void;
  /**
   * Replaces the board with a snapshot (join / reconnect / resync). With the room's `log`
   * history the log is replaced too (no duplicates: live lines after `seq` append); without it
   * the log is kept.
   */
  loadSnapshot(snapshot: Snapshot, log?: readonly RoomLogItem[]): void;
  /** Client-only log line (e.g. the security "Look at stack", which sends no action); default seat: local. */
  appendLog(event: LogEvent, seat?: Seat): void;
  /** A room-made log line (online, `GAME_LOG`), as the room recorded it. */
  appendRoomLog(item: RoomLogItem): void;
  reset(): void;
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
] as const satisfies readonly (keyof PlayerSlices)[];

const GAUGE_KEYS = [
  'memory',
  'phase',
  'turn',
  'bootStage',
  'startingPlayer',
  'attackPhase',
  'indicators',
  'highlights',
  'result',
] as const satisfies readonly (keyof GaugeSlices)[];

function computeStackInfo(
  p: PlayerState,
  ctx: ReducerContext | null,
): Record<string, TopCardInfo | null> {
  const out: Record<string, TopCardInfo | null> = {};
  if (!ctx) return out;
  const catalog = (id: string) => resolveGameCard(ctx, id);
  for (const s of p.battleArea) out[s.id] = topCardInfo(s, 'battleArea', catalog);
  if (p.breedingArea) out[p.breedingArea.id] = topCardInfo(p.breedingArea, 'breedingArea', catalog);
  return out;
}

/** All slices of `state` for `seat` (initial load). */
function allSlices(state: GameState, seat: Seat, ctx: ReducerContext | null) {
  const p = state.players[seat];
  const out: Partial<GameSlices> = {
    stackInfo: computeStackInfo(p, ctx),
    oppStackInfo: computeStackInfo(state.players[seat === 0 ? 1 : 0], ctx),
  };
  for (const k of PLAYER_KEYS) (out as Record<string, unknown>)[k] = p[k];
  for (const k of GAUGE_KEYS) (out as Record<string, unknown>)[k] = state[k];
  return out;
}

/** Only the slices whose reference changed between `prev` and `next`. */
export function changedSlices(
  prev: GameState,
  next: GameState,
  seat: Seat,
  ctx: ReducerContext | null,
): Partial<GameSlices> {
  const out: Partial<GameSlices> = {};
  const a = prev.players[seat];
  const b = next.players[seat];
  if (a !== b) {
    for (const k of PLAYER_KEYS) {
      if (a[k] !== b[k]) (out as Record<string, unknown>)[k] = b[k];
    }
    if (a.battleArea !== b.battleArea || a.breedingArea !== b.breedingArea)
      out.stackInfo = computeStackInfo(b, ctx);
  }
  const other = seat === 0 ? 1 : 0;
  const oa = prev.players[other];
  const ob = next.players[other];
  if (oa.battleArea !== ob.battleArea || oa.breedingArea !== ob.breedingArea)
    out.oppStackInfo = computeStackInfo(ob, ctx);
  for (const k of GAUGE_KEYS) {
    if (prev[k] !== next[k]) (out as Record<string, unknown>)[k] = next[k];
  }
  return out;
}

let logId = 0;

const fromHistory = (log: readonly RoomLogItem[]): LogItem[] =>
  log.map((item) => ({ id: ++logId, seq: item.seq, entry: item.entry, at: item.at ?? null }));

const initial = (): GameSlices & Pick<GameStore, 'game' | 'ctx' | 'describe'> => {
  const game = createInitialState();
  return {
    game,
    ctx: null,
    describe: null,
    seq: 0,
    seat: 0,
    log: [],
    ...(allSlices(game, 0, null) as Omit<GameSlices, 'seq' | 'seat' | 'log'>),
  };
};

export const useGameStore = create<GameStore>()((set, get) => ({
  ...initial(),

  init({ seat, ctx, describe, snapshot, log }) {
    const game = snapshot?.state ?? createInitialState();
    // Indicators / highlights already there appear static (no replayed animation).
    if (snapshot) settleSnapshot(game);
    warmStackDetails(game, ctx);
    set({
      ...initial(),
      game,
      ctx,
      describe: describe ?? null,
      seat,
      seq: snapshot?.seq ?? 0,
      log: log ? fromHistory(log) : [],
      ...allSlices(game, seat, ctx),
    });
  },

  applyServerAction(action) {
    const { game, ctx, seq, seat, describe, log } = get();
    if (!ctx || action.seq <= seq) return;
    const { state: next, rejected } = applyAction(game, action, ctx);
    if (rejected) {
      // The relay already validated it; a rejection here means the client drifted. Keep the seq.
      console.debug('[game] client rejected server action', action.type, rejected);
      set({ seq: action.seq });
      return;
    }
    const patch: Partial<GameStore> = changedSlices(game, next, seat, ctx);
    // Details (sources, linked cards) of both seats' stacks: only changed stacks are computed.
    if (game.players !== next.players) warmStackDetails(next, ctx);
    patch.seq = action.seq;
    patch.game = next;
    const entry = describe?.(game, action, next, ctx);
    if (entry)
      patch.log = [...log, { id: ++logId, seq: action.seq, entry, at: action.at ?? Date.now() }];
    set(patch);
  },

  applySpectatorUpdate(update) {
    const { game, ctx, seq, seat, log } = get();
    if (update.seq <= seq) return;
    const next = applySpectatorPatch(game, update.patch);
    const patch: Partial<GameStore> = changedSlices(game, next, seat, ctx);
    if (game.players !== next.players) warmStackDetails(next, ctx);
    patch.seq = update.seq;
    patch.game = next;
    if (update.entry) {
      const item = {
        id: ++logId,
        seq: update.seq,
        entry: update.entry,
        at: update.at ?? Date.now(),
      };
      patch.log = [...log, item];
    }
    set(patch);
  },

  setSeat(seat) {
    const { game, ctx, seat: current } = get();
    if (seat === current) return;
    set({ seat, ...allSlices(game, seat, ctx) });
  },

  loadSnapshot(snapshot, log) {
    const { seat, ctx } = get();
    settleSnapshot(snapshot.state);
    warmStackDetails(snapshot.state, ctx);
    set({
      game: snapshot.state,
      seq: snapshot.seq,
      ...(log ? { log: fromHistory(log) } : {}),
      ...allSlices(snapshot.state, seat, ctx),
    });
  },

  appendLog(event, seat) {
    const { log, seat: mine } = get();
    const entry: LogEntry = { ...event, seat: seat ?? mine };
    set({ log: [...log, { id: ++logId, seq: 0, entry, at: Date.now() }] });
  },

  appendRoomLog(item) {
    set({ log: [...get().log, ...fromHistory([item])] });
  },

  reset() {
    set(initial());
  },
}));

/** Non-React read of one stack (battle area or breeding) of the local seat. */
export function findLocalStack(stackId: string): BoardStack | null {
  const s = useGameStore.getState();
  if (s.breedingArea?.id === stackId) return s.breedingArea;
  return s.battleArea.find((x) => x.id === stackId) ?? null;
}
