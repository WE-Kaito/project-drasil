/**
 * Words of a structured log entry (divergence #67), kept close to the legacy chat lines
 * (`【name】﹕From ➟ To`, `【Draw Card】`, `【MEMORY】﹕old±new` shown as "old ➟ new"): zone names of
 * legacy `convertForLog` for where a card was, the security drop labels ("SS Top(face down)") for
 * where it went. Pure. The game log view (`LogEntryView`) puts card references in between; the
 * report transcript (ADR-084) uses `logEntryText` for a whole line with card names.
 */
import type { LogCard, LogEntry, LogPlace } from './describeAction';
import type { MarkerZone } from '../automations/indicatorTargets';
import type { AttackPhase, Phase } from '../types/state';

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

const BOOT_STAGE = ['Setup', 'Starting Player Chosen', 'Mulligan Phase', 'Game Start'] as const;

const PHASE: Record<Phase, string> = {
  UNSUSPEND: 'Unsuspend',
  DRAW: 'Draw',
  BREEDING: 'Breeding',
  MAIN: 'Main',
};

/** Legacy attack phase labels ("WHEN ATTACKING" | "COUNTER＋BLOCK" | "RESOLVE ATTACK"). */
const ATTACK_STEP: Record<AttackPhase['step'], string> = {
  WHEN_ATTACKING: 'WHEN ATTACKING',
  COUNTER_BLOCK: 'COUNTER＋BLOCK',
  RESOLVE_ATTACK: 'RESOLVE ATTACK',
};

const MARKER_LABEL: Record<string, string> = {
  SICK: 'Sick 💫',
  TAUNT: 'Taunt 💢',
  IMMUNE: 'Immune',
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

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
    // Relay-issued (ADR-067 revision): the seat's countdown expired, its opponent has the turn.
    case 'turnClaimed':
      return 'was inactive: the turn was claimed';
    // Room-made (ADR-083): an admin banned the seat's user during the game.
    case 'banned':
      return 'was banned';
    case 'rematch':
      return 'Rematch';
    // Full visible log (human 2026-11-11, ADR-084).
    case 'bootStage':
      return BOOT_STAGE[entry.stage];
    case 'startingPlayer':
      return 'Starting Player';
    case 'unsuspendAll':
      return entry.count === 1
        ? 'Unsuspend All (1 Stack)'
        : `Unsuspend All (${entry.count} Stacks)`;
    case 'phase': {
      if (!entry.turnPassed) return `Phase ➟ ${PHASE[entry.phase]}`;
      // PASS TURN (#126) that gave the opponent 3 memory: the change, from the reader's side.
      const m = entry.memory;
      if (!m) return 'Pass Turn';
      return mine
        ? `Pass Turn (Memory ${m.from} ➟ ${m.to})`
        : `Pass Turn (Memory ${-m.from} ➟ ${-m.to})`;
    }
    case 'attackPhase':
      return entry.step ? `Attack Phase ➟ ${ATTACK_STEP[entry.step]}` : 'Attack Phase End';
    case 'clearIndicators':
      return 'Clear Arrows';
    default:
      return null;
  }
}

/** "DP +1000, Security Attack +1, Mark Sick 💫, Unmark Taunt 💢" (divergence #78). */
export function modifierChanges(entry: Extract<LogEntry, { kind: 'modifyMany' }>): string {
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

/**
 * One card's new modifiers (ADR-084): "DP +1000, Security Attack +1, Rush, Sick 💫, Colors Red /
 * Blue"; "none" when everything is at its default.
 */
export function modifierValues(entry: Extract<LogEntry, { kind: 'modify' }>): string {
  const parts: string[] = [];
  if (entry.plusDp !== 0) parts.push(`DP ${signed(entry.plusDp)}`);
  if (entry.plusSecurityAttacks !== 0)
    parts.push(`Security Attack ${signed(entry.plusSecurityAttacks)}`);
  for (const k of entry.keywords) parts.push(MARKER_LABEL[k] ?? k);
  if (entry.colors) parts.push(`Colors ${entry.colors.join(' / ') || 'none'}`);
  return parts.length === 0 ? 'none' : parts.join(', ');
}

/** Zone names of a zone-marker target ("Opp Security"). */
export const MARKER_ZONE_LABEL: Record<MarkerZone, string> = {
  security: 'Security',
  trash: 'Trash',
  battleArea: 'Battle Area',
};

/** How `logEntryText` names a card. */
export type LogCardText = (card: LogCard) => string;

/** A card for an admin (report transcript): its name, hidden ones marked. */
export const adminCardText: LogCardText = (card) =>
  card.hidden ? `${card.name || card.cardId} (hidden)` : card.name || card.cardId;

const names = (cards: readonly LogCard[], text: LogCardText) => cards.map(text).join(', ');

/**
 * A whole log line as plain text (the report transcript, ADR-084): the same words as the game
 * log view, card references written by `card`. `mine`: read from the acting seat's side (memory
 * values as that seat saw them); `ownerLabel` names a zone-marker target's owner.
 */
export function logEntryText(
  entry: LogEntry,
  card: LogCardText = adminCardText,
  ownerLabel: (seat: LogEntry['seat']) => string = (seat) => `Seat ${seat + 1}`,
): string {
  const plain = plainText(entry, true);
  if (plain !== null) return plain;
  switch (entry.kind) {
    case 'move': {
      const extra = entry.extra > 0 ? ` +${entry.extra}` : '';
      return `${card(entry.card)}${extra} ${fromLabel(entry.from)} ➟ ${toLabel(entry.to, entry.faceUp)}`;
    }
    case 'moveMany': {
      const from = fromLabel(entry.cards[0]!.from);
      const same = entry.cards.every((c) => fromLabel(c.from) === from);
      const list = entry.cards
        .map((c) => (same ? card(c.card) : `${card(c.card)} (${fromLabel(c.from)})`))
        .join(', ');
      return `${list} ${same ? `${from} ` : ''}➟ ${toLabel(entry.to, entry.faceUp)}`;
    }
    case 'flipMany': {
      const first = entry.cards[0]!;
      const at = fromLabel(first.at);
      const same = entry.cards.every((c) => fromLabel(c.at) === at && c.faceUp === first.faceUp);
      const face = (up: boolean) => (up ? 'Face Up' : 'Face Down');
      const list = entry.cards
        .map((c) =>
          same ? card(c.card) : `${card(c.card)} (${fromLabel(c.at)} ➟ ${face(c.faceUp)})`,
        )
        .join(', ');
      return same ? `${list} at ${at} ➟ ${face(first.faceUp)}` : list;
    }
    case 'modifyMany':
      return `${names(entry.cards, card)} at Battle Area ➟ ${modifierChanges(entry)}`;
    case 'clearMany':
      return `${names(entry.cards, card)} at Battle Area ➟ Clear Modifiers`;
    case 'flip':
      return `${card(entry.card)} at ${fromLabel(entry.at)} ➟ ${entry.faceUp ? 'Face Up' : 'Face Down'}`;
    case 'training':
      return `${card(entry.card)} at Battle Area ➟ Training`;
    case 'token':
      return `Spawn ${card(entry.card)}-Token`;
    case 'highlight':
      return `${card(entry.card)} at ${fromLabel(entry.at)} ${entry.highlight === 'effect' ? '✨ EFFECT ✨' : '💥 TARGETED 💥'}`;
    case 'indicator': {
      const target =
        'card' in entry.target
          ? card(entry.target.card)
          : `${ownerLabel(entry.target.owner)} ${MARKER_ZONE_LABEL[entry.target.zone]}`;
      return `${entry.indicator === 'attack' ? '⚔️' : '✨'} ${card(entry.source)} ➟ ${target}`;
    }
    case 'suspend':
      return `${card(entry.card)} at ${fromLabel(entry.at)} ➟ ${entry.suspended ? 'Suspend' : 'Unsuspend'}`;
    case 'modify':
      return `${card(entry.card)} at ${fromLabel(entry.at)} ➟ Set Modifiers: ${modifierValues(entry)}`;
    case 'clearModifiers':
      return `${card(entry.card)} at ${fromLabel(entry.at)} ➟ Clear Modifiers`;
    default:
      return entry.kind;
  }
}
