import { faCircleCheck, faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useBoardDialogHost } from '../boardDialogHost';
import { useBoardUi } from '../boardUiStore';
import { useGameRelay } from '../useGameRelay';
import { FILLED } from './RematchButton';

/**
 * The defender's answer to a finishing blow (human 2026-11-07, ADR-063): the opponent attacked
 * the empty security. Opened only by the live `finishingBlow` action (`boardUi.finishingBlowPrompt`,
 * never by a snapshot), board-scoped like the mulligan dialog, a required decision. Yes admits
 * defeat (the attacker wins, end screen for everyone); No objects (logged, nothing else).
 */
export function FinishingBlowDialog() {
  const open = useBoardUi((s) => s.finishingBlowPrompt);
  const { answerFinishingBlow } = useGameRelay();
  const host = useBoardDialogHost();
  const titleId = useId();
  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={() => undefined}
      dismissible={false}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Finishing blow
        </h2>
      }
    >
      <div data-testid="finishing-blow-dialog" className="flex flex-col gap-4 p-2">
        <p className="text-sm text-white/85">
          Your opponent is attempting a finishing blow. Admit defeat?
        </p>
        <div className="flex justify-center gap-12">
          <GlassButton
            blur={false}
            size="sm"
            className={FILLED.red}
            icon={<FontAwesomeIcon icon={faCircleXmark} />}
            onClick={() => answerFinishingBlow(false)}
          >
            No
          </GlassButton>
          <GlassButton
            blur={false}
            size="sm"
            className={FILLED.green}
            icon={<FontAwesomeIcon icon={faCircleCheck} />}
            onClick={() => answerFinishingBlow(true)}
          >
            Yes
          </GlassButton>
        </div>
      </div>
    </GlassDialog>
  );
}
