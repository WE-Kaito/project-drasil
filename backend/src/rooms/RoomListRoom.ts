import { Room, ServerError, type AuthContext, type Client, type Delayed } from '@colyseus/core';
import { ROOM_LIST, visibleRooms, type RoomListMessage } from '@drasil/shared';
import { blockedEither } from '../friends/friendStore';
import { allLobbies, onLobbiesChange } from './lobbyRegistry';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/** `client.auth` of a room list viewer: the user plus their blocks (both directions). */
export interface RoomListAuth extends RoomAuth {
  blockedIds: string[];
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
      return { ...auth, blockedIds: await blockedEither(auth.userId) };
    } catch (error) {
      console.error('room list: loading the blocks failed', error);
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

  override onDispose() {
    this.stopListening?.();
    this.stopListening = null;
    this.flushTimer?.clear();
    this.flushTimer = null;
  }

  private listFor(client: Client): RoomListMessage {
    const auth = client.auth as RoomListAuth;
    return { rooms: visibleRooms(allLobbies(), auth.blockedIds) };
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
