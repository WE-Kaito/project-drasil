/**
 * Words of a structured log entry (divergence #67), kept close to the legacy chat lines
 * (`【name】﹕From ➟ To`, `【Draw Card】`, `【MEMORY】﹕old±new` shown as "old ➟ new"): zone names of
 * legacy `convertForLog` for where a card was, the security drop labels ("SS Top(face down)") for
 * where it went. Pure; `LogEntryView` puts the card references in between.
 */
import type { LogEntry, LogPlace } from '@drasil/shared';

const ZONE: Record<LogPlace['zone'], string> = {
  hand: 'Hand',
  deck: 'Deck',
  eggDeck: 'Egg-Deck',
  security: 'Security',
  trash: 'Trash',
  reveal: 'Reveal',
  breeding: 'Breeding',
  battleArea: 'Battle Area',
  link: 'Link',
};

/** Where a card was (legacy `convertForLog`): "Deck Bottom", "Security Top" / "Security Bot". */
export function fromLabel(place: LogPlace): string {
  if (place.zone === 'security' && place.end)
    return place.end === 'top' ? 'Security Top' : 'Security Bot';
  if ((place.zone === 'deck' || place.zone === 'eggDeck') && place.end === 'bottom')
    return `${ZONE[place.zone]} Bottom`;
  return ZONE[place.zone];
}

/** Where a card went: "SS Top(face down)", "Deck Bottom", "Battle Area (under)". */
export function toLabel(place: LogPlace, faceUp?: boolean): string {
  if (place.zone === 'security') {
    const face = faceUp === undefined ? '' : `(face ${faceUp ? 'up' : 'down'})`;
    return `SS ${place.end === 'bottom' ? 'Bottom' : 'Top'}${face}`;
  }
  if ((place.zone === 'deck' || place.zone === 'eggDeck') && place.end === 'bottom')
    return `${ZONE[place.zone]} Bottom`;
  if (place.under) return `${ZONE[place.zone]} (under)`;
  return ZONE[place.zone];
}

const SHUFFLE: Record<'deck' | 'security' | 'eggDeck', string> = {
  deck: '↻ Deck',
  security: '↻ Security Stack',
  eggDeck: '↻ Egg-Deck',
};

/** A line without card references (null for entries that name a card). */
export function plainText(entry: LogEntry, mine: boolean): string | null {
  switch (entry.kind) {
    case 'draw':
      return entry.count === 1 ? 'Draw Card' : `Draw ${entry.count} Cards`;
    case 'mulligan':
      return `Mulligan ${entry.taken ? '✅' : '❌'}`;
    case 'deckTopToSecurity':
      return 'Top Deck Card ➟ Security Top';
    case 'shuffle':
      return SHUFFLE[entry.zone];
    case 'memory':
      // From the reader's side: the opponent's values are mirrored (legacy GameChatLog).
      return mine ? `Memory ${entry.from} ➟ ${entry.to}` : `Memory ${-entry.from} ➟ ${-entry.to}`;
    case 'securityPeek':
      return entry.open ? 'Opened Security' : 'Closed Security';
    // Game end and rematch (human 2026-11-07, ADR-063); "You" / "Opp" in front names the seat.
    case 'finishingBlow':
      return 'attempts a finishing blow';
    case 'objectFinishingBlow':
      return 'objected finishing blow';
    case 'admitDefeat':
      return 'admitted defeat';
    case 'surrender':
      return 'surrendered';
    // Relay-issued (#105, ADR-067): the seat left the running game / its countdown expired.
    case 'forfeit':
      return entry.reason === 'left' ? 'left the game' : 'ran out of time';
    // Room-made (ADR-083): an admin banned the seat's user during the game.
    case 'banned':
      return 'was banned';
    case 'rematch':
      return 'Rematch';
    default:
      return null;
  }
}
