import { faEye } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useGameStore } from '../../../../state/gameStore';
import { cn } from '@/lib/utils';
import { GlassTile } from '../../../atoms/GlassTile';
import { DropZone } from '../dnd/DropZone';
import { BoardCard } from './BoardCard';

/** Hand slot widths: card + 6 px spacing; every card but the last may shrink (overlap). */
export const HAND_SLOT = 'w-[calc(var(--card-w)+6px)] min-w-0 shrink';

/**
 * Own hand: one row that never scrolls. Like the security row the cards sit side by side while
 * they fit; once the cell is full every slot but the last shrinks equally (flex shrink) and its
 * card overflows under the next one, so the overlap grows with the count and the last card stays
 * fully visible. Hover lifts a card (z-index only, no layout change). Cards face up for the owner; the eye
 * marks cards shown to the opponent (legacy `isFaceUp` in hand). Drop target for cards; the
 * insert position follows the pointer.
 */
export function Hand() {
  const hand = useGameStore((s) => s.hand);
  // While the mulligan dialog shows the dealt hand, the board's hand stays hidden (zone-level CSS).
  const mulligan = useGameStore((s) => s.bootStage === 2);
  return (
    <GlassTile tone="neutral" className="h-full min-w-0">
      <DropZone
        target={{ kind: 'pile', zone: 'hand', position: 'top' }}
        role="region"
        aria-label="Hand"
        data-testid="hand"
        data-mulligan={mulligan}
        className="drop-hint flex h-full min-h-0 flex-nowrap items-end overflow-hidden rounded-lg p-1.5 data-[mulligan=true]:*:invisible"
      >
        {hand.map((card, i) => (
          <BoardCard
            key={card.uid}
            card={card}
            source={{ kind: 'card', uid: card.uid, zone: 'hand' }}
            menu="hand"
            faceUp
            className={cn(i < hand.length - 1 && HAND_SLOT, 'hover:z-20')}
          >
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
        {hand.length === 0 && <span className="m-auto text-xs text-white/40">Hand</span>}
      </DropZone>
    </GlassTile>
  );
}
