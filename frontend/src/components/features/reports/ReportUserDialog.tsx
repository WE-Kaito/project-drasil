import { REPORT_REASONS, type ReportContext, type ReportReason } from '@drasil/shared';
import { faCircleXmark, faFlag } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type FormEvent } from 'react';
import { reportErrorText, useReportUser } from '../../../data/reports';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassRadio } from '../../atoms/GlassRadio';
import { FILLED } from '../game/end/RematchButton';

/** Who is reported, and where (a chat message id / a game id). */
export interface ReportTarget {
  userId: string;
  displayName: string;
  context: ReportContext;
  ref: string | null;
}

/**
 * "Report player" (ADR-083): one of the six fixed reasons ("NSFW content" since ADR-090) (required, single choice), Send /
 * Cancel. Sent: a thank-you line and Close; rejected: the reason under the choices (429: too many
 * reports). Escape / the close button = Cancel.
 */
export function ReportUserDialog({
  target,
  onClose,
}: {
  target: ReportTarget | null;
  onClose: () => void;
}) {
  return target ? (
    // Keyed: a new target starts with a fresh form.
    <ReportForm key={`${target.userId}:${target.ref ?? ''}`} target={target} onClose={onClose} />
  ) : null;
}

function ReportForm({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const titleId = useId();
  const name = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const report = useReportUser();

  function send(event: FormEvent) {
    event.preventDefault();
    if (!reason || report.isPending) return;
    report.mutate({
      userId: target.userId,
      reason,
      context: target.context,
      ref: target.ref,
    });
  }

  return (
    <GlassDialog
      open
      onClose={onClose}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Report {target.displayName}
        </h2>
      }
    >
      {report.isSuccess ? (
        <div data-testid="report-dialog" className="flex flex-col items-center gap-4 p-2">
          <p
            role="status"
            data-testid="report-notice"
            data-tone="ok"
            className="text-sm text-emerald-300"
          >
            Thank you, your report was sent.
          </p>
          <GlassButton blur={false} size="sm" onClick={onClose}>
            Close
          </GlassButton>
        </div>
      ) : (
        <form data-testid="report-dialog" onSubmit={send} className="flex flex-col gap-4 p-2">
          <fieldset className="flex flex-col gap-2.5">
            <legend className="mb-2 text-sm text-white/85">
              Why are you reporting this player?
            </legend>
            {REPORT_REASONS.map((value) => (
              <GlassRadio
                key={value}
                name={name}
                value={value}
                required
                checked={reason === value}
                onChange={() => {
                  setReason(value);
                  report.reset();
                }}
                label={value}
                labelClassName="text-sm"
              />
            ))}
          </fieldset>
          {report.isError && (
            <p
              role="alert"
              data-testid="report-notice"
              data-tone="error"
              className="text-xs text-rose-300"
            >
              {reportErrorText(report.error)}
            </p>
          )}
          <div className="flex justify-center gap-12">
            <GlassButton
              blur={false}
              size="sm"
              className={FILLED.red}
              icon={<FontAwesomeIcon icon={faCircleXmark} />}
              onClick={onClose}
            >
              Cancel
            </GlassButton>
            <GlassButton
              type="submit"
              blur={false}
              size="sm"
              className={FILLED.green}
              disabled={!reason || report.isPending}
              icon={<FontAwesomeIcon icon={faFlag} />}
            >
              Send
            </GlassButton>
          </div>
        </form>
      )}
    </GlassDialog>
  );
}
