import type { LogEntry, Seat } from '@drasil/shared';
import { CardRef } from './CardRef';
import {
  MARKER_ZONE_LABEL as ZONE_LABEL,
  fromLabel,
  modifierChanges,
  modifierValues,
  plainText,
  toLabel,
} from './logText';

/**
 * Local wall-clock time of a log line (ADR-084), 24-hour so it stays narrow in the log column:
 * "14:03" shown, "14:03:22" in the tooltip.
 */
const SHORT = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const LONG = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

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
    case 'moveMany': {
      // Choose mode (ADR-052): "A, B, C Trash ➟ Hand"; each card's origin only when they differ.
      const from = fromLabel(entry.cards[0]!.from);
      const same = entry.cards.every((c) => fromLabel(c.from) === from);
      return (
        <>
          {entry.cards.map((c, i) => (
            <span key={c.card.uid}>
              {i > 0 && ', '}
              <CardRef card={c.card} viewer={viewer} />
              {!same && <span className="text-white/60"> ({fromLabel(c.from)})</span>}
            </span>
          ))}{' '}
          {same && `${from} `}➟ {toLabel(entry.to, entry.faceUp)}
        </>
      );
    }
    case 'flipMany': {
      // "A, B at Battle Area ➟ Face Up"; place and face per card only when they differ.
      const first = entry.cards[0]!;
      const at = fromLabel(first.at);
      const same = entry.cards.every((c) => fromLabel(c.at) === at && c.faceUp === first.faceUp);
      const face = (up: boolean) => (up ? 'Face Up' : 'Face Down');
      return (
        <>
          {entry.cards.map((c, i) => (
            <span key={c.card.uid}>
              {i > 0 && ', '}
              <CardRef card={c.card} viewer={viewer} />
              {!same && (
                <span className="text-white/60">
                  {' '}
                  ({fromLabel(c.at)} ➟ {face(c.faceUp)})
                </span>
              )}
            </span>
          ))}
          {same && ` at ${at} ➟ ${face(first.faceUp)}`}
        </>
      );
    }
    case 'modifyMany':
      // Battle-area "Set Modifiers" (divergence #78): "A, B at Battle Area ➟ DP +1000, Mark Sick 💫".
      return (
        <>
          {entry.cards.map((c, i) => (
            <span key={c.uid}>
              {i > 0 && ', '}
              <CardRef card={c} viewer={viewer} />
            </span>
          ))}{' '}
          at Battle Area ➟ {modifierChanges(entry)}
        </>
      );
    case 'clearMany':
      return (
        <>
          {entry.cards.map((c, i) => (
            <span key={c.uid}>
              {i > 0 && ', '}
              <CardRef card={c} viewer={viewer} />
            </span>
          ))}{' '}
          at Battle Area ➟ Clear Modifiers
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
          <CardRef card={entry.card} viewer={viewer} /> at {fromLabel(entry.at)}{' '}
          {entry.highlight === 'effect' ? '✨ EFFECT ✨' : '💥 TARGETED 💥'}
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
    // Full visible log (human 2026-11-11, ADR-084).
    case 'suspend':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} /> at {fromLabel(entry.at)} ➟{' '}
          {entry.suspended ? 'Suspend' : 'Unsuspend'}
        </>
      );
    case 'modify':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} /> at {fromLabel(entry.at)} ➟ Set Modifiers:{' '}
          {modifierValues(entry)}
        </>
      );
    case 'clearModifiers':
      return (
        <>
          <CardRef card={entry.card} viewer={viewer} /> at {fromLabel(entry.at)} ➟ Clear Modifiers
        </>
      );
    default:
      return null;
  }
}

/** One row: who acted (you / opponent, the memory bar's side colours) and what happened. */
export function LogEntryView({
  entry,
  viewer,
  at = null,
}: {
  entry: LogEntry;
  viewer: Seat;
  /** When it happened (epoch ms, ADR-084); null: unknown (an older room). */
  at?: number | null;
}) {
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
      {at !== null && (
        <time
          data-testid="log-time"
          dateTime={new Date(at).toISOString()}
          title={LONG.format(at)}
          className="ml-auto shrink-0 pl-1 text-[10px] text-white/35 tabular-nums"
        >
          {SHORT.format(at)}
        </time>
      )}
    </li>
  );
}
