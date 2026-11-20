import {
  CUSTOM_CARD_ERROR_TEXT,
  VERIFY_IMAGE_ERROR_TEXT,
  type CustomCardDto,
  type CustomCardErrorCode,
  type CustomCardList,
  type CustomCardSaveRequest,
  type VerifyImageError,
  type VerifyImageErrorCode,
  type VerifyImageResponse,
} from '@drasil/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/* Custom card creator (ADR-088): the art check before a save, `POST /api/custom-cards/verify-image` (ADR-090). */

/** A failed check (not a verdict); `code` is the server's error code when there is one. */
export class VerifyImageFailed extends Error {
  readonly code: VerifyImageErrorCode | null;
  constructor(code: VerifyImageErrorCode | null) {
    super(code ?? 'verify_failed');
    this.code = code;
  }
}

/** The user-facing text of a failed check. */
export const verifyImageErrorText = (error: unknown) =>
  error instanceof VerifyImageFailed && error.code
    ? VERIFY_IMAGE_ERROR_TEXT[error.code]
    : 'The image could not be checked, try again.';

async function verifyImage(url: string): Promise<VerifyImageResponse> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/custom-cards/verify-image`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    const parsed = (await res.json().catch(() => null)) as VerifyImageError | null;
    throw new VerifyImageFailed(
      parsed && typeof parsed.error === 'string' && parsed.error in VERIFY_IMAGE_ERROR_TEXT
        ? parsed.error
        : null,
    );
  }
  return (await res.json()) as VerifyImageResponse;
}

export const useVerifyCustomCardImage = () => useMutation({ mutationFn: verifyImage });

// --- Saved custom cards (ADR-091) ------------------------------------------------------------

export const myCustomCardsQueryKey = ['custom-cards', 'mine'] as const;

/** A failed save / delete; `code` is the server's error code when there is one. */
export class CustomCardRequestFailed extends Error {
  readonly code: CustomCardErrorCode | null;
  constructor(code: CustomCardErrorCode | null, status: number) {
    super(code ?? `custom card request failed with ${status}`);
    this.code = code;
  }
}

/** The user-facing text of a failed save / delete. */
export function customCardErrorText(error: unknown): string {
  const code = error instanceof CustomCardRequestFailed ? error.code : null;
  if (code === null) return 'The card could not be saved, try again.';
  if (code in VERIFY_IMAGE_ERROR_TEXT) return VERIFY_IMAGE_ERROR_TEXT[code as VerifyImageErrorCode];
  return CUSTOM_CARD_ERROR_TEXT[code as keyof typeof CUSTOM_CARD_ERROR_TEXT];
}

async function failed(res: Response): Promise<never> {
  const parsed = (await res.json().catch(() => null)) as { error?: unknown } | null;
  const code =
    parsed && typeof parsed.error === 'string' && parsed.error !== ''
      ? (parsed.error as CustomCardErrorCode)
      : null;
  throw new CustomCardRequestFailed(code, res.status);
}

const customApi = (path: string) => `${import.meta.env.VITE_API_URL}/api/custom-cards${path}`;

/** The own custom cards (newest first), their count and the limit. */
export function useMyCustomCards() {
  return useQuery({
    queryKey: myCustomCardsQueryKey,
    queryFn: async (): Promise<CustomCardList> => {
      const res = await fetch(customApi('/mine'), { credentials: 'include' });
      if (!res.ok) return failed(res);
      return (await res.json()) as CustomCardList;
    },
    staleTime: 30_000,
  });
}

/** Creates (`number` null) or replaces (`number` = `CUSTOM-…`) an own card. */
export function useSaveCustomCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      number,
      body,
    }: {
      number: string | null;
      body: CustomCardSaveRequest;
    }): Promise<CustomCardDto> => {
      const res = await fetch(customApi(number ? `/${encodeURIComponent(number)}` : ''), {
        method: number ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) return failed(res);
      return (await res.json()) as CustomCardDto;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: myCustomCardsQueryKey }),
  });
}

/** Deletes an own card. */
export function useDeleteCustomCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (number: string) => {
      const res = await fetch(customApi(`/${encodeURIComponent(number)}`), {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) return failed(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: myCustomCardsQueryKey }),
  });
}
