/**
 * The board's business boundary to the game connection. Components call this hook (or the
 * functions it returns); only this module touches a relay. Two connections share the same board
 * path: the local single-player `LocalRelay` (`/playground`) and an online game room through
 * `colyseus/adapter.ts` (`/game/:gameId`, ADR-060). Both deliver sequenced `ServerAction`s that
 * run through the shared reducer into the per-zone game store (no optimistic prediction).
 */
import {
  describeAction,
  normalizeChatText,
  resolveCard,
  seatOfUser,
  type CardIndex,
  type ChatMessage,
  type DeckPickRequest,
  type DeckPickStatus,
  type GameState,
  type GameRoomInfo,
  type GameSnapshot,
  type GameSpectator,
  type InactivityStatus,
  type PilePeekRequest,
  type PilePeekStatus,
  type LobbyRequest,
  type LobbyStatus,
  type ReducerContext,
  type RematchStatus,
  type RoomLogItem,
  type RpsChoice,
  type RpsPick,
  type RpsStatus,
  type Seat,
  type ServerAction,
  type SpectatorChatMessage,
  type SpectatorUpdate,
} from '@drasil/shared';
import { create } from 'zustand';
import { RoomJoinError, isRoomGone, joinGame, type OnlineGame } from '../../../colyseus/adapter';
import { LocalRelay } from '../../../colyseus/localRelay';
import type { ClientAction } from '../../../colyseus/relayTypes';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { chatRead } from '../../../state/chatReadStore';
import { useChatStore } from '../../../state/chatStore';
import { useGameStore } from '../../../state/gameStore';
import { playSfx, silenced } from '../../../sound/sfx';
import { soundForAction } from '../../../sound/soundForAction';
import { boardUi, type BoardUi } from './boardUiStore';
import { cancelCardFlights, captureCardFlights } from './cardFlights';
import { captureStackSheen } from './stackSheen';
import { captureSecuritySlide } from './zones/securitySlide';
import { takeRoomPassword } from '../../../state/roomPasswords';

export interface SessionDeck {
  name: string;
  main: readonly string[];
  egg: readonly string[];
  mainSleeveId: string;
  eggSleeveId: string;
}

/** Why an online game could not be shown. */
export type GameError =
  | 'not_found'
  | 'unauthenticated'
  | 'cards'
  | 'failed'
  | 'closed'
  /** A custom room refused the join (private without invite, kicked, blocked; ADR-078). */
  | 'not_allowed'
  /** A password room: missing or wrong password (human 2026-11-09). */
  | 'password'
  /** Both seats taken and the room allows no spectators. */
  | 'full';

interface SessionState {
  /** `connecting`: online join / first snapshot pending; `error`: see `error`. */
  status: 'idle' | 'connecting' | 'playing' | 'error';
  mode: 'local' | 'online';
  /**
   * Online: the room this session belongs to (null when idle / local). `GamePage` renders a
   * session only when it is the page's room, so a stale or not-yet-joined one never shows the board.
   */
  gameId: string | null;
  error: GameError | null;
  /**
   * Online: a watcher without a seat (read-only; both halves opponent-style, ADR-081). Seat
   * `perspective` shows at the bottom ("Swap perspective").
   */
  spectator: boolean;
  /** Spectators: the seat shown at the bottom (default seat 0). */
  perspective: Seat;
  /** Online: the room's spectators (users) for the header's ghost count and list (ADR-081). */
  spectatorList: GameSpectator[];
  /** Online: the bottom seat's user id (spectators: the bottom avatar's friend / block menu). */
  bottomUserId: string | null;
  /**
   * Spectators (ADR-081): the chat shown — the players' chat (read-only for spectators) or the
   * spectators' own one. Players always see the players' chat.
   */
  chatChannel: 'players' | 'spectators';
  /** Online: the socket is being re-established by the SDK. */
  reconnecting: boolean;
  deckName: string;
  mainSleeveId: string;
  eggSleeveId: string;
  /** The opponent's avatar sprite; null until a game runs (then the placeholder icon shows). */
  opponentAvatarId: string | null;
  /** Online: the players' names, bottom seat first (spectators: seat 0 first). */
  bottomName: string | null;
  topName: string | null;
  /** Online: the top seat's user id (the opponent avatar's friend / block menu, ADR-075). */
  topUserId: string | null;
  /** Spectators: the bottom seat's avatar (the own `PlayerBadge` shows it instead of mine). */
  bottomAvatarId: string | null;
  /**
   * Online: the seats' Discord avatar URLs from the room's seat info (ADR-065; null: the sprite),
   * bottom seat first. `/playground` leaves them null; the own seat reads `MeUser` there.
   */
  bottomDiscordAvatarUrl: string | null;
  topDiscordAvatarUrl: string | null;
  /** Online: whether the top seat (the opponent) has a live connection. */
  topConnected: boolean;
  /** Online: the top seat's deck sleeves (the room's seat info); local: the defaults. */
  topMainSleeveId: string;
  topEggSleeveId: string;
  /** Online: the room's mulligan flags (`GameSeatInfo.mulliganDecided`), bottom / top seat. */
  bottomMulliganDecided: boolean;
  topMulliganDecided: boolean;
  /** Online: the own decision was sent, the room's flag has not arrived yet. */
  mulliganSent: boolean;
  /** Online: the seat shown at the bottom (own seat; spectators: seat 0). */
  bottomSeat: Seat;
  /** Online: the room's rock-paper-scissors status (ADR-061); null until it arrived. */
  rps: RpsStatus | null;
  /** Online: the own move was sent, the room's status has not confirmed it yet. */
  rpsSent: RpsPick | null;
  /**
   * Online: the rock-paper-scissors stage is over, the board shows. Set at once when the first
   * status already carries the result (reload after the decision: no animation), otherwise by
   * the stage after its reveal (`finishRps`). Local games never have the stage.
   */
  rpsDone: boolean;
  /** Online: the room's rematch votes per seat (ADR-063); local games never vote. */
  rematchVotes: [boolean, boolean];
  /** Online: the room's format (`GameRoomInfo.format`); null before the first info / local. */
  format: 'standard' | 'starter' | null;
  /** Online Starter games: the room's deck-pick status (ADR-066); null until it arrived. */
  deckPick: DeckPickStatus | null;
  /**
   * Online Starter games: the deck-pick stage is over, rock-paper-scissors shows. Set at once when
   * the first status already carries the resolution (reload: no hold, no sound) or when the
   * resolution was not forced; after a live forced resolution once `DECK_PICK_HOLD_MS` passed.
   */
  deckPickDone: boolean;
  /** Online: the room's inactivity timer status (ADR-067); null until it arrived / local. */
  inactivity: InactivityStatus | null;
  /**
   * Online: which piles each seat looks at ("Look at top card", ADR-085), the room's flags only
   * (never the card); null until it arrived / local. The other seat's (and for spectators both)
   * show face down above the pile.
   */
  pilePeeks: PilePeekStatus | null;
  /**
   * Online: the room's clock minus this device's (`serverNow` − `Date.now()` on arrival of the
   * status), so the countdown display reads the room's deadline robustly.
   */
  clockOffset: number;
  /** Online custom rooms (ADR-078): the room's lobby status; null in a Quick Play game. */
  lobby: LobbyStatus | null;
  /** Online custom rooms: the leader removed me (`kicked`) or left (`dissolved`). */
  lobbyClosed: 'kicked' | 'dissolved' | null;
}

/** A live forced deck assignment stays on screen this long before rock-paper-scissors (ms). */
export const DECK_PICK_HOLD_MS = 2500;

/** The test-mode solo opponent's sprite (human 2026-10-25); real opponents bring their own. */
export const TEST_OPPONENT_AVATAR = 'elizamon';

const IDLE_SESSION: SessionState = {
  status: 'idle',
  mode: 'local',
  gameId: null,
  error: null,
  spectator: false,
  perspective: 0,
  spectatorList: [],
  bottomUserId: null,
  chatChannel: 'players',
  reconnecting: false,
  deckName: '',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  opponentAvatarId: null,
  bottomName: null,
  topName: null,
  topUserId: null,
  bottomAvatarId: null,
  bottomDiscordAvatarUrl: null,
  topDiscordAvatarUrl: null,
  topConnected: false,
  topMainSleeveId: 'default',
  topEggSleeveId: 'default',
  bottomMulliganDecided: false,
  topMulliganDecided: false,
  mulliganSent: false,
  bottomSeat: 0,
  rps: null,
  rpsSent: null,
  rpsDone: true,
  rematchVotes: [false, false],
  format: null,
  deckPick: null,
  deckPickDone: false,
  inactivity: null,
  pilePeeks: null,
  clockOffset: 0,
  lobby: null,
  lobbyClosed: null,
};

/** Session metadata outside `GameState` (deck name, sleeves, opponent, role). */
export const useGameSession = create<SessionState>()(() => IDLE_SESSION);

/** What the board talks to while a game runs. */
interface Connection {
  sendAction(action: ClientAction): void;
  decideMulligan(wanted: boolean): void;
  pickRps(choice: RpsChoice): void;
  /** Online: toggles the own rematch vote; local: restarts with the last deck (ADR-063). */
  rematch(): void;
  /** Online Starter games: a deck-pick message of the own seat (ADR-066). */
  deckPick(request: DeckPickRequest): void;
  /** Online: start the opponent's inactivity countdown (ADR-067). */
  startInactivityTimer(): void;
  /** Online: open / close the own "Look at top card" for the room (ADR-085); local: nothing. */
  pilePeek(request: PilePeekRequest): void;
  /** Online custom rooms (ADR-078): a lobby-stage request. */
  lobby(request: LobbyRequest): void;
  sendChat(text: string): boolean;
  /** Spectators (ADR-081): flips the seat shown at the bottom. */
  swapPerspective(): void;
  stop(): void;
}

const relay = new LocalRelay();
let active: Connection | null = null;
/** Bumped by every start / end: late results of an older online join are dropped. */
let attempt = 0;
/** Running reveal-flight id (`boardUi.revealing.id`). */
let revealCount = 0;
/** Running end-screen animation id (`boardUi.endPlay`). */
let endCount = 0;

/** Board UI that belongs to one game: closed again by a rematch reset or a new game. */
const GAME_UI_RESET = {
  stackDialog: null,
  zoneDialog: null,
  trashOpen: false,
  oppTrashOpen: false,
  specTrashOpen: false,
  securityPeek: false,
  tokenOpen: false,
  modifierUid: null,
  battleModifiersOpen: false,
  revealing: null,
  finishingBlowPrompt: false,
  endPlay: 0,
  endClosed: false,
} as const satisfies Partial<BoardUi>;

/**
 * The start burst a rematch replays (setup, security, start player, hands): silent, like the
 * first one.
 */
const START_BURST: ReadonlySet<string> = new Set([
  'setup',
  'dealSecurity',
  'setStartingPlayer',
  'dealStartingHand',
]);

/**
 * Game end UI from the live stream (human 2026-11-07, ADR-063), never from a snapshot: the
 * defender's finishing-blow dialog opens on the attacker's `finishingBlow` and closes on the
 * answer; a `result` that just appeared plays the end animation; a rematch reset closes
 * everything of the old game.
 */
function gameEndUi(prev: GameState, action: ServerAction, next: GameState, viewer: Seat) {
  const session = useGameSession.getState();
  switch (action.type) {
    case 'finishingBlow':
      // Local (/playground) the solo opponent admits at once: no dialog.
      if (session.mode === 'online' && !session.spectator && action.seat !== viewer)
        boardUi.set({ finishingBlowPrompt: true });
      return;
    case 'objectFinishingBlow':
    case 'admitDefeat':
      if (action.seat === viewer) boardUi.set({ finishingBlowPrompt: false });
      break;
    case 'resetGame':
      boardUi.set(GAME_UI_RESET);
      cancelCardFlights();
      // the old game's selected card is gone with it (human 2026-12-31)
      cardSelectionStore.clear();
      useGameSession.setState({ mulliganSent: false, rpsSent: null });
      return;
  }
  if (!prev.result && next.result)
    boardUi.set({ endPlay: ++endCount, endClosed: false, finishingBlowPrompt: false });
}

/**
 * Applies one sequenced action to the store, with its sound and the reveal flight. Both are
 * derived from the applied change (`prev` → `next`), so every client — the actor (on the echo,
 * never before: no prediction), the opponent and spectators — plays them once, at the same point
 * in the stream. The security slide (`securitySlide.ts`) and the draw / hatch flights
 * (`cardFlights.ts`) likewise. Snapshots (`init` /
 * `loadSnapshot`) bypass this: a join / reload replays nothing.
 */
function applyIncoming(action: ServerAction) {
  const { game: prevGame } = useGameStore.getState();
  useGameStore.getState().applyServerAction(action);
  afterIncoming(prevGame, action);
}

/**
 * Spectators (ADR-081): one redacted update — the room's patch instead of the reducer; sounds and
 * animations follow from the same before / after comparison as for the players.
 */
function applyIncomingUpdate(update: SpectatorUpdate) {
  const { game: prevGame } = useGameStore.getState();
  useGameStore.getState().applySpectatorUpdate(update);
  afterIncoming(prevGame, { ...update.action, seq: update.seq });
}

/** Sound, end UI, security slide, card flights and the reveal flight of an applied change. */
function afterIncoming(prevGame: GameState, action: ServerAction) {
  const { game: nextGame, seat } = useGameStore.getState();
  gameEndUi(prevGame, action, nextGame, seat);
  if (nextGame === prevGame) return;
  // Before React commits the change (a microtask later): the old security positions to slide from.
  captureSecuritySlide(prevGame, nextGame, seat);
  captureCardFlights(prevGame, nextGame, seat);
  captureStackSheen(prevGame, nextGame);
  // Sounds (ADR-051): the one place game sounds come from, per applied action.
  const sound = soundForAction(prevGame, action, nextGame, seat);
  if (sound) playSfx(sound);
  const revealing = revealFlightFor(prevGame, nextGame, seat);
  if (revealing && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    boardUi.set({ revealing: { ...revealing, id: ++revealCount } });
}

/**
 * The reveal flight an applied change starts, seen from `viewer`: a card that just entered either
 * seat's reveal area flips big in the centre first (own side: from the bottom, the opponent's: it
 * lands in the opponent's revealed cards). A card that came out of that seat's security gets the
 * security timing and glow. Only one seat can reveal at a time (reducer), so at most one flight.
 */
function revealFlightFor(
  prev: GameState,
  next: GameState,
  viewer: Seat,
): Omit<NonNullable<BoardUi['revealing']>, 'id'> | null {
  for (const owner of [viewer, viewer === 0 ? 1 : 0] as const) {
    const before = prev.players[owner];
    const after = next.players[owner];
    if (after.reveal === before.reveal || after.reveal.length <= before.reveal.length) continue;
    const known = new Set(before.reveal.map((c) => c.uid));
    const added = after.reveal.find((c) => !known.has(c.uid));
    if (!added) continue;
    const source = before.security.some((c) => c.uid === added.uid) ? 'security' : 'deck';
    return { uid: added.uid, source, side: owner === viewer ? 'own' : 'opp' };
  }
  return null;
}

const addChat = (message: ChatMessage) => useChatStore.getState().add(message);

/** The deck and card data of the running local game (the /playground end screen's Rematch). */
let lastLocal: { deck: SessionDeck; index: CardIndex } | null = null;

/**
 * Starts a local (/playground) game. `rematch` (ADR-063): the restart of the Rematch buttons, with the
 * rematch sound; the solo game always starts with seat 0 (divergence #101).
 */
function startGame(deck: SessionDeck, index: CardIndex, options: { rematch?: boolean } = {}) {
  endGame();
  // A new game starts without a selected card (human 2026-12-31): not the one picked in the
  // deckbuilder or in the game before.
  cardSelectionStore.clear();
  lastLocal = { deck, index };
  const catalog = (id: string) => resolveCard(index, id);
  const ctx: ReducerContext = { catalog };
  useGameStore.getState().init({ seat: 0, ctx, describe: describeAction });
  const unsubscribe = relay.onAction(applyIncoming);
  // Chat (ADR-045): a second channel beside the actions, into its own store.
  const unsubscribeChat = relay.onChat(addChat);
  active = {
    sendAction: (action) => relay.sendAction(action),
    decideMulligan: () => undefined,
    pickRps: () => undefined,
    deckPick: () => undefined,
    startInactivityTimer: () => undefined,
    pilePeek: () => undefined,
    lobby: () => undefined,
    rematch: () => {
      if (lastLocal) startGame(lastLocal.deck, lastLocal.index, { rematch: true });
    },
    sendChat: (text) => relay.sendChat(text),
    swapPerspective: () => undefined,
    stop: () => {
      relay.stop();
      unsubscribe();
      unsubscribeChat();
    },
  };
  useGameSession.setState({
    ...IDLE_SESSION,
    status: 'playing',
    mode: 'local',
    deckName: deck.name,
    mainSleeveId: deck.mainSleeveId,
    eggSleeveId: deck.eggSleeveId,
    opponentAvatarId: TEST_OPPONENT_AVATAR,
  });
  // The start burst (setup, deals, solo opponent, starting player) is silent.
  silenced(() => relay.start({ seat: 0, deck: deck.main, egg: deck.egg, catalog }));
  if (options.rematch) playSfx('rematch');
}

/**
 * Session fields from the room's seat list, seen by `userId` (a spectator sees seat `perspective`
 * at the bottom, ADR-081).
 */
function sessionFromInfo(
  info: GameRoomInfo,
  userId: string,
  perspective: Seat,
): Partial<SessionState> {
  const seat = seatOfUser(info, userId);
  const bottomSeat: Seat = seat ?? perspective;
  const bottom = info.seats[bottomSeat];
  const top = info.seats[bottomSeat === 1 ? 0 : 1];
  return {
    format: info.format,
    spectator: seat === null,
    spectatorList: Array.isArray(info.spectatorList) ? info.spectatorList : [],
    bottomUserId: bottom.userId,
    bottomSeat,
    deckName: bottom.deckName,
    mainSleeveId: bottom.mainSleeveId,
    eggSleeveId: bottom.eggSleeveId,
    opponentAvatarId: top.avatarId,
    bottomName: bottom.displayName,
    topName: top.displayName,
    topUserId: top.userId,
    bottomAvatarId: seat === null ? bottom.avatarId : null,
    bottomDiscordAvatarUrl: bottom.discordAvatarUrl ?? null,
    topDiscordAvatarUrl: top.discordAvatarUrl ?? null,
    topConnected: top.connected,
    topMainSleeveId: top.mainSleeveId,
    topEggSleeveId: top.eggSleeveId,
    bottomMulliganDecided: bottom.mulliganDecided,
    topMulliganDecided: top.mulliganDecided,
  };
}

/**
 * Joins online game `gameId` as `userId` (seat or spectator, decided from the room's seat user
 * ids). The first `GAME_INFO` + snapshot initialise the board; later snapshots (reconnect,
 * resync) replace it; a gap in `seq` asks for a snapshot instead of applying out of order.
 */
function joinOnlineGame(gameId: string, index: CardIndex, userId: string) {
  endGame();
  // Entering a game starts without a selected card (human 2026-12-31).
  cardSelectionStore.clear();
  // Unread chat: this game's stored read mark (the local game keeps one in memory only).
  chatRead.begin(gameId);
  const mine = attempt;
  const live = () => mine === attempt;
  const ctx: ReducerContext = { catalog: (id) => resolveCard(index, id) };
  useGameSession.setState({
    ...IDLE_SESSION,
    status: 'connecting',
    mode: 'online',
    gameId,
    rpsDone: false,
  });

  let game: OnlineGame | null = null;
  let info: GameRoomInfo | null = null;
  let pending: GameSnapshot | null = null;
  let initialised = false;
  let resyncing = false;

  // The room's history (ADR-060 revision): log and chat replace the client's, so a reload or late
  // join shows everything once. Tolerates a snapshot without it (keeps what is there).
  const history = (snapshot: GameSnapshot) => {
    if (Array.isArray(snapshot.chat)) useChatStore.getState().replace(snapshot.chat);
    // Spectators (ADR-081): their own chat's history; players never get the field.
    if (Array.isArray(snapshot.spectatorChat))
      useChatStore.getState().replaceSpectator(snapshot.spectatorChat);
    return Array.isArray(snapshot.log) ? snapshot.log : undefined;
  };

  const init = (snapshot: GameSnapshot) => {
    const seat = seatOfUser(info!, userId) ?? useGameSession.getState().perspective;
    const log = history(snapshot);
    useGameStore.getState().init({ seat, ctx, describe: describeAction, snapshot, log });
    initialised = true;
    useGameSession.setState({ status: 'playing' });
  };

  const handlers = {
    onInfo(next: GameRoomInfo) {
      if (!live()) return;
      info = next;
      useGameSession.setState(sessionFromInfo(next, userId, useGameSession.getState().perspective));
      if (!initialised && pending) init(pending);
    },
    onSnapshot(snapshot: GameSnapshot) {
      if (!live()) return;
      resyncing = false;
      if (!info) pending = snapshot;
      else if (!initialised) init(snapshot);
      else if (snapshot.seq >= useGameStore.getState().seq)
        useGameStore.getState().loadSnapshot(snapshot, history(snapshot));
    },
    onAction(action: ServerAction) {
      if (!live() || !initialised || resyncing) return;
      const { seq } = useGameStore.getState();
      if (action.seq > seq + 1) {
        resyncing = true;
        game?.requestSnapshot();
        return;
      }
      // The start burst after rock-paper-scissors (or a rematch) is silent, like the local one.
      if (useGameSession.getState().rpsDone && !START_BURST.has(action.type)) applyIncoming(action);
      else silenced(() => applyIncoming(action));
    },
    // Spectators (ADR-081): the redacted stream, same ordering rules as the actions.
    onSpectate(update: SpectatorUpdate) {
      if (!live() || !initialised || resyncing) return;
      const { seq } = useGameStore.getState();
      if (update.seq > seq + 1) {
        resyncing = true;
        game?.requestSnapshot();
        return;
      }
      if (useGameSession.getState().rpsDone && !START_BURST.has(update.action.type))
        applyIncomingUpdate(update);
      else silenced(() => applyIncomingUpdate(update));
    },
    onSpectatorChat(message: SpectatorChatMessage) {
      if (live()) useChatStore.getState().addSpectator(message);
    },
    onRps(status: RpsStatus) {
      if (!live()) return;
      const first = useGameSession.getState().rps === null;
      // Undecided (first join, or a rematch while the game ran, ADR-063): the stage shows.
      useGameSession.setState(
        status.startingPlayer === null
          ? { rps: status, rpsDone: false }
          : first
            ? { rps: status, rpsDone: true }
            : { rps: status },
      );
    },
    onDeckPick(status: DeckPickStatus) {
      if (!live()) return;
      const prev = useGameSession.getState().deckPick;
      if (!status.resolved) {
        useGameSession.setState({ deckPick: status, deckPickDone: false });
        return;
      }
      // Resolved before this client saw the stage (reload, late join): no hold, no sound.
      const seen = prev !== null && prev.resolved === null;
      if (!seen || !status.resolved.forced) {
        useGameSession.setState({ deckPick: status, deckPickDone: true });
        return;
      }
      // Both picked the same deck: the coin decided (ADR-066). Hold the assignment on screen.
      useGameSession.setState({ deckPick: status, deckPickDone: false });
      playSfx('coin-flip');
      setTimeout(() => {
        if (live()) useGameSession.setState({ deckPickDone: true });
      }, DECK_PICK_HOLD_MS);
    },
    onInactivity(status: InactivityStatus) {
      if (!live()) return;
      useGameSession.setState({ inactivity: status, clockOffset: status.serverNow - Date.now() });
    },
    onPilePeek(status: PilePeekStatus) {
      if (live()) useGameSession.setState({ pilePeeks: status });
    },
    onLobby(status: LobbyStatus) {
      if (live()) useGameSession.setState({ lobby: status });
    },
    onLobbyClosed(reason: 'kicked' | 'dissolved') {
      if (live()) useGameSession.setState({ lobbyClosed: reason, reconnecting: false });
    },
    onRematch(status: RematchStatus) {
      if (live()) useGameSession.setState({ rematchVotes: [status.votes[0], status.votes[1]] });
    },
    onChat(message: ChatMessage) {
      if (live()) addChat(message);
    },
    // Room-made log lines (a seat's "mulligan: no", human 2026-11-05): everyone gets them once.
    onLog(item: RoomLogItem) {
      if (live() && initialised && !resyncing) useGameStore.getState().appendRoomLog(item);
    },
    onConnection(status: 'online' | 'reconnecting' | 'closed') {
      if (!live()) return;
      if (status === 'closed') {
        useGameSession.setState({ status: 'error', error: 'closed', reconnecting: false });
        return;
      }
      // Back online: the room's flag (info on reconnect) decides; a decision lost with the old
      // socket must be possible again.
      useGameSession.setState(
        status === 'reconnecting'
          ? { reconnecting: true }
          : { reconnecting: false, mulliganSent: false, rpsSent: null },
      );
    },
  };

  joinGame(gameId, handlers, takeRoomPassword(gameId)).then(
    (joined) => {
      if (!live()) {
        joined.leave();
        return;
      }
      game = joined;
      const readOnly = () => useGameSession.getState().spectator;
      active = {
        sendAction: (action) => {
          if (!readOnly()) joined.sendAction(action);
        },
        decideMulligan: (wanted) => {
          if (readOnly()) return;
          const session = useGameSession.getState();
          if (session.mulliganSent || session.bottomMulliganDecided) return;
          useGameSession.setState({ mulliganSent: true });
          joined.decideMulligan(wanted);
        },
        pickRps: (choice) => {
          const { rps, rpsSent } = useGameSession.getState();
          if (readOnly() || !rps || rps.own || rps.startingPlayer !== null) return;
          if (rpsSent?.round === rps.round) return;
          // Locked at once on screen; the room's status confirms it (and ignores a second pick).
          useGameSession.setState({ rpsSent: { round: rps.round, choice } });
          joined.pickRps(rps.round, choice);
        },
        rematch: () => {
          const { rematchVotes, bottomSeat } = useGameSession.getState();
          if (!readOnly()) joined.voteRematch(!rematchVotes[bottomSeat]);
        },
        deckPick: (request) => {
          const { deckPick: pick, bottomSeat } = useGameSession.getState();
          if (readOnly() || !pick || pick.resolved) return;
          // Same checks as the room (it drops anything else): no prediction, the status confirms.
          if (request.kind === 'reroll' ? pick.rerolled : pick.ready[bottomSeat]) return;
          if (request.kind === 'choose' && !pick.matchup.includes(request.deckId)) return;
          if (request.kind === 'ready' && pick.chosen[bottomSeat] === null) return;
          joined.sendDeckPick(request);
        },
        startInactivityTimer: () => {
          const { inactivity, bottomSeat } = useGameSession.getState();
          // Same checks as the room: only the inactive seat's opponent, once per notice.
          if (readOnly() || !inactivity?.noticeAvailable) return;
          if (inactivity.inactiveSeat === null || inactivity.inactiveSeat === bottomSeat) return;
          joined.startInactivityTimer();
        },
        pilePeek: (request) => {
          if (!readOnly()) joined.sendPilePeek?.(request);
        },
        lobby: (request) => {
          const { lobby } = useGameSession.getState();
          if (lobby && !lobby.started) joined.sendLobby?.(request);
        },
        sendChat: (text) => {
          if (normalizeChatText(text) === null) return false;
          if (readOnly()) {
            // Spectators write only in their own chat (ADR-081).
            if (useGameSession.getState().chatChannel !== 'spectators') return false;
            if (!joined.sendSpectatorChat) return false;
            joined.sendSpectatorChat(text);
            return true;
          }
          joined.sendChat(text);
          return true;
        },
        swapPerspective: () => {
          const session = useGameSession.getState();
          if (!session.spectator || !info) return;
          const perspective: Seat = session.perspective === 0 ? 1 : 0;
          useGameSession.setState({
            perspective,
            ...sessionFromInfo(info, userId, perspective),
          });
          // Dialogs of the old bottom seat close; nothing replays.
          boardUi.set(GAME_UI_RESET);
          cancelCardFlights();
          useGameStore.getState().setSeat(perspective);
        },
        stop: () => joined.leave(),
      };
    },
    (error: unknown) => {
      if (!live()) return;
      console.debug('[game] join failed', error);
      const code = error instanceof RoomJoinError ? error.code : 0;
      const reason = error instanceof RoomJoinError ? error.message : '';
      failGame(
        isRoomGone(error) || code === 410
          ? 'not_found'
          : code === 403 && (reason === 'private' || reason === 'kicked' || reason === 'blocked')
            ? 'not_allowed'
            : code === 403 && reason === 'password'
              ? 'password'
              : (code === 409 && reason === 'full') || (code === 403 && reason === 'no_spectators')
                ? 'full'
                : code === 401 || code === 403
                  ? 'unauthenticated'
                  : 'failed',
      );
    },
  );
}

/** Shows the online game page's error state (e.g. the card data could not be loaded). */
function failGame(error: GameError) {
  useGameSession.setState({ status: 'error', error, reconnecting: false });
}

function endGame() {
  attempt += 1;
  active?.stop();
  active = null;
  useGameStore.getState().reset();
  useChatStore.getState().reset();
  chatRead.begin(null);
  boardUi.set({ revealing: null, finishingBlowPrompt: false, endPlay: 0, endClosed: false });
  cancelCardFlights();
  useGameSession.setState(IDLE_SESSION);
}

function sendAction(action: ClientAction) {
  active?.sendAction(action);
}

/** The own mulligan decision (online seats only; the playground never asks, divergence #170). */
function decideMulligan(wanted: boolean) {
  active?.decideMulligan(wanted);
}

/** Locks the own rock-paper-scissors move of the open round (online seats only). */
function pickRps(choice: RpsChoice) {
  active?.pickRps(choice);
}

/** Starter games (ADR-066): choose / lock the own deck or toggle the reroll vote. */
function deckPick(request: DeckPickRequest) {
  active?.deckPick(request);
}

/** Online custom rooms (ADR-078): a lobby-stage request (settings, role, deck, kick, start). */
function lobbyRequest(request: LobbyRequest) {
  active?.lobby(request);
}

/** Online (ADR-067): the opponent of the inactive seat starts its 60 s countdown. */
function startInactivityTimer() {
  active?.startInactivityTimer();
}

/**
 * "Look at top card" (ADR-085): tells the room the own look opened (on top card `uid`) or
 * closed, so the other seat and spectators see it face down. Local games send nothing.
 */
export function sendPilePeek(request: PilePeekRequest) {
  active?.pilePeek(request);
}

/** The rock-paper-scissors stage finished its reveal: the board (and mulligan) shows. */
function finishRps() {
  useGameSession.setState({ rpsDone: true });
}

/**
 * Rematch (ADR-063): online the own vote toggles (both votes restart the game in the room);
 * local (/playground) the game restarts at once with the last deck.
 */
function rematch() {
  active?.rematch();
}

/** The own seat gives up (ADR-063): `result` = the other seat wins. */
function surrender() {
  sendAction({ type: 'surrender', seat: useGameStore.getState().seat });
}

/** The defender's answer to a finishing blow (ADR-063): admit defeat, or object. */
function answerFinishingBlow(admit: boolean) {
  boardUi.set({ finishingBlowPrompt: false });
  const seat = useGameStore.getState().seat;
  sendAction({ type: admit ? 'admitDefeat' : 'objectFinishingBlow', seat });
}

/**
 * False when the text was rejected (empty / too long, or a spectator in the players' chat); the
 * input keeps it then. A spectator in the spectators' chat writes there (ADR-081).
 */
function sendChat(text: string): boolean {
  return active?.sendChat(text) ?? false;
}

/** Spectators (ADR-081): flips the seat shown at the bottom ("Swap perspective"). */
function swapPerspective() {
  active?.swapPerspective();
}

/** Spectators (ADR-081): which chat the chat panel shows (and writes to). */
function setChatChannel(channel: 'players' | 'spectators') {
  useGameSession.setState({ chatChannel: channel });
}

const api = {
  startGame,
  joinOnlineGame,
  failGame,
  endGame,
  sendAction,
  decideMulligan,
  pickRps,
  deckPick,
  startInactivityTimer,
  sendPilePeek,
  lobbyRequest,
  finishRps,
  rematch,
  surrender,
  answerFinishingBlow,
  sendChat,
  swapPerspective,
  setChatChannel,
} as const;
export type GameRelayApi = typeof api;

/** Stable functions; the hook exists so components never import the relay. */
export function useGameRelay(): GameRelayApi {
  return api;
}

// Dev/e2e only: scripted setups (perf fixture, deterministic hands). Stripped from production.
if (import.meta.env.DEV) {
  (globalThis as Record<string, unknown>).__drasilGame = {
    relay,
    sendAction,
    getState: () => useGameStore.getState(),
    getSession: () => useGameSession.getState(),
  };
}
