import { ServerError } from '@colyseus/core';
import { validateSessionToken } from '../auth/session';

/** What a room's `onAuth` returns; Colyseus exposes it as `client.auth`. */
export interface RoomAuth {
  userId: string;
  discordId: string;
  displayName: string;
  /** Selected sprite avatar (`AVATARS` id); shown to the opponent in a game room. */
  avatarId: string;
}

/**
 * Shared static `onAuth` body (Colyseus 0.18): the session token arrives as `joinOptions.token`;
 * `token` (Authorization header / `client.auth.token`) is the fallback. Missing or unknown → 401,
 * banned → 403.
 */
export async function authenticateRoomJoin(
  token: string,
  options: { token?: unknown } | undefined,
): Promise<RoomAuth> {
  const sessionToken = typeof options?.token === 'string' && options.token ? options.token : token;
  if (!sessionToken) throw new ServerError(401, 'unauthenticated');
  const result = await validateSessionToken(sessionToken, new Date());
  if (!result) throw new ServerError(401, 'unauthenticated');
  if (result.user.banned) throw new ServerError(403, 'banned');
  return {
    userId: result.user.id,
    discordId: result.user.discordId,
    displayName: result.user.displayName,
    avatarId: result.user.avatarId,
  };
}
