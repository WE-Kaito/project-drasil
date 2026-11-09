/**
 * Room passwords typed in the room list's join dialog (human 2026-11-09), handed to the game
 * page's join outside React: set before navigating to `/game/:id`, taken (and forgotten) by the
 * join. Kept in memory only, never stored.
 */
const pending = new Map<string, string>();

export function setRoomPassword(gameId: string, password: string): void {
  pending.set(gameId, password);
}

/** The password for `gameId`, removed; undefined when none was typed. */
export function takeRoomPassword(gameId: string): string | undefined {
  const password = pending.get(gameId);
  pending.delete(gameId);
  return password;
}
