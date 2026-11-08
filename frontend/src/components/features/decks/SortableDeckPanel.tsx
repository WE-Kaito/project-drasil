import type { DeckDto } from '@drasil/shared';
import { faPen } from '@fortawesome/free-solid-svg-icons';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { DragHandle } from '../../atoms/DragHandle';
import { DeckPanel } from './DeckPanel';

/**
 * An own deck panel that can be reordered (old SortableDeckPanel): the whole panel moves by its
 * sortable transform, but only the ":::" handle in the top-right corner starts a drag (pointer or
 * keyboard); the panel's open button works as before. While dragged the panel sits above the
 * others with a soft grey glow and the handle shrinks (old app's look).
 */
export function SortableDeckPanel({ deck, onOpen }: { deck: DeckDto; onOpen: () => void }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: deck.id });

  return (
    <div
      ref={setNodeRef}
      data-testid="sortable-deck"
      data-dragging={isDragging}
      // dnd-kit's per-frame position; the only inline style, on the wrapper (not a game card).
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="relative z-[1] rounded-[12px] data-[dragging=true]:z-[1000] data-[dragging=true]:cursor-grabbing data-[dragging=true]:shadow-[0_0_8px_0_rgba(160,160,160,0.3)]"
    >
      <DragHandle
        ref={setActivatorNodeRef}
        dragging={isDragging}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${deck.name}`}
        title="Drag to reorder"
      />
      <DeckPanel
        name={deck.name}
        main={deck.main}
        egg={deck.egg}
        coverCardNumber={deck.coverCardNumber}
        mainSleeveId={deck.mainSleeveId}
        eggSleeveId={deck.eggSleeveId}
        statistics={deck.statistics}
        actionIcon={faPen}
        actionLabel={`Open ${deck.name}`}
        onAction={onOpen}
      />
    </div>
  );
}
