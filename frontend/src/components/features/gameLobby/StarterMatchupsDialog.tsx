import { STARTER_DECKS, STARTER_MATCHUPS } from '@drasil/shared';
import { faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';

const deckName = (id: string) => STARTER_DECKS.find((d) => d.id === id)?.name ?? id;

/**
 * "About Starter Matchups" (human 2026-11-08): how the mode works and the fixed matchups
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
        <p className="text-sm text-white/85">
          Both players get a random pair of starter decks. In the game each player picks one deck;
          one reroll per game is possible.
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
