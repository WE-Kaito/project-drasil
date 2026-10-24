/**
 * Log lines for applied actions, in the legacy chat format (`[FIELD_UPDATE]≔【name】﹕From ➟ To`,
 * `【Draw Card】`, `【MEMORY】﹕old±new`, …). Pure: derived from the action and the states before and
 * after it, so every client writes the same log without a chat channel. Cards that stay hidden (face
 * down before and after, e.g. deck → hand) are logged as ❔.
 */
import {
  findCard,
  memoryOf,
  resolveGameCard,
  type Found,
  type GameState,
  type MoveTarget,
  type ReducerContext,
  type ServerAction,
} from '@drasil/shared';

export const FIELD_UPDATE = '[FIELD_UPDATE]≔';
const HIDDEN = '❔';

const ZONE_LABEL: Record<Found['zone'], string> = {
  hand: 'Hand',
  deck: 'Deck',
  eggDeck: 'Egg-Deck',
  security: 'Security',
  trash: 'Trash',
  reveal: 'Reveal',
  breedingArea: 'Breeding',
  battleArea: 'Battle Area',
};

const line = (body: string) => `${FIELD_UPDATE}${body}`;

/** Legacy `convertForLog` for a card's current place (linked cards: "Link"). */
function fromLabel(found: Found): string {
  if ('linked' in found && found.linked) return 'Link';
  if (found.zone === 'deck' && found.index > 0) return 'Deck Bottom';
  if (found.zone === 'security') return found.index === 0 ? 'Security Top' : 'Security Bot';
  return ZONE_LABEL[found.zone];
}

function toLabel(to: MoveTarget, prev: GameState, seat: 0 | 1, faceUp?: boolean): string {
  switch (to.kind) {
    case 'pile':
      if (to.zone === 'security') {
        const face = faceUp === undefined ? '' : `(face ${faceUp ? 'up' : 'down'})`;
        return `SS ${to.position === 'top' ? 'Top' : 'Bottom'}${face}`;
      }
      if (to.zone === 'deck' && to.position === 'bottom') return 'Deck Bottom';
      if (to.zone === 'eggDeck' && to.position === 'bottom') return 'Egg-Deck Bottom';
      return ZONE_LABEL[to.zone];
    case 'stack': {
      const p = prev.players[seat];
      const zone = p.breedingArea?.id === to.stackId ? 'Breeding' : 'Battle Area';
      return to.position === 'bottom' ? `${zone} (under)` : zone;
    }
    case 'newStack':
      return 'Battle Area';
    case 'breeding':
      return 'Breeding';
  }
}

export function describeAction(
  action: ServerAction,
  prev: GameState,
  next: GameState,
  ctx: ReducerContext,
): string | null {
  const seat = action.seat;
  const me = prev.players[seat];
  const name = (cardId: string) => resolveGameCard(ctx, cardId)?.name ?? cardId;
  /** Name unless the card is face down before and after the move. */
  const visibleName = (uid: string) => {
    const before = findCard(me, uid);
    if (!before) return HIDDEN;
    const after = findCard(next.players[seat], uid);
    const shown = before.card.faceUp || (after?.card.faceUp ?? false);
    return shown ? name(before.card.cardId) : HIDDEN;
  };
  const at = (uid: string) => {
    const f = findCard(me, uid);
    return f ? fromLabel(f) : '';
  };

  switch (action.type) {
    case 'draw':
      return line('【Draw Card】');
    case 'hatch': {
      const egg = me.eggDeck[0];
      return egg ? line(`【${name(egg.cardId)}】﹕Egg-Deck ➟ Breeding`) : null;
    }
    case 'mulligan':
      return line('【MULLIGAN】✅');
    case 'revealFromDeck': {
      const card = action.position === 'top' ? me.deck[0] : me.deck.at(-1);
      if (!card) return null;
      return line(
        `【${name(card.cardId)}】﹕${action.position === 'top' ? 'Deck' : 'Deck Bottom'} ➟ Reveal`,
      );
    }
    case 'deckTopToTrash':
      return me.deck[0] ? line(`【${name(me.deck[0].cardId)}】﹕Deck ➟ Trash`) : null;
    case 'deckTopToSecurity':
      return line('【Top Deck Card】﹕➟ Security Top');
    case 'securityTopToReveal':
      return me.security[0] ? line(`【${name(me.security[0].cardId)}】﹕Security ➟ Reveal`) : null;
    case 'shuffle':
      return line(
        action.zone === 'security'
          ? '【↻ Security Stack】'
          : action.zone === 'deck'
            ? '【↻ Deck】'
            : '【↻ Egg-Deck】',
      );
    case 'moveCard':
    case 'detachLinked': {
      const from = at(action.uid);
      if (!from) return null;
      return line(
        `【${visibleName(action.uid)}】﹕${from} ➟ ${toLabel(action.to, prev, seat, action.faceUp)}`,
      );
    }
    case 'moveStack': {
      const stack =
        me.battleArea.find((s) => s.id === action.stackId) ??
        (me.breedingArea?.id === action.stackId ? me.breedingArea : null);
      const top = stack?.cards[action.sliceIndex];
      if (!stack || !top) return null;
      const from = me.breedingArea?.id === stack.id ? 'Breeding' : 'Battle Area';
      const count = action.sliceIndex + 1;
      const label = top.faceUp ? name(top.cardId) : HIDDEN;
      return line(
        `【${label}${count > 1 ? ` +${count - 1}` : ''}】﹕${from} ➟ ${toLabel(action.to, prev, seat, action.faceUp)}`,
      );
    }
    case 'attachLinked': {
      const from = at(action.uid);
      return from ? line(`【${visibleName(action.uid)}】﹕${from} ➟ Link`) : null;
    }
    case 'flip': {
      const f = findCard(me, action.uid);
      if (!f) return null;
      // The new face (#40: legacy logged the face before the flip; fixed with approval).
      return line(
        `【${name(f.card.cardId)}】 at ${fromLabel(f)}﹕➟ ${f.card.faceUp ? 'Face Down' : 'Face Up'}`,
      );
    }
    case 'training': {
      const stack = me.battleArea.find((s) => s.id === action.stackId);
      const top = stack?.cards.at(-1);
      return top ? line(`【${name(top.cardId)}】 at Battle Area﹕➟ Training`) : null;
    }
    case 'createToken':
      return line(`【Spawn ${name(action.tokenId)}-Token】`);
    case 'setMemory':
      return line(`【MEMORY】﹕${memoryOf(prev, seat)}±${action.value}`);
    case 'addHighlight': {
      const f = findCard(me, action.cardId);
      if (!f) return null;
      const what = action.kind === 'effect' ? '✨ EFFECT ✨' : '💥 TARGETED 💥';
      return line(`【${name(f.card.cardId)}】 at ${fromLabel(f)}﹕${what}`);
    }
    default:
      return null;
  }
}

/** Display form (legacy GameChatLog): name and detail joined by a space; memory as "old ➟ new". */
export function formatLogLine(text: string, mine: boolean): string {
  if (!text.startsWith(FIELD_UPDATE)) return text;
  const body = text.slice(text.indexOf('【'));
  const [head, detail] = body.split('﹕', 2) as [string, string | undefined];
  if (head === '【MEMORY】' && detail) {
    const [a, b] = detail.split('±').map((n) => parseInt(n, 10)) as [number, number];
    return mine ? `${head} ${a} ➟ ${b}` : `${head} ${-a} ➟ ${-b}`;
  }
  return detail === undefined ? head : `${head} ${detail}`;
}
