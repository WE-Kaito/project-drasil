import { faStopwatch } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useGameSession } from '../useGameRelay';

/** Remaining milliseconds as m:ss (rounded up: 60 000 → 1:00, 1 → 0:01, 0 → 0:00). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * The running inactivity countdown (human 2026-11-07, ADR-067): a red, pulsating stopwatch with
 * the remaining time, for both players and spectators. `bar`: in the page bar; `board`: compact
 * landscape only (the page bar hides behind its tab there), at the left end of the opponent's
 * hand strip, right of their trash (`--far-battle-edge`): their trash and deck fill the strip's
 * ends since #135 / #139, their name the hand cell's right end (#138; before: top left next to
 * the memory column). With a full opponent hand it may lie over their leftmost hand cards. Display only — the room is authoritative and ends the game at the deadline.
 * Outside the Card tree; its one 1 s timer re-renders only this component.
 */
export function InactivityStopwatch({ placement }: { placement: 'bar' | 'board' }) {
  const deadline = useGameSession((s) => s.inactivity?.deadline ?? null);
  const inactiveSeat = useGameSession((s) => s.inactivity?.inactiveSeat ?? null);
  const offset = useGameSession((s) => s.clockOffset);
  const who = useGameSession((s) =>
    s.inactivity?.inactiveSeat == null
      ? ''
      : !s.spectator && s.inactivity.inactiveSeat === s.bottomSeat
        ? 'You'
        : ((s.inactivity.inactiveSeat === s.bottomSeat ? s.bottomName : s.topName) ?? 'Opponent'),
  );
  if (deadline === null || inactiveSeat === null) return null;
  // A new deadline (another episode) starts a fresh countdown.
  return (
    <Countdown key={deadline} deadline={deadline} offset={offset} who={who} placement={placement} />
  );
}

function Countdown({
  deadline,
  offset,
  who,
  placement,
}: {
  deadline: number;
  offset: number;
  who: string;
  placement: 'bar' | 'board';
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const text = formatCountdown(deadline - (now + offset));
  return (
    <span
      role="timer"
      data-testid={`inactivity-stopwatch-${placement}`}
      title={`Inactivity timer: ${who}`}
      aria-label={`Inactivity timer ${who}: ${text}`}
      className={cn(
        'flex items-center gap-1.5 font-mono text-sm font-semibold text-red-400 tabular-nums',
        placement === 'board' &&
          'pointer-events-none absolute top-1 left-[calc(var(--table-side)+var(--far-battle-edge)+0.25rem)] z-50 hidden rounded-md bg-black/70 px-1.5 py-0.5 compact:flex',
      )}
    >
      <FontAwesomeIcon
        icon={faStopwatch}
        aria-hidden
        className="animate-pulse drop-shadow-[0_0_4px_rgb(248_113_113/0.8)] motion-reduce:animate-none"
      />
      <span aria-hidden>{text}</span>
    </span>
  );
}
