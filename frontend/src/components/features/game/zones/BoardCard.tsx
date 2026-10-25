import { useDraggable } from '@dnd-kit/core';
import type { CardInstance } from '@drasil/shared';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { showCardBackOnError } from '../../../../data/sleeves';
import { GameCard } from '../../../atoms/GameCard';
import { useCardFace } from '../cardFace';
import { dragId, type DragSource } from '../dnd/dropModel';

export interface BoardCardProps {
  card: CardInstance;
  /** What a drag of this card moves (the card, or in stack mode its stack slice). */
  source: DragSource;
  /** Context menu kind resolved by the board's delegated menu handler. */
  menu?: 'hand' | 'field' | 'linked' | 'trash' | 'reveal' | 'securityCard';
  /** Displayed face; defaults to the card's own (`hand` shows its cards face up to the owner). */
  faceUp?: boolean;
  stackId?: string;
  /** Place on the compact hand arch (`data-arc`, game.css); hand cards only. */
  arc?: number;
  className?: string;
  imgClassName?: string;
  children?: ReactNode;
}

/**
 * A draggable board card: the dnd-kit draggable wrapper plus the dumb `GameCard`. The wrapper
 * carries the data attributes the board's delegated click / menu handlers read; overlays (badges,
 * handles, eye icon) come in as children. `touch-action: none` (human 2026-10-25): a touch on a
 * card never pans anything, so a TouchSensor drag (12 px of travel) cannot turn into a scroll.
 */
export function BoardCard({
  card,
  source,
  menu,
  faceUp,
  stackId,
  arc,
  className,
  imgClassName,
  children,
}: BoardCardProps) {
  const face = useCardFace()(card);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: dragId(source),
    data: source,
  });
  const shown = faceUp ?? card.faceUp;
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-menu={menu}
      data-uid={card.uid}
      data-card-id={card.cardId}
      data-visible={shown}
      data-stack={stackId}
      data-dragging={isDragging}
      data-arc={arc}
      aria-label={shown ? face.name : 'Face-down card'}
      className={cn(
        'group/card relative shrink-0 cursor-hand touch-none rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-sky-300 data-[dragging=true]:opacity-40 data-[ghost=true]:opacity-40',
        className,
      )}
    >
      <GameCard
        uid={card.uid}
        src={face.src}
        backSrc={face.back}
        faceUp={shown}
        alt={shown ? `${face.name} ${card.cardId}` : 'Card back'}
        onError={showCardBackOnError}
        className={imgClassName}
      />
      {children}
    </div>
  );
}
