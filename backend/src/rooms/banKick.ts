import { matchMaker, type Client, type Room } from '@colyseus/core';
import {
  BANNED_CLOSE_CODE,
  GAME_ROOM,
  GLOBAL_CHAT_ROOM,
  PRESENCE_ROOM,
  QUICK_PLAY_ROOM,
  ROOM_LIST_ROOM,
} from '@drasil/shared';

/*
 * Live ban (ADR-083): once `POST /api/admin/users/:id/ban` has set the flag (so no new join gets
 * past `onAuth`), every room type removes the user's open connections through its `kickBanned`
 * method, reached with `matchMaker.remoteRoomCall` like the presence notifications. The presence
 * room first tells the user's tabs (`ACCOUNT_BANNED`), so they refetch `/api/me` and show the
 * banned login screen; a game room first ends the game for the banned seat.
 */

/** Room types whose instances are asked to kick a banned user (all of them implement `kickBanned`). */
const ROOM_NAMES = [GAME_ROOM, QUICK_PLAY_ROOM, ROOM_LIST_ROOM, GLOBAL_CHAT_ROOM, PRESENCE_ROOM];

/** Connections of `room` whose `client.auth.userId` is `userId`. */
export const clientsOfUser = (room: Room, userId: string): Client[] =>
  room.clients.filter((c) => (c.auth as { userId?: string } | undefined)?.userId === userId);

/** Closes every connection of `userId` in `room` with `BANNED_CLOSE_CODE`; returns how many. */
export function closeUserConnections(room: Room, userId: string): number {
  const clients = clientsOfUser(room, userId);
  for (const client of clients) client.leave(BANNED_CLOSE_CODE);
  return clients.length;
}

/**
 * Removes the banned `userId` from every room of every type. Best effort per room: a failure is
 * logged and never fails the HTTP request (the flag is already set).
 */
export async function kickBannedUser(userId: string): Promise<void> {
  try {
    const rooms = (await Promise.all(ROOM_NAMES.map((name) => matchMaker.query({ name })))).flat();
    const results = await Promise.allSettled(
      rooms.map((room) =>
        matchMaker.remoteRoomCall<Room & { kickBanned(userId: string): void }>(
          room.roomId,
          'kickBanned',
          [userId],
        ),
      ),
    );
    for (const result of results) {
      if (result.status === 'rejected') console.error('ban kick failed', result.reason);
    }
  } catch (error) {
    console.error('ban kick failed', error);
  }
}
