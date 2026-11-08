import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { MeUser, UpdateMeConflict, UpdateMeError, UpdateMeRequest } from '@drasil/shared';
import { meQueryKey, type Me } from './useMe';

/**
 * Rejection of `PATCH /api/me`; `code` is the server's 400 error code, or `name_taken` (409: the
 * display name belongs to another user, ADR-075), when there is one.
 */
export type UpdateMeErrorCode = UpdateMeError['error'] | UpdateMeConflict['error'];

export class UpdateMeFailed extends Error {
  readonly code: UpdateMeErrorCode | null;

  constructor(code: UpdateMeErrorCode | null) {
    super(code ?? 'update_failed');
    this.code = code;
  }
}

async function patchMe(body: UpdateMeRequest): Promise<MeUser> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/me`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 400 || res.status === 409) {
    const { error } = (await res.json()) as UpdateMeError | UpdateMeConflict;
    throw new UpdateMeFailed(error);
  }
  if (!res.ok) throw new UpdateMeFailed(null);
  return (await res.json()) as MeUser;
}

/** Saves display name and/or avatar; the `['me']` query gets the returned user. */
export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: patchMe,
    onSuccess: async (user) => {
      const me: Me = { banned: false, ...user };
      queryClient.setQueryData(meQueryKey, me);
      await queryClient.invalidateQueries({ queryKey: meQueryKey });
    },
  });
}
