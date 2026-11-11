import {
  parseReportWarningDismissal,
  reportWarningDue,
  type ReportWarningDismissal,
} from '@drasil/shared';
import { faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';

/** localStorage key of the latest dismissal (per browser; ADR-083). */
export const REPORT_WARNING_KEY = 'drasil.reportWarning';

function readDismissal(): ReportWarningDismissal | null {
  try {
    return parseReportWarningDismissal(localStorage.getItem(REPORT_WARNING_KEY));
  } catch {
    return null;
  }
}

function writeDismissal(dismissal: ReportWarningDismissal) {
  try {
    localStorage.setItem(REPORT_WARNING_KEY, JSON.stringify(dismissal));
  } catch {
    // storage blocked: the warning may show again next time
  }
}

/**
 * The warning for reported users (ADR-083), mounted once in the session layout (also over board
 * pages): from `REPORT_WARNING_THRESHOLD` active reports (`/api/me` `activeReports`) the first
 * time; after a dismissal only once 3 more reports arrived and a week passed (`reportWarningDue`).
 * Dismissing stores `{ dismissedAt, countAtDismiss }` in localStorage.
 */
export function ReportWarningDialog() {
  const { data: me } = useMe();
  // An older backend without the field: 0 (no warning).
  const active = me && !me.banned && typeof me.activeReports === 'number' ? me.activeReports : 0;
  // Read once per mount; the dismissal updates it.
  const [dismissal, setDismissal] = useState(readDismissal);
  const [now] = useState(() => Date.now());
  const titleId = useId();
  const open = reportWarningDue(active, dismissal, now);

  function dismiss() {
    const next = { dismissedAt: Date.now(), countAtDismiss: active };
    writeDismissal(next);
    setDismissal(next);
  }

  return (
    <GlassDialog
      open={open}
      onClose={dismiss}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="flex items-center gap-2 pl-2 text-base font-semibold">
          <FontAwesomeIcon icon={faTriangleExclamation} className="text-amber-300" />
          You have been reported
        </h2>
      }
    >
      {open && (
        <div data-testid="report-warning" className="flex max-w-96 flex-col gap-4 p-2">
          <p className="text-sm text-white/85">
            Other players have reported you{' '}
            <span data-testid="report-warning-count" className="font-semibold text-amber-200">
              {active}
            </span>{' '}
            times in the last 90 days. Please keep the game fair and friendly: repeated reports can
            lead to a ban.
          </p>
          <div className="flex justify-center">
            <GlassButton blur={false} size="sm" onClick={dismiss}>
              Understood
            </GlassButton>
          </div>
        </div>
      )}
    </GlassDialog>
  );
}
