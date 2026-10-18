/** `GET /api/me` and `PATCH /api/me` 200 body. */
export interface MeUser {
  id: string;
  discordId: string;
  displayName: string;
  /** Selected avatar (`AVATARS` id); `DEFAULT_AVATAR_ID` for new users. */
  avatarId: string;
}

/** `PATCH /api/me` request body; at least one field. */
export interface UpdateMeRequest {
  displayName?: string;
  avatarId?: string;
}

/** `PATCH /api/me` 400 body. */
export interface UpdateMeError {
  error: 'invalid_display_name' | 'invalid_avatar' | 'nothing_to_update';
}

/** `GET /api/me` 403 body. */
export interface BannedResponse {
  error: 'banned';
  reason: string | null;
}
