import { useMe } from '../../../../data/useMe';
import { Avatar } from '../../../atoms/Avatar';
import { RoundAvatar } from '../../../atoms/RoundAvatar';
import { useGameSession } from '../useGameRelay';
import { AVATAR_AREA, AVATAR_ROUND, AVATAR_SPRITE, BADGE, NAME_OWN } from './boardAvatar';
import { useBottomDiscordAvatar } from './useDiscordAvatars';

/**
 * The seat's player: the avatar sprite (at most 128 px, centred in its cell) and the display name
 * below it at the cell's bottom end, in the flow (compact: not shown, human 2026-11-15, #138; the
 * sprite's alt text keeps the name; `boardAvatar.ts`, human 2026-11-07, divergence #102). Outside compact the sprite is flipped
 * horizontally (human 2026-11-05). A spectator sees the bottom seat's player instead of
 * themselves (the room's seat info). With the Discord avatar option (ADR-065) that image shows
 * instead, round with a glass ring and not flipped.
 */
export function PlayerBadge() {
  const { data: me } = useMe();
  const seatAvatar = useGameSession((s) => s.bottomAvatarId);
  const seatName = useGameSession((s) => s.bottomName);
  const avatarId = seatAvatar ?? (me && !me.banned ? me.avatarId : null);
  const name = seatName ?? (me && !me.banned ? me.displayName : null);
  const discordUrl = useBottomDiscordAvatar();
  if (!avatarId) return null;
  return (
    <div data-testid="player-badge" className={BADGE}>
      <div className={AVATAR_AREA}>
        {discordUrl ? (
          <RoundAvatar src={discordUrl} alt={name ?? ''} className={AVATAR_ROUND} />
        ) : (
          <Avatar avatarId={avatarId} alt={name ?? ''} className={AVATAR_SPRITE} />
        )}
      </div>
      {name && (
        <span data-testid="player-name" title={name} className={NAME_OWN}>
          {name}
        </span>
      )}
    </div>
  );
}
