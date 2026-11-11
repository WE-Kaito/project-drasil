import { Room, ServerError, type AuthContext, type Client, type Delayed } from '@colyseus/core';
import { ROOM_LIST, visibleGames, visibleRooms, type RoomListMessage } from '@drasil/shared';
import { blockedEither, friendIdsOf } from '../friends/friendStore';
import { allGames, allLobbies, onLobbiesChange } from './lobbyRegistry';
import { closeUserConnections } from './banKick';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/** `client.auth` of a room list viewer: the user plus their blocks (both directions) and friends. */
export interface RoomListAuth extends RoomAuth {
  blockedIds: string[];
  friendIds: string[];
}

/** Changes within this window go out as one list (ms). */
const FLUSH_MS = 250;

/**
 * The live room list of the Play view (ADR-078): one shared room, joined only while `/game` shows
 * the Play view. It reads the process-local lobby registry (custom game rooms publish their entry
 * on every lobby change) and sends each viewer their own list (`visibleRooms`: listed public rooms
 * without a participant they block or are blocked by) on join and, coalesced, after changes.
 * Blocks are loaded once on join (a block made while the list is open applies from the next
 * visit; joining such a room is refused by the game room anyway).
 *
 * The same message carries the Spectate list (ADR-081, `visibleGames`): running games the viewer
 * may watch (listed, spectators allowed, no block with a player), with the lock only where the
 * viewer needs the password (friends of a player need none; friends are loaded on join like the
 * blocks). The Spectate window and the friends panel's Spectate buttons read it.
 */
export class RoomListRoom extends Room {
  private stopListening: (() => void) | null = null;
  private flushTimer: Delayed | null = null;

  static override async onAuth(
    token: string,
    options: { token?: unknown } | undefined,
    _context: AuthContext,
  ): Promise<RoomListAuth> {
    const auth = await authenticateRoomJoin(token, options);
    try {
      const [blockedIds, friendIds] = await Promise.all([
        blockedEither(auth.userId),
        friendIdsOf(auth.userId),
      ]);
      return { ...auth, blockedIds, friendIds };
    } catch (error) {
      console.error('room list: loading the blocks / friends failed', error);
      throw new ServerError(503, 'blocks_unavailable');
    }
  }

  override onCreate() {
    this.maxClients = 10000;
    this.stopListening = onLobbiesChange(() => this.scheduleFlush());
  }

  override onJoin(client: Client) {
    client.send(ROOM_LIST, this.listFor(client));
  }

  /** Live ban (ADR-083, via `kickBannedUser`): closes the user's connections here. */
  kickBanned(userId: string) {
    closeUserConnections(this, userId);
  }

  override onDispose() {
    this.stopListening?.();
    this.stopListening = null;
    this.flushTimer?.clear();
    this.flushTimer = null;
  }

  private listFor(client: Client): RoomListMessage {
    const auth = client.auth as RoomListAuth;
    return {
      rooms: visibleRooms(allLobbies(), auth.blockedIds),
      games: visibleGames(allGames(), {
        userId: auth.userId,
        blockedIds: auth.blockedIds,
        friendIds: auth.friendIds,
      }),
    };
  }

  private scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = this.clock.setTimeout(() => {
      this.flushTimer = null;
      try {
        for (const client of this.clients) client.send(ROOM_LIST, this.listFor(client));
      } catch (error) {
        console.error('room list: sending the list failed', error);
      }
    }, FLUSH_MS);
  }
}
