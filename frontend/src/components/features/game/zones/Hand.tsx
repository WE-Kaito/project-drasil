import { faEye } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useGameStore } from '../../../../state/gameStore';
import { cn } from '@/lib/utils';
import { GlassTile } from '../../../atoms/GlassTile';
import { DropZone } from '../dnd/DropZone';
import { useMulliganPrompt } from '../mulliganPrompt';
import { useGameSession } from '../useGameRelay';
import { BoardCard } from './BoardCard';
import { HandCost } from './HandCost';

/** Overlap slot widths (reveal rows): card + 6 px spacing; every card but the last may shrink. */
export const HAND_SLOT = 'w-[calc(var(--card-w)+6px)] min-w-0 shrink';

/**
 * Hand slot: card + 6 px spacing; every card but the newest (the hand's last, painted last, on
 * top) may shrink. The row runs left → right (the deck right of the hand), the card sits at the
 * slot's left edge and slides under its RIGHT neighbour — the newest card always on the deck's
 * side. Compact too since the columns swapped (human 2026-11-15, #135: the deck right of the
 * arch; before, with the deck left of it, the compact row ran right → left, human 2026-11-05).
 */
export const HAND_STACK_SLOT = 'w-[calc(var(--card-w)+6px)] min-w-0 shrink';

/**
 * A hand card's place on the compact arch (`data-arc`, game.css): −10 … 10 tenths from the
 * centre. Up to 7 cards use only the middle of the arch (a short hand stays nearly flat), from 7
 * on the ends reach ±10.
 */
export function arcStep(i: number, n: number): number {
  const half = (n - 1) / 2;
  return Math.round(((i - half) / Math.max(half, 3)) * 10);
}

/**
 * Own hand: one row that never scrolls; the newest card (appended to the hand) sits on the
 * deck's side (human 2026-11-05, divergence #86): left → right, the deck right of the hand (compact
 * too since #135; before, right → left with the deck left of the arch). The hand
 * array, its indices and the reducer are unchanged; only the row direction differs. Like the
 * security row the cards sit side by side while they fit; once the cell is full every slot but
 * the newest shrinks equally (flex shrink) and its card slides under its neighbour toward the
 * deck, so the overlap grows with the count and the newest card stays fully visible; while they
 * fit, the row is centred in the cell (human 2026-10-25). Hover lifts a card
 * (z-index only, no layout change). Cards face up for the owner; the eye
 * marks cards shown to the opponent (legacy `isFaceUp` in hand); the owner also sees every card's
 * play / use cost in a circle in its top-left corner (`HandCost`, human 2026-12-25). Drop target
 * for cards; the insert position follows the pointer.
 *
 * Compact landscape (ADR-041): no tile; the row is a flat arch over the battle area rising from
 * the board's bottom edge (`hand-arc`: centre card highest with about half of it visible, the rest
 * below the edge; the outer cards sink and turn along the arc, the whole arch 5 px higher since
 * #137; the own avatar right of the hand cell, beside deck | egg deck). Only the cards take
 * pointer events, so taps beside them reach the battle area underneath; as a drop target the hand is the whole strip below the battle area,
 * wherever its cards are, and never above it (`BoardDnd`, human 2026-10-26).
 */
export function Hand() {
  const hand = useGameStore((s) => s.hand);
  // While the mulligan dialog shows the dealt hand, the board's hand stays hidden (zone-level CSS).
  const mulligan = useMulliganPrompt().open;
  // A spectator sees the bottom seat's hand like the opponent would: only cards shown to it.
  const spectator = useGameSession((s) => s.spectator);
  return (
    <GlassTile
      tone="neutral"
      className="h-full min-w-0 compact:border-0 compact:bg-transparent compact:bg-none compact:shadow-none compact:filter-none"
    >
      <DropZone
        target={{ kind: 'pile', zone: 'hand', position: 'top' }}
        role="region"
        aria-label="Hand"
        data-testid="hand"
        data-mulligan={mulligan}
        className="drop-hint hand-arc hand-row flex h-full flex-row min-h-0 flex-nowrap items-end justify-center overflow-hidden rounded-lg p-1.5 data-[mulligan=true]:*:invisible compact:overflow-visible compact:p-0"
      >
        {hand.map((card, i) => (
          <BoardCard
            key={card.uid}
            card={card}
            source={{ kind: 'card', uid: card.uid, zone: 'hand' }}
            menu="hand"
            faceUp={spectator ? card.faceUp : true}
            // the arch (compact only) by screen position, left → right like the hand (#135)
            arc={arcStep(i, hand.length)}
            // every card but the first lies over its predecessor: the edge on that side (its
            // left; `hand-row`, game.css)
            under={i > 0}
            className={cn(
              i < hand.length - 1 && HAND_STACK_SLOT,
              'hover:z-20 compact:pointer-events-auto',
            )}
          >
            {/* own cards only: a spectator sees the hand like the opponent would */}
            {!spectator && <HandCost cardId={card.cardId} />}
            {card.faceUp && (
              <FontAwesomeIcon
                icon={faEye}
                aria-label="Shown to opponent"
                data-testid="shown-eye"
                className="pointer-events-none absolute top-1 left-1/2 z-10 -translate-x-1/2 text-[16px] text-[ghostwhite] drop-shadow-[0_0_4px_#DCB415]"
              />
            )}
          </BoardCard>
        ))}
        {hand.length === 0 && (
          // Compact: plain text at the bottom edge (no backdrop, human 2026-10-29), still a drop spot.
          <span className="m-auto text-xs text-white/40 compact:pointer-events-auto compact:mx-auto compact:mb-1 compact:px-6 compact:py-2">
            Hand
          </span>
        )}
      </DropZone>
    </GlassTile>
  );
}
