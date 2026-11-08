/*
 * Who is seated in a game room right now (ADR-076), for the presence list's `inGame`. Game rooms
 * live in this process's memory (one backend instance, ADR-060), so a process-local registry is
 * enough: `GameRoom` reports its seated users, `PresenceRoom` listens and re-broadcasts.
 */

/** userId → ids of the game rooms seating them. */
const seated = new Map<string, Set<string>>();
const listeners = new Set<(userId: string) => void>();

function emit(userId: string) {
  for (const listener of listeners) {
    try {
      listener(userId);
    } catch (error) {
      console.error('inGame listener failed', error);
    }
  }
}

/** Marks / unmarks `userId` as seated in `roomId`; listeners hear only real changes of `inGame`. */
export function setSeated(roomId: string, userId: string, isSeated: boolean) {
  const rooms = seated.get(userId);
  const before = rooms !== undefined && rooms.size > 0;
  if (isSeated) {
    if (rooms) rooms.add(roomId);
    else seated.set(userId, new Set([roomId]));
  } else if (rooms) {
    rooms.delete(roomId);
    if (rooms.size === 0) seated.delete(userId);
  }
  if (before !== isInGame(userId)) emit(userId);
}

/** The room closed: everyone it seated is released. */
export function releaseRoom(roomId: string) {
  for (const [userId, rooms] of [...seated]) {
    if (rooms.has(roomId)) setSeated(roomId, userId, false);
  }
}

export function isInGame(userId: string): boolean {
  return (seated.get(userId)?.size ?? 0) > 0;
}

/** Subscribes to `inGame` changes; returns the unsubscribe function. */
export function onInGameChange(listener: (userId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether `roomId` currently seats `userId` (tests). */
export function isSeatedIn(roomId: string, userId: string): boolean {
  return seated.get(userId)?.has(roomId) ?? false;
}
