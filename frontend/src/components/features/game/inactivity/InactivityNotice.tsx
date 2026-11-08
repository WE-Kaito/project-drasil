import { faStopwatch } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { GlassButton } from '../../../atoms/GlassButton';
import { useGameRelay, useGameSession } from '../useGameRelay';

/**
 * The opponent's notice (human 2026-11-07, ADR-067): the seat whose turn it is did nothing for
 * two minutes; "Start inactivity timer" starts its 60 s countdown in the room (once per episode).
 * Only the inactive seat's opponent sees it — not the inactive seat, not spectators. Board-scoped,
 * top centre, outside the Card tree.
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
  const { startInactivityTimer } = useGameRelay();
  if (!shown) return null;
  return (
    <div
      role="status"
      data-testid="inactivity-notice"
      className="absolute top-2 left-1/2 z-[60] flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-white/15 bg-black/80 py-1.5 pr-1.5 pl-3 text-sm text-neutral-100 shadow-lg compact:top-1 compact:text-xs"
    >
      <span>Your opponent has been inactive for 2 minutes.</span>
      <GlassButton
        blur={false}
        size="sm"
        className="shrink-0 text-red-200"
        icon={<FontAwesomeIcon icon={faStopwatch} className="text-red-400" />}
        onClick={startInactivityTimer}
      >
        Start inactivity timer
      </GlassButton>
    </div>
  );
}
