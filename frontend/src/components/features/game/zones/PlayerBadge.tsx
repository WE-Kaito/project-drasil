import { useMe } from '../../../../data/useMe';
import { Avatar } from '../../../atoms/Avatar';

/** The seat's player: avatar sprite and display name (top-left cell of the board half). */
export function PlayerBadge() {
  const { data: me } = useMe();
  if (!me || me.banned) return null;
  return (
    <div
      data-testid="player-badge"
      className="flex h-full min-w-0 flex-col items-center justify-center gap-1 p-1"
    >
      <Avatar avatarId={me.avatarId} alt={me.displayName} />
      <span className="max-w-full truncate text-xs text-white/80 max-sm:hidden">
        {me.displayName}
      </span>
    </div>
  );
}
