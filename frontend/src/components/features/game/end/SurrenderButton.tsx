import { faFlag } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useGameRelay } from '../useGameRelay';
import { useSurrenderOffered } from './useEndControls';

/**
 * Page-bar "Surrender" (human 2026-11-07, ADR-063), online and /playground: only for a seated player
 * while the game runs (boot stage 3, no result). A confirmation first; then `surrender` — the
 * other seat wins and the end screen plays at once.
 */
export function SurrenderButton() {
  const offered = useSurrenderOffered();
  const { surrender } = useGameRelay();
  const [confirming, setConfirming] = useState(false);
  const titleId = useId();
  if (!offered) return null;
  return (
    <>
      <GlassButton
        blur={false}
        size="sm"
        aria-label="Surrender"
        data-testid="surrender-button"
        icon={<FontAwesomeIcon icon={faFlag} />}
        onClick={() => setConfirming(true)}
      >
        <span className="max-sm:hidden">Surrender</span>
      </GlassButton>
      <GlassDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        labelledBy={titleId}
        header={
          <h2 id={titleId} className="pl-2 text-base font-semibold">
            Surrender?
          </h2>
        }
      >
        <div data-testid="surrender-dialog" className="flex flex-col gap-4 p-2">
          <p className="text-sm text-white/85">Do you want to give up this game?</p>
          <div className="flex justify-end gap-2">
            <GlassButton blur={false} size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              blur={false}
              size="sm"
              className="text-red-200"
              icon={<FontAwesomeIcon icon={faFlag} className="text-red-400" />}
              onClick={() => {
                setConfirming(false);
                surrender();
              }}
            >
              Surrender
            </GlassButton>
          </div>
        </div>
      </GlassDialog>
    </>
  );
}
