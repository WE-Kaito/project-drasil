import { sendLobbyInvite } from '../../../colyseus/adapter';
import { createLobby } from '../../../data/lobbies';
import { useLobbyInviteStore } from '../../../state/lobbyInviteStore';
import { readQuickPlayPrefs } from '../gameLobby/quickPlayStore';
import { useGameSession } from '../game/useGameRelay';

/*
 * The friends panel's Invite (ADR-078). In a custom room's lobby (not started) the friend is
 * invited into it at once. Otherwise a private room is created (format: my last Quick Play
 * format), I am taken there, and the invite goes out as soon as the room's lobby status shows me
 * in it (the presence room only accepts invites from members). Answers land in
 * `useLobbyInviteStore.result`.
 */

/** The invite waiting for me to enter the room just created for it. */
let pending: { gameId: string; userId: string } | null = null;

const fail = (userId: string) =>
  useLobbyInviteStore.getState().setResult({ userId, error: 'unavailable' });

function send(gameId: string, userId: string) {
  if (!sendLobbyInvite(gameId, userId)) fail(userId);
}

useGameSession.subscribe((session) => {
  const lobby = session.lobby;
  if (!pending || !lobby || lobby.started || lobby.gameId !== pending.gameId) return;
  const { gameId, userId } = pending;
  pending = null;
  send(gameId, userId);
});

/** The custom room I am in right now (lobby stage), if any. */
export function currentLobbyId(meId: string): string | null {
  const lobby = useGameSession.getState().lobby;
  return lobby && !lobby.started && lobby.participants.some((p) => p.userId === meId)
    ? lobby.gameId
    : null;
}

/** Invites `userId`; `go` opens a newly created room's page. */
export async function inviteFriend(
  userId: string,
  meId: string,
  go: (path: string) => void,
): Promise<void> {
  useLobbyInviteStore.getState().setResult(null);
  const current = currentLobbyId(meId);
  if (current) {
    send(current, userId);
    return;
  }
  try {
    const { gameId } = await createLobby({
      format: readQuickPlayPrefs(meId).format,
      visibility: 'private',
    });
    pending = { gameId, userId };
    go(`/game/${gameId}`);
  } catch (error) {
    console.debug('[invite] creating the room failed', error);
    fail(userId);
  }
}
