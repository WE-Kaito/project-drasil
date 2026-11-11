/** `GET /api/me` and `PATCH /api/me` 200 body. */
export interface MeUser {
  id: string;
  discordId: string;
  displayName: string;
  /** Selected avatar (`AVATARS` id); `DEFAULT_AVATAR_ID` for new users. */
  avatarId: string;
  /** Finished online games won in the standard / starter-deck-pairs format (ADR-064). */
  winsStandard: number;
  winsStarter: number;
  /** `winsStandard + winsStarter`, computed by `/api/me` (no column; human 2026-11-08). */
  winsTotal: number;
  /** Finished online games played, won or lost (ADR-064). */
  gamesPlayed: number;
  /** The Discord avatar replaces the sprite on the board / end screen (ADR-065). */
  useDiscordAvatar: boolean;
  /** `winsStandard + winsStarter >= DISCORD_AVATAR_UNLOCK_WINS` or an admin (ADR-065). */
  discordAvatarUnlocked: boolean;
  /** The user's Discord avatar (or Discord's default avatar) as a static PNG URL. */
  discordAvatarUrl: string;
  /** In `ADMIN_DISCORD_IDS`: the admin area (gavel button) shows (ADR-083). */
  isAdmin: boolean;
  /** Reports against the user younger than 90 days (ADR-083); drives the warning dialog. */
  activeReports: number;
}

/** `PATCH /api/me` request body; at least one field. */
export interface UpdateMeRequest {
  displayName?: string;
  avatarId?: string;
  /** `true` only when `discordAvatarUnlocked`; `false` is always allowed (ADR-065). */
  useDiscordAvatar?: boolean;
}

/** `PATCH /api/me` 400 body. */
export interface UpdateMeError {
  error:
    | 'invalid_display_name'
    | 'invalid_avatar'
    | 'invalid_discord_avatar'
    | 'nothing_to_update'
    | 'discord_avatar_locked';
}

/** `PATCH /api/me` 409 body: another user has that display name (case-insensitive). */
export interface UpdateMeConflict {
  error: 'name_taken';
}

/** `GET /api/me` 403 body. */
export interface BannedResponse {
  error: 'banned';
  reason: string | null;
}
