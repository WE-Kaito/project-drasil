import { useMe } from '../../../../data/useMe';
import { Avatar } from '../../../atoms/Avatar';
import { useGameSession } from '../useGameRelay';

/**
 * The seat's player: the avatar sprite only (no name, no tile), scaled to fill its cell above the
 * trash. Not mirrored (human 2026-10-25); only the opponent's avatar is. A spectator sees the
 * bottom seat's player instead of themselves.
 */
export function PlayerBadge() {
  const { data: me } = useMe();
  const seatAvatar = useGameSession((s) => s.bottomAvatarId);
  const seatName = useGameSession((s) => s.bottomName);
  if (seatAvatar) {
    return (
      <div data-testid="player-badge" className="absolute inset-0">
        <Avatar avatarId={seatAvatar} alt={seatName ?? ''} className="block size-full" />
      </div>
    );
  }
  if (!me || me.banned) return null;
  return (
    <div data-testid="player-badge" className="absolute inset-0">
      <Avatar avatarId={me.avatarId} alt={me.displayName} className="block size-full" />
    </div>
  );
}
