import { matchMaker } from '@colyseus/core';
import { PRESENCE_ROOM, type FriendsEvent } from '@drasil/shared';
import type { PresenceRoom } from './PresenceRoom';

/**
 * Tells the presence room about a renamed user so every client sees the new name right away.
 * Uses `matchMaker.remoteRoomCall` (Colyseus 0.18), which also works when the room lives in
 * another process. Best effort: a failure is logged and never fails the HTTP request.
 */
export async function notifyDisplayNameChanged(userId: string, displayName: string) {
  try {
    const rooms = await matchMaker.query({ name: PRESENCE_ROOM });
    await Promise.all(
      rooms.map((room) =>
        matchMaker.remoteRoomCall<PresenceRoom>(room.roomId, 'updateDisplayName', [
          userId,
          displayName,
        ]),
      ),
    );
  } catch (error) {
    console.error('presence rename notification failed', error);
  }
}

/**
 * Pushes a `FRIENDS_EVENT` to every open presence connection of `userId` (targeted, never a
 * broadcast; ADR-076) so their friends panel refetches. Best effort like the rename: a failure is
 * logged and never fails the HTTP request.
 */
export async function notifyFriendsEvent(userId: string, event: FriendsEvent) {
  try {
    const rooms = await matchMaker.query({ name: PRESENCE_ROOM });
    await Promise.all(
      rooms.map((room) =>
        matchMaker.remoteRoomCall<PresenceRoom>(room.roomId, 'sendFriendsEvent', [userId, event]),
      ),
    );
  } catch (error) {
    console.error('presence friends notification failed', error);
  }
}
