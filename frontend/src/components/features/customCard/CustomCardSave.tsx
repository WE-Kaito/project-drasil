import { faFloppyDisk, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  NSFW_CLASSES,
  NSFW_REJECT_THRESHOLD,
  PROHIBITED_NSFW_CLASSES,
  type NsfwPrediction,
} from '@drasil/shared';
import { useEffect, useId } from 'react';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassPanel } from '../../atoms/GlassPanel';
import { FILLED } from '../game/end/RematchButton';
import { overflowMessage } from './customCardModel';
import { useCustomCardStore } from './customCardStore';
import type { CustomCardSave } from './useCustomCardSave';

const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * Tuning readout (human 2026-11-16): every NSFWJS class with its probability, then the
 * Porn + Hentai sum against the limit. Temporary, while the threshold is tuned.
 */
function NsfwScores({ scores }: { scores: readonly NsfwPrediction[] }) {
  const of = (name: string) => scores.find((p) => p.className === name)?.probability ?? 0;
  const prohibited = PROHIBITED_NSFW_CLASSES.reduce((sum, name) => sum + of(name), 0);
  return (
    <p data-testid="custom-card-nsfw-scores" className="font-mono text-xs text-white/70">
      {NSFW_CLASSES.map((name) => `${name} ${percent(of(name))}`).join(' · ')}
      <br />
      Porn + Hentai {percent(prohibited)} (limit {percent(NSFW_REJECT_THRESHOLD)})
      <br />
      {/* NSFWJS has no ecchi class; "Sexy" is its suggestive-but-allowed class (human 2026-11-16) */}
      Sexy / ecchi {percent(of('Sexy'))} (allowed)
    </p>
  );
}

/** "Save" under the form (human 2026-12-31; before: in the page bar). */
export function CustomCardSaveButton({ saving: { phase, save } }: { saving: CustomCardSave }) {
  // A text that does not fit the card blocks saving (ADR-092); the hint sits at its field.
  const tooLong = useCustomCardStore((s) => s.overflow[0] ?? null);
  return (
    <GlassButton
      type="button"
      blur={false}
      data-testid="custom-card-save"
      aria-busy={phase !== null}
      disabled={phase !== null || tooLong !== null}
      title={tooLong ? overflowMessage(tooLong) : undefined}
      icon={
        <FontAwesomeIcon
          icon={faFloppyDisk}
          className={phase !== null ? 'animate-pulse' : undefined}
        />
      }
      onClick={save}
      // The form's one main action (human 2026-12-31): aquamarine on the button itself and a size
      // above the form's other buttons. The edge with `!`: the Lightswind `dark:` border would
      // otherwise keep it white.
      className={cn(
        FILLED.aquamarine,
        'h-11 shrink-0 border-[rgb(127_255_212/0.7)]! px-7 text-base font-bold max-sm:w-full',
      )}
    >
      {phase === 'checking' ? 'Checking…' : phase === 'saving' ? 'Saving…' : 'Save'}
    </GlassButton>
  );
}

/** How long a replaced draft can be brought back. */
const UNDO_MS = 8000;

/** "Undo" after a reset, type change, "New" or "Edit" that replaced unsaved edits. */
function DiscardedNotice({ onUndo }: { onUndo: () => void }) {
  const discarded = useCustomCardStore((s) => s.discarded);
  const undoDiscard = useCustomCardStore((s) => s.undoDiscard);
  const clearDiscarded = useCustomCardStore((s) => s.clearDiscarded);
  useEffect(() => {
    if (!discarded) return;
    const timer = setTimeout(clearDiscarded, UNDO_MS);
    return () => clearTimeout(timer);
  }, [discarded, clearDiscarded]);
  if (!discarded) return null;
  return (
    <GlassPanel
      blur={false}
      tone="dark"
      role="status"
      data-testid="custom-card-discarded"
      className="pointer-events-auto w-auto max-w-full rounded-2xl text-sm"
    >
      <div className="flex items-center gap-3 px-4 py-2 text-neutral-100">
        <p>Your unsaved changes were discarded.</p>
        <button
          type="button"
          onClick={() => {
            undoDiscard();
            onUndo();
          }}
          className="shrink-0 cursor-pointer rounded-[4px] px-1 font-semibold text-sky-200 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300 max-sm:min-h-11"
        >
          Undo
        </button>
      </div>
    </GlassPanel>
  );
}

/** The creator's toasts (save result, Undo) and the warning dialog, in the list and the editor. */
export function CustomCardFeedback({
  saving: { notice, rejected, rejectedScores, dismissRejected },
  onUndo,
}: {
  saving: CustomCardSave;
  onUndo: () => void;
}) {
  const titleId = useId();
  return (
    <>
      {/* Bottom-centred like the update toast: dark glass without blur (one glass layer). */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <DiscardedNotice onUndo={onUndo} />
        {notice && (
          <GlassPanel
            blur={false}
            tone="dark"
            role={notice.tone === 'error' ? 'alert' : 'status'}
            data-testid="custom-card-save-notice"
            data-tone={notice.tone}
            className="pointer-events-auto w-auto max-w-full rounded-2xl text-sm"
          >
            <div className="flex flex-col gap-1 px-4 py-2">
              <p className={notice.tone === 'error' ? 'text-rose-200' : 'text-neutral-100'}>
                {notice.text}
              </p>
              {notice.scores && <NsfwScores scores={notice.scores} />}
            </div>
          </GlassPanel>
        )}
      </div>
      <GlassDialog
        open={rejected}
        onClose={dismissRejected}
        labelledBy={titleId}
        header={
          <h2 id={titleId} className="flex items-center gap-2 pl-2 text-base font-semibold">
            <FontAwesomeIcon icon={faTriangleExclamation} className="text-amber-300" />
            Image not allowed
          </h2>
        }
      >
        {rejected && (
          <div data-testid="custom-card-nsfw-warning" className="flex max-w-96 flex-col gap-4 p-2">
            <p className="text-sm text-white/85">
              The card image was classified as pornographic or hentai content, which is not allowed
              on custom cards. The card was not saved.
            </p>
            <p className="text-sm text-white/85">
              This upload attempt has been reported to the moderators automatically. Repeated
              attempts can lead to a ban.
            </p>
            {rejectedScores.length > 0 && <NsfwScores scores={rejectedScores} />}
            <div className="flex justify-center">
              <GlassButton blur={false} size="sm" onClick={dismissRejected}>
                Understood
              </GlassButton>
            </div>
          </div>
        )}
      </GlassDialog>
    </>
  );
}
