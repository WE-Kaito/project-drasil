import {
  REPORT_ERROR_TEXT,
  type ReportError,
  type ReportErrorCode,
  type ReportRequest,
} from '@drasil/shared';
import { useMutation } from '@tanstack/react-query';

/* User reports over REST `POST /api/reports` (ADR-083). */

/** A rejected report; `code` is the server's error code when there is one. */
export class ReportFailed extends Error {
  readonly code: ReportErrorCode | null;
  constructor(code: ReportErrorCode | null) {
    super(code ?? 'report_failed');
    this.code = code;
  }
}

/** The user-facing text of a rejected report (429: "Too many reports, try again later."). */
export const reportErrorText = (error: unknown) =>
  error instanceof ReportFailed && error.code
    ? REPORT_ERROR_TEXT[error.code]
    : 'The report could not be sent.';

async function sendReport(request: ReportRequest): Promise<void> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api/reports`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!res.ok) {
    const parsed = (await res.json().catch(() => null)) as ReportError | null;
    throw new ReportFailed(
      parsed && typeof parsed.error === 'string' && parsed.error in REPORT_ERROR_TEXT
        ? parsed.error
        : null,
    );
  }
}

export const useReportUser = () => useMutation({ mutationFn: sendReport });
