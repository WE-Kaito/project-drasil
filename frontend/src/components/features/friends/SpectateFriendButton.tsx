import type { FriendUser } from '@drasil/shared';
import { faEye } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { IconButton } from '../../atoms/IconButton';
import { PasswordDialog, type PasswordTarget } from '../gameLobby/RoomList';
import { spectateTitle } from '../gameLobby/SpectateView';
import { useSpectateList } from '../gameLobby/useRoomList';

const IN_GAME = 'Not available during a game';

/**
 * The friends panel's Spectate button for a friend in a game (human 2026-11-09, ADR-081): opens
 * their game when the Spectate list offers it to me (listed, spectators allowed, no block; the
 * password dialog where I need one), else disabled with the reason. Disabled while I am seated in
 * a running game. Reads the shared room list connection (open while the panel shows such a row).
 */
export function SpectateFriendButton({
  user,
  selfInGame,
  onOpen,
}: {
  user: FriendUser;
  selfInGame: boolean;
  /** Called before navigating (closes the panel). */
  onOpen?: () => void;
}) {
  const list = useSpectateList();
  const navigate = useNavigate();
  const [asking, setAsking] = useState<PasswordTarget | null>(null);
  const game =
    list.status === 'live'
      ? list.games.find((g) => g.players.some((p) => p.userId === user.id))
      : undefined;
  const reason = selfInGame
    ? IN_GAME
    : list.status === 'loading'
      ? 'Looking for the game…'
      : list.status === 'error'
        ? 'The game list is unavailable right now'
        : !game
          ? 'This game cannot be spectated'
          : null;
  const open = () => {
    if (!game) return;
    if (game.hasPassword) {
      setAsking({ gameId: game.gameId, title: spectateTitle(game) });
      return;
    }
    onOpen?.();
    void navigate(`/game/${game.gameId}`);
  };
  return (
    <>
      <IconButton
        aria-label={`Spectate ${user.displayName}`}
        data-testid="friend-spectate"
        title={reason ?? 'Spectate'}
        unavailable={reason !== null}
        onClick={open}
      >
        <FontAwesomeIcon icon={faEye} />
      </IconButton>
      {/* Mounted only while asked: no closed dialog (a glass layer) inside the panel. */}
      {asking && (
        <PasswordDialog
          room={asking}
          action="Spectate"
          onOpen={onOpen}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}
