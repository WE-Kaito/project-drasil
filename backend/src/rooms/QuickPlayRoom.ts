import { Room, ServerError, matchMaker, type AuthContext, type Client } from '@colyseus/core';
import {
  GAME_ROOM,
  QUICK_PLAY_MATCHED,
  QUICK_PLAY_QUEUED,
  QUICK_PLAY_REPLACED_CODE,
  isQuickPlayFormat,
  pairableIndices,
  quickPlayBlocker,
  type QuickPlayFormat,
  type QuickPlayMatched,
  type QuickPlayQueued,
} from '@drasil/shared';
import { getCardIndex } from '../cards/cardIndex';
import { blockedEither } from '../friends/friendStore';
import { registerGameSetup, takeGameSetup, type GameSetupPlayer } from './gameSetups';
import { loadQuickPlayDeck, type QuickPlayDeck } from './quickPlayDecks';
import { closeUserConnections } from './banKick';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/**
 * `client.auth` of a queued client: the user plus the server-loaded, eligible deck (a deck
 * format); null for Starter, whose decks are picked in the game room (ADR-066).
 */
export interface QuickPlayAuth extends RoomAuth {
  format: QuickPlayFormat;
  deck: QuickPlayDeck | null;
  /** Users this one blocks or is blocked by, loaded on join: never paired with them (ADR-075). */
  blockedIds: string[];
}

interface Waiting {
  client: Client;
  auth: QuickPlayAuth;
}

const DECK_KEY_MAX = 128;
/** A matched client that has not left the queue room by itself is dropped after this. */
const MATCHED_LEAVE_FALLBACK_MS = 10_000;

/**
 * Quick Play queue, one room per format (`define(...).filterBy(['format'])`, ADR-060): the
 * `QUICK_PLAY_FORMATS` (human 2026-11-09; never "Unlimited + Custom Cards", ADR-096), so players are only paired
 * within one format and the queue counts are per format. Plain messages, no schema state.
 *
 * - `onAuth` signs the user in (session token). A deck format: it loads the chosen deck
 *   server-side (`loadQuickPlayDeck`: own deck from the DB, starter from the registry) and checks
 *   it with the shared `quickPlayBlocker` (the format in the deck's server-computed
 *   `allowedFormats`), the lobby UI's own rule. Starter (ADR-066): no deck; a `deckKey`
 *   is ignored, the players pick their decks in the game room. Rejections: 400 bad format / deck
 *   key, 404 unknown deck, 422 deck not eligible, 503 card data not loaded yet.
 * - A successful join is the server's acknowledgement: the client shows "searching" only then.
 * - The same user queuing again (another tab) replaces the older connection, which is closed
 *   with `QUICK_PLAY_REPLACED_CODE`.
 * - Every size change sends `QUICK_PLAY_QUEUED { count }` to everyone queued.
 * - Two waiting users (first come, first served) get a new game room (`matchMaker.createRoom`
 *   with a registered setup); both are taken out of the queue at once and receive
 *   `QUICK_PLAY_MATCHED { gameId }`; the client then leaves (closed by the server after 10 s
 *   otherwise). Leaving the room before that cancels the search.
 * - The game room is set up like a custom room of the queue's format (ADR-080): deck formats
 *   play with the own decks (wins count as Standard), Starter Matchups opens the deck pick.
 * - Blocks (ADR-075): two users are never paired when either blocks the other (every format).
 *   `onAuth` loads the user's blocks in both directions; pairing takes the oldest waiting user
 *   with the oldest one after them they may play (`pairableIndices`), so a blocked pair simply
 *   keeps waiting for someone else. Blocks made while queued apply from the next search.
 */
export class QuickPlayRoom extends Room {
  private format: QuickPlayFormat = 'standard';
  private readonly queue: Waiting[] = [];

  static override async onAuth(
    token: string,
    options: { token?: unknown; format?: unknown; deckKey?: unknown } | undefined,
    _context: AuthContext,
  ): Promise<QuickPlayAuth> {
    const auth = await authenticateRoomJoin(token, options);
    const format = options?.format;
    if (!isQuickPlayFormat(format)) throw new ServerError(400, 'bad_format');
    if (!getCardIndex()) throw new ServerError(503, 'cards_unavailable');
    let blockedIds: string[];
    try {
      blockedIds = await blockedEither(auth.userId);
    } catch (error) {
      console.error('quick play: loading the blocks failed', error);
      throw new ServerError(503, 'blocks_unavailable');
    }
    if (format === 'starter') return { ...auth, format, deck: null, blockedIds };
    const deckKey = options?.deckKey;
    if (typeof deckKey !== 'string' || deckKey.length === 0 || deckKey.length > DECK_KEY_MAX)
      throw new ServerError(400, 'bad_deck');
    let deck: QuickPlayDeck | null;
    try {
      deck = await loadQuickPlayDeck(auth.userId, deckKey);
    } catch (error) {
      console.error('quick play: loading the deck failed', error);
      throw new ServerError(503, 'decks_unavailable');
    }
    if (!deck) throw new ServerError(404, 'deck_not_found');
    if (quickPlayBlocker(format, deck) !== null) throw new ServerError(422, 'deck_not_eligible');
    return { ...auth, format, deck, blockedIds };
  }

  override onCreate(options: { format?: unknown } | undefined) {
    if (!isQuickPlayFormat(options?.format)) throw new ServerError(400, 'bad_format');
    this.format = options.format;
    this.maxClients = 10000;
  }

  override onJoin(client: Client) {
    const auth = client.auth as QuickPlayAuth;
    // `joinById` into the other format's queue: the deck was checked for `auth.format`.
    if (auth.format !== this.format) throw new ServerError(400, 'bad_format');
    const older = this.queue.findIndex((w) => w.auth.userId === auth.userId);
    if (older >= 0) {
      const [replaced] = this.queue.splice(older, 1);
      replaced!.client.leave(QUICK_PLAY_REPLACED_CODE);
    }
    this.queue.push({ client, auth });
    this.broadcastCount();
    this.pairUp();
  }

  /** Live ban (ADR-083, via `kickBannedUser`): closes the user's connections here. */
  kickBanned(userId: string) {
    closeUserConnections(this, userId);
  }

  override onLeave(client: Client) {
    const at = this.queue.findIndex((w) => w.client.sessionId === client.sessionId);
    if (at < 0) return;
    this.queue.splice(at, 1);
    this.broadcastCount();
  }

  /** Users waiting right now (tests). */
  waitingUserIds(): string[] {
    return this.queue.map((w) => w.auth.userId);
  }

  private broadcastCount() {
    const message: QuickPlayQueued = { count: this.queue.length };
    this.broadcast(QUICK_PLAY_QUEUED, message);
  }

  private pairUp() {
    for (;;) {
      const pair = pairableIndices(this.queue.map((w) => w.auth));
      if (!pair) return;
      const [i, j] = pair;
      const b = this.queue.splice(j, 1)[0]!;
      const a = this.queue.splice(i, 1)[0]!;
      this.broadcastCount();
      this.match(a, b).catch((error: unknown) => console.error('quick play: match failed', error));
    }
  }

  private connected(w: Waiting) {
    return this.clients.includes(w.client);
  }

  private async match(a: Waiting, b: Waiting) {
    const player = (w: Waiting): GameSetupPlayer => ({
      userId: w.auth.userId,
      displayName: w.auth.displayName,
      avatarId: w.auth.avatarId,
      discordAvatarUrl: w.auth.discordAvatarUrl,
      deck: w.auth.deck,
    });
    const setupId = registerGameSetup({ format: this.format, players: [player(a), player(b)] });
    let gameId: string;
    try {
      gameId = (await matchMaker.createRoom(GAME_ROOM, { setupId })).roomId;
    } catch (error) {
      takeGameSetup(setupId);
      console.error('quick play: creating the game room failed', error);
      this.requeue([a, b]);
      return;
    }
    // Someone cancelled while the room was being created: no game, the other one waits on.
    if (!this.connected(a) || !this.connected(b)) {
      matchMaker
        .remoteRoomCall(gameId, 'disconnect')
        .catch((error: unknown) => console.error('quick play: closing the game failed', error));
      this.requeue([a, b]);
      return;
    }
    const matched: QuickPlayMatched = { gameId };
    for (const w of [a, b]) {
      // A client still finishing its join has the message buffered until it is in; closing it
      // right away could drop the message. The client leaves on `matched` itself; this is only
      // the fallback for one that does not.
      w.client.send(QUICK_PLAY_MATCHED, matched);
      setTimeout(() => {
        if (this.connected(w)) w.client.leave();
      }, MATCHED_LEAVE_FALLBACK_MS);
    }
  }

  /** Puts still connected players back at the head of the queue, in their order. */
  private requeue(players: Waiting[]) {
    const back = players.filter((w) => this.connected(w));
    if (back.length === 0) return;
    this.queue.unshift(...back);
    this.broadcastCount();
    this.pairUp();
  }
}
