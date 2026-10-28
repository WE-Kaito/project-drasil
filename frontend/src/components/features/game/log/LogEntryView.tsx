import type { LogEntry, MarkerZone, Seat } from '@drasil/shared';
import { CardRef } from './CardRef';
import { fromLabel, plainText, toLabel } from './logText';

const ZONE_LABEL: Record<MarkerZone, string> = {
  security: 'Security',
  trash: 'Trash',
  battleArea: 'Battle Area',
};

/** The body of one log entry: wording close to the legacy lines, card names as `CardRef`s. */
function Body({ entry, mine, viewer }: { entry: LogEntry; mine: boolean; viewer: Seat }) {
  const plain = plainText(entry, mine);
  if (plain !== null) return <>{plain}</>;
  switch (entry.kind) {
    case 'move':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} />
          {entry.extra > 0 && <span className="text-white/60"> +{entry.extra}</span>}{' '}
          {fromLabel(entry.from)} ➟ {toLabel(entry.to, entry.faceUp)}
        </>
      );
    case 'flip':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} /> at {fromLabel(entry.at)} ➟{' '}
          {entry.faceUp ? 'Face Up' : 'Face Down'}
        </>
      );
    case 'training':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} /> at Battle Area ➟ Training
        </>
      );
    case 'token':
      return (
        <>
          Spawn <CardRef card={entry.card} viewer={viewer} />
          -Token
        </>
      );
    case 'highlight':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} /> at {fromLabel(entry.at)} ✨ EFFECT ✨
        </>
      );
    case 'indicator':
      // "⚔️ Guilmon ➟ Opp Security" / "✨ Guilmon ➟ Gabumon" (human 2026-10-27).
      return (
        <>
          <span aria-label={entry.indicator === 'attack' ? 'Attack' : 'Effect'}>
            {entry.indicator === 'attack' ? '⚔️' : '✨'}
          </span>{' '}
          <CardRef card={entry.source} viewer={viewer} /> ➟{' '}
          {'card' in entry.target ? (
            <CardRef card={entry.target.card} viewer={viewer} />
          ) : (
            `${entry.target.owner === viewer ? 'Your' : 'Opp'} ${ZONE_LABEL[entry.target.zone]}`
          )}
        </>
      );
    default:
      return null;
  }
}

/** One row: who acted (you / opponent, the memory bar's side colours) and what happened. */
export function LogEntryView({ entry, viewer }: { entry: LogEntry; viewer: Seat }) {
  const mine = entry.seat === viewer;
  return (
    <li
      data-testid="log-entry"
      data-kind={entry.kind}
      data-mine={mine}
      className="flex items-baseline gap-1.5 rounded border-l-2 border-sky-400/70 bg-white/5 px-2 py-1 leading-snug data-[mine=false]:border-pink-400/70"
    >
      <span
        className={
          mine
            ? 'shrink-0 text-[10px] font-bold tracking-wide text-sky-300 uppercase'
            : 'shrink-0 text-[10px] font-bold tracking-wide text-pink-300 uppercase'
        }
      >
        {mine ? 'You' : 'Opp'}
      </span>
      <span className="min-w-0 break-words">
        <Body entry={entry} mine={mine} viewer={viewer} />
      </span>
    </li>
  );
}
