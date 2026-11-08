import type { FriendUser } from '@drasil/shared';
import { cn } from '@/lib/utils';
import { Avatar } from '../../atoms/Avatar';
import { RoundAvatar } from '../../atoms/RoundAvatar';

/** A user's avatar like elsewhere (ADR-065): the Discord picture round when on, else the sprite. */
export function FriendAvatar({ user, className }: { user: FriendUser; className?: string }) {
  return user.discordAvatarUrl ? (
    <RoundAvatar src={user.discordAvatarUrl} alt="" className={cn('size-7', className)} />
  ) : (
    <Avatar avatarId={user.avatarId} alt="" className={cn('size-7', className)} />
  );
}
