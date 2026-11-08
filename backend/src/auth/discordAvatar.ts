import { DISCORD_AVATAR_UNLOCK_WINS, discordAvatarUrl } from '@drasil/shared';
import type { User } from '../db/schema';
import { isAdminDiscordId } from './admin';

type AvatarUser = Pick<
  User,
  'discordId' | 'discordAvatar' | 'winsStandard' | 'winsStarter' | 'useDiscordAvatar'
>;

/** 100 wins (standard + starter) or an admin (`ADMIN_DISCORD_IDS`) unlock the option (ADR-065). */
export const discordAvatarUnlocked = (user: AvatarUser) =>
  user.winsStandard + user.winsStarter >= DISCORD_AVATAR_UNLOCK_WINS ||
  isAdminDiscordId(user.discordId);

/** The option as it takes effect: switched on and (still) unlocked. */
export const usesDiscordAvatar = (user: AvatarUser) =>
  user.useDiscordAvatar && discordAvatarUnlocked(user);

/** The URL a game seat shows (`GameSeatInfo.discordAvatarUrl`), null for the sprite. */
export const seatDiscordAvatarUrl = (user: AvatarUser) =>
  usesDiscordAvatar(user) ? discordAvatarUrl(user.discordId, user.discordAvatar) : null;
