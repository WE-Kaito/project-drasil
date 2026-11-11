import type { DeckDto } from '@drasil/shared';
import { faPen } from '@fortawesome/free-solid-svg-icons';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { DeckPanel } from './DeckPanel';
import { DeckPublishButton } from './DeckTileButtons';

/**
 * An own deck tile that can be reordered (human 2026-11-09, replaces the old ":::" handle): the
 * whole tile is the drag source (pointer, touch after a press, keyboard: focus the tile, Space to
 * pick up, arrows, Space to drop) with the board's grab cursor (`cursor-hand`) and grabbing while
 * dragged; the edit button on the top edge keeps its own cursor and never starts a drag. A click on
 * the tile does nothing (as before: only the button opens the deck). While dragged the tile sits
 * above the others with a soft grey glow (old app's look). The publish toggle (ADR-082) sits in the
 * format column and never starts a drag either.
 */
export function SortableDeckPanel({ deck, onOpen }: { deck: DeckDto; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: deck.id,
  });

  return (
    <div
      ref={setNodeRef}
      data-testid="sortable-deck"
      data-dragging={isDragging}
      {...attributes}
      {...listeners}
      aria-label={`${deck.name}, reorderable`}
      // dnd-kit's per-frame position; the only inline style, on the wrapper (not a game card).
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="relative z-[1] cursor-hand touch-manipulation rounded-[12px] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#57abff] data-[dragging=true]:z-[1000] data-[dragging=true]:cursor-grab-custom data-[dragging=true]:shadow-[0_0_8px_0_rgba(160,160,160,0.3)]"
    >
      <DeckPanel
        name={deck.name}
        main={deck.main}
        egg={deck.egg}
        coverCardNumber={deck.coverCardNumber}
        mainSleeveId={deck.mainSleeveId}
        eggSleeveId={deck.eggSleeveId}
        statistics={deck.statistics}
        allowedFormats={deck.allowedFormats}
        action={{
          placement: 'edge',
          text: 'EDIT',
          label: `Open ${deck.name}`,
          icon: faPen,
          onClick: onOpen,
        }}
        corner={
          <DeckPublishButton id={deck.id} name={deck.name} isPublic={deck.isPublic === true} />
        }
      />
    </div>
  );
}
