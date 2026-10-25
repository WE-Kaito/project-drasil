import { useMe } from '../../../../data/useMe';
import { Avatar } from '../../../atoms/Avatar';

/**
 * The seat's player: the avatar sprite only (no name, no tile), scaled to fill its cell above the
 * trash. Not mirrored (human 2026-10-25); only the opponent's avatar is.
 */
export function PlayerBadge() {
  const { data: me } = useMe();
  if (!me || me.banned) return null;
  return (
    <div data-testid="player-badge" className="absolute inset-0">
      <Avatar avatarId={me.avatarId} alt={me.displayName} className="block size-full" />
    </div>
  );
}
