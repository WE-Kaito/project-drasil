import { STARTER_DECKS, STARTER_MATCHUPS } from '@drasil/shared';
import { faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';

const deckName = (id: string) => STARTER_DECKS.find((d) => d.id === id)?.name ?? id;

/**
 * "Starter Matchups" dialog (human 2026-11-08, intro reworded the same day): one sentence on how
 * a game starts and the fixed matchups
 * (`STARTER_MATCHUPS`, newest first) by deck name. A viewport dialog in the top layer.
 */
export function StarterMatchupsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();
  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Starter Matchups
        </h2>
      }
    >
      <div data-testid="starter-matchups-dialog" className="flex flex-col gap-4 p-2">
        <p data-testid="starter-matchups-intro" className="text-sm text-white/85">
          Both players get the same random matchup and each picks one of its two decks (one reroll
          per game), then rock-paper-scissors decides who goes first; for now, the decks are the
          full official starter decks with a few extras.
        </p>
        <ul aria-label="Matchups" className="flex flex-col gap-1.5 text-sm">
          {STARTER_MATCHUPS.map(([left, right]) => (
            <li key={`${left}:${right}`}>
              {deckName(left)} <span className="text-white/60">vs</span> {deckName(right)}
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <GlassButton
            blur={false}
            size="sm"
            icon={<FontAwesomeIcon icon={faCircleXmark} />}
            onClick={onClose}
          >
            Close
          </GlassButton>
        </div>
      </div>
    </GlassDialog>
  );
}
