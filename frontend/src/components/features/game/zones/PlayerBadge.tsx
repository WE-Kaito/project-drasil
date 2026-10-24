import { useMe } from '../../../../data/useMe';
import { Avatar } from '../../../atoms/Avatar';

/** The seat's player: avatar sprite (mirrored) and display name, no tile (top-left cell of the half). */
export function PlayerBadge() {
  const { data: me } = useMe();
  if (!me || me.banned) return null;
  return (
    <div
      data-testid="player-badge"
      className="flex h-full min-w-0 flex-col items-center justify-center gap-0.5"
    >
      {/* The own sprite faces the board centre: mirrored (the opponent's side is not). */}
      <Avatar
        avatarId={me.avatarId}
        alt={me.displayName}
        className="size-auto max-h-full min-h-0 max-w-full flex-1 -scale-x-100"
      />
      <span className="max-w-full shrink-0 truncate text-[10px] leading-tight text-white/80 max-sm:hidden">
        {me.displayName}
      </span>
    </div>
  );
}
