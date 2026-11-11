/**
 * The small line under the headline (#105, ADR-067) for the results the room made: a seat left
 * the running game or ran out of time; `banned` (ADR-083): the leaving seat's user was banned. None
 * for an admitted finishing blow or a surrender.
 */
export function endReasonLine(
  reason: 'admitted' | 'surrendered' | 'left' | 'timeout' | null,
  view: { spectator: boolean; leftWins: boolean; loserName: string; banned?: boolean },
): string | null {
  if (reason !== 'left' && reason !== 'timeout') return null;
  if (reason === 'left' && view.banned) {
    if (view.spectator) return `${view.loserName} was banned`;
    return view.leftWins ? 'Your opponent was banned' : 'You were banned';
  }
  if (view.spectator)
    return reason === 'left' ? `${view.loserName} left` : `${view.loserName} timed out`;
  if (view.leftWins) return reason === 'left' ? 'Opponent left' : 'Opponent timed out';
  return reason === 'left' ? 'You left the game' : 'You timed out';
}
