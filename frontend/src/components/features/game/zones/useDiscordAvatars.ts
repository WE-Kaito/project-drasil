import { useMe } from '../../../../data/useMe';
import { useGameSession } from '../useGameRelay';

/**
 * Discord avatar URLs of the two board seats (ADR-065; null: the sprite shows). Online both come
 * from the room's seat info (as stored when the seat was created); `/playground` takes the own seat from
 * `MeUser` and the solo opponent never has one.
 */
export function useBottomDiscordAvatar(): string | null {
  const { data: me } = useMe();
  const local = useGameSession((s) => s.mode === 'local');
  const seatUrl = useGameSession((s) => s.bottomDiscordAvatarUrl);
  if (!local) return seatUrl;
  return me && !me.banned && me.useDiscordAvatar ? me.discordAvatarUrl : null;
}

export function useTopDiscordAvatar(): string | null {
  return useGameSession((s) => s.topDiscordAvatarUrl);
}
