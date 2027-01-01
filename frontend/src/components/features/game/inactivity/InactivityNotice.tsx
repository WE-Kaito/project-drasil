import { INACTIVITY_CLAIMS_BEFORE_LOSS } from '@drasil/shared';
import { faStopwatch } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { GlassButton } from '../../../atoms/GlassButton';
import { useGameRelay, useGameSession } from '../useGameRelay';

/**
 * The opponent's notice (human 2026-11-07, ADR-067): the seat whose turn it is did nothing for
 * two minutes; the button starts its 60 s countdown in the room (once per episode). When it runs
 * out the opponent takes over the turn ("Claim turn"); once that seat's turn was claimed
 * `INACTIVITY_CLAIMS_BEFORE_LOSS` times in the game, the countdown ends the game instead ("Claim
 * victory"; human 2026-12-31, ADR-067 revision). Only the inactive seat's opponent sees it — not
 * the inactive seat, not spectators. Board-scoped, top centre, outside the Card tree.
 */
export function InactivityNotice() {
  const shown = useGameSession(
    (s) =>
      s.mode === 'online' &&
      !s.spectator &&
      !!s.inactivity?.noticeAvailable &&
      s.inactivity.inactiveSeat !== null &&
      s.inactivity.inactiveSeat !== s.bottomSeat,
  );
  // How often the inactive seat's turn was claimed already (an older room sends no counts).
  const claims = useGameSession((s) =>
    s.inactivity?.inactiveSeat == null
      ? 0
      : (s.inactivity.claims?.[s.inactivity.inactiveSeat] ?? 0),
  );
  const { startInactivityTimer } = useGameRelay();
  if (!shown) return null;
  const last = claims >= INACTIVITY_CLAIMS_BEFORE_LOSS;
  return (
    <div
      role="status"
      data-testid="inactivity-notice"
      className="absolute top-2 left-1/2 z-[60] flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-white/15 bg-black/80 py-1.5 pr-1.5 pl-3 text-sm text-neutral-100 shadow-lg compact:top-1 compact:text-xs"
    >
      <span>
        Your opponent has been inactive for 2 minutes.
        {claims > 0 && (
          <span data-testid="inactivity-claims" className="ml-1 text-neutral-400">
            (turn claimed {claims}×)
          </span>
        )}
      </span>
      <GlassButton
        blur={false}
        size="sm"
        className="shrink-0 text-red-200"
        icon={<FontAwesomeIcon icon={faStopwatch} className="text-red-400" />}
        title={
          last
            ? 'Starts a 60 s timer. If your opponent stays inactive, you win the game.'
            : `Starts a 60 s timer. If your opponent stays inactive, the turn passes to you (${claims + 1} of ${INACTIVITY_CLAIMS_BEFORE_LOSS}; after that you win the game).`
        }
        onClick={startInactivityTimer}
      >
        {last ? 'Claim victory' : 'Claim turn'}
      </GlassButton>
    </div>
  );
}
