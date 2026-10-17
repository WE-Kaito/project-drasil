/** `GET /api/me` 200 body. */
export interface MeUser {
  id: string;
  discordId: string | null;
  displayName: string;
  avatar: string | null;
}

/** `GET /api/me` 403 body. */
export interface BannedResponse {
  error: 'banned';
  reason: string | null;
}
