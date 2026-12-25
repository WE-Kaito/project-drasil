import type { Seat } from '@drasil/shared';
import { cn } from '@/lib/utils';
import { CARD_BACK_URL } from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { usePilePeek, type PeekPile } from '../pilePeek';
import { useGameSession } from '../useGameRelay';
import { BoardCard } from './BoardCard';
import { useHalfSide } from './halfSide';
import { useOpponentSleeves } from './OpponentZones';

/**
 * The box of one raised card over its pile's grid cell (`[grid-area:deck]` / `egg`, one pile cell
 * high, the card centred like the pile's). Compact: `contents`, the card a flex item of its layer.
 */
const slotBox = (pile: PeekPile, edge: 'end' | 'start') =>
  cn(
    'pointer-events-none relative z-20 grid h-[calc(var(--card-h)+0.875rem)] min-h-0 place-items-center compact:contents',
    edge === 'end' ? 'self-end' : 'self-start',
    pile === 'deck' ? '[grid-area:deck]' : '[grid-area:egg]',
  );

/**
 * One peeked top card ("Look at top card", divergence #120): face up, only on this client. Since
 * human 2026-11-12 (divergence #125) it is the pile's top card as a normal board card: draggable
 * like any other (`BoardCard`, a plain card source from the deck / egg deck; the reducer's move
 * rules decide the rest), registered, hover / click details. Once it is moved away the pile's top
 * changes and the look ends (`usePilePeekGuard`, the room alike). The wrapper carries the board's
 * delegated hooks (`data-uid` / `data-card-id` / `data-visible`: a click selects it for the
 * details; `data-menu`: right-click opens its pile's menu with "Stop looking").
 *
 * Outside compact the card is slid up by one card height + 5 px (`pile-peek`, game.css), so it
 * sits right above the pile.
 */
function PeekSlot({ pile }: { pile: PeekPile }) {
  const uid = usePilePeek((s) => s[pile]);
  const card = useGameStore((s) => (uid ? (s[pile].find((c) => c.uid === uid) ?? null) : null));
  if (!card) return null;
  return (
    <div className={slotBox(pile, 'end')}>
      <div
        data-testid={`${pile}-peek`}
        data-menu={pile}
        data-uid={card.uid}
        data-card-id={card.cardId}
        data-visible="true"
        className="pile-peek pointer-events-auto relative shrink-0 rounded-[5px]"
      >
        <BoardCard card={card} source={{ kind: 'card', uid: card.uid, zone: pile }} faceUp field />
      </div>
    </div>
  );
}

/**
 * The own half's peeked deck / egg deck top cards. Outside compact `display: contents` (each card
 * lies in its pile's grid cell, `PeekSlot`). Compact landscape: flat (not in the tilted table
 * plane, so the cards stay readable) in the bottom-right corner of the own battle area, next to
 * the piles (human 2026-11-15, #135; before: bottom-left) — its right edge is `--table-side-r` +
 * the breeding column (`--col-w`) + the 4 px gap; the plane turns about the own field's bottom
 * edge (`--pivot-bottom`), so that corner keeps its place on screen — deck left of egg deck like
 * the piles (#135, `compact:flex-row-reverse`), side by side, above the collapsed hand (the
 * extended hand covers their lower part).
 */
export function PilePeekLayer() {
  return (
    <div
      data-testid="pile-peek-layer"
      className="contents compact:pointer-events-none compact:absolute compact:bottom-[calc(var(--pivot-bottom)+4px)] compact:right-[calc(var(--table-side-r)+var(--col-w)+8px)] compact:z-40 compact:flex compact:flex-row-reverse compact:items-end compact:gap-1"
    >
      <PeekSlot pile="eggDeck" />
      <PeekSlot pile="deck" />
    </div>
  );
}

/**
 * Another seat's look as the room reports it (human 2026-11-12, divergence #125, ADR-085): only
 * that the seat looks at a pile, never which card — its sleeve, raised like the owner's own look.
 * Not a board card: no uid, no hover, no menu, not draggable.
 */
function HiddenPeekSlot({ seat, pile }: { seat: Seat; pile: PeekPile }) {
  const top = useHalfSide() === 'top';
  const looking = useGameSession((s) => s.pilePeeks?.seats[seat][pile] ?? false);
  const filled = useGameStore((s) => s.game.players[seat][pile].length > 0);
  const sleeves = useOpponentSleeves();
  if (!looking || !filled) return null;
  return (
    <div className={slotBox(pile, top ? 'start' : 'end')}>
      <img
        src={pile === 'deck' ? sleeves.main : sleeves.egg}
        alt=""
        draggable={false}
        data-testid={`${top ? 'opp' : 'spec'}-${pile}-peek`}
        onError={(e) => (e.currentTarget.src = CARD_BACK_URL)}
        className={cn(
          'field-card pointer-events-none block h-(--card-h) w-(--card-w) shrink-0 rounded-[5px] object-cover select-none',
          top ? 'pile-peek-down' : 'pile-peek',
        )}
      />
    </div>
  );
}

/**
 * The read-only halves' looks (the opponent's; for spectators both seats'). Rendered inside the
 * half's `Field`. Outside compact `display: contents` like the own layer: the sleeve sits one card
 * height + 5 px beyond its pile towards the middle line (own orientation: above; the opponent's
 * mirrored half: below). Compact: in the table plane (a face-down card needs no readability),
 * deck left of egg deck like the piles (#135) in the battle area's corner next to them (top
 * half: top-right, spectators' bottom half: bottom-right; before the column swap, #135: the left
 * corners).
 */
export function HiddenPeekLayer({ seat }: { seat: Seat }) {
  const top = useHalfSide() === 'top';
  return (
    <div
      data-testid={`${top ? 'opp' : 'spec'}-pile-peek-layer`}
      className={cn(
        'contents compact:pointer-events-none compact:relative compact:z-40 compact:flex compact:flex-row-reverse compact:gap-1 compact:justify-self-end compact:[grid-area:battle]',
        top ? 'compact:items-start compact:self-start' : 'compact:items-end compact:self-end',
      )}
    >
      <HiddenPeekSlot seat={seat} pile="eggDeck" />
      <HiddenPeekSlot seat={seat} pile="deck" />
    </div>
  );
}
