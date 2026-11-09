import type { CreateLobbyRequest, CreateLobbyResult } from '@drasil/shared';
import { useMutation } from '@tanstack/react-query';

/*
 * Custom rooms over REST (ADR-078): `POST /api/lobbies` opens a room in its lobby stage and
 * answers its id; the page then opens `/game/:id`, which joins it like any game.
 */

/** A refused create; `status` is the HTTP status (429: too many open rooms, 503: unavailable). */
export class CreateLobbyFailed extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`create lobby failed with ${status}`);
    this.status = status;
  }
}

export const createLobbyErrorText = (error: unknown) =>
  error instanceof CreateLobbyFailed && error.status === 429
    ? 'You already have open rooms. Close one first.'
    : error instanceof CreateLobbyFailed && error.status === 503
      ? 'Card data is still loading. Try again in a moment.'
      : 'The room could not be created. Try again.';

export async function createLobby(body: CreateLobbyRequest): Promise<CreateLobbyResult> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/lobbies`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new CreateLobbyFailed(res.status);
  return (await res.json()) as CreateLobbyResult;
}

export function useCreateLobby() {
  return useMutation({ mutationFn: createLobby });
}
