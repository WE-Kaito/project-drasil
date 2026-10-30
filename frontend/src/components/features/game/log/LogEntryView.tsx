import type { LogEntry, MarkerZone, Seat } from '@drasil/shared';
import { CardRef } from './CardRef';
import { fromLabel, plainText, toLabel } from './logText';

const MARKER_LABEL = { SICK: 'Sick 💫', TAUNT: 'Taunt 💢', IMMUNE: 'Immune' } as const;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** "DP +1000, Security Attack +1, Mark Sick 💫, Unmark Taunt 💢" (divergence #78). */
function modifierChanges(entry: Extract<LogEntry, { kind: 'modifyMany' }>): string {
  const parts: string[] = [];
  if (entry.plusDp !== 0) parts.push(`DP ${signed(entry.plusDp)}`);
  if (entry.plusSecurityAttacks !== 0)
    parts.push(`Security Attack ${signed(entry.plusSecurityAttacks)}`);
  for (const k of ['SICK', 'TAUNT', 'IMMUNE'] as const) {
    const set = entry.markers[k];
    if (set !== undefined) parts.push(`${set ? 'Mark' : 'Unmark'} ${MARKER_LABEL[k]}`);
  }
  return parts.join(', ');
}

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
