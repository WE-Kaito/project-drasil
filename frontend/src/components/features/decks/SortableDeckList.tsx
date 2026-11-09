import { moveDeckId, type DeckDto } from '@drasil/shared';
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { useEffect } from 'react';
import { useReorderDecks } from '../../../data/useDeckMutations';
import { SortableDeckPanel } from './SortableDeckPanel';

/** The board's grabbing cursor on the whole page while a tile is dragged (cursors.css). */
const setDragging = (on: boolean) => {
  if (on) document.documentElement.dataset.dragging = 'true';
  else delete document.documentElement.dataset.dragging;
};

/**
 * The own decks on `/decks`, reorderable by dragging the whole tile (ADR-074; human 2026-11-09:
 * no handle). Mouse drags start after 5px of movement (a click does nothing); touch drags after a
 * 250 ms press that moves less than 8px, so a tap and a scroll over the tiles stay a tap and a
 * scroll; the keyboard sensor picks up with Space / Enter on the focused tile, moves with the
 * arrows and drops with Space.
 * A drop that changes the order sends one `PUT /api/decks/order` with the whole list; the cache is
 * updated optimistically and rolled back on error. Rendered inside the page's flex-wrap section, so
 * the panels keep their layout (the context adds no DOM there).
 */
export function SortableDeckList({
  decks,
  onOpen,
}: {
  decks: DeckDto[];
  onOpen: (deck: DeckDto) => void;
}) {
  const reorder = useReorderDecks();
  // Leaving the page mid-drag never leaves the grabbing cursor behind.
  useEffect(() => () => setDragging(false), []);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = decks.map((d) => d.id);
  const nameOf = (id: UniqueIdentifier) => decks.find((d) => d.id === id)?.name ?? String(id);
  const positionOf = (id: UniqueIdentifier) => ids.indexOf(String(id)) + 1;

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${nameOf(active.id)}, position ${positionOf(active.id)} of ${ids.length}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} moved to position ${positionOf(over.id)} of ${ids.length}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} dropped at position ${positionOf(over.id)} of ${ids.length}.`
        : `${nameOf(active.id)} dropped.`,
    onDragCancel: ({ active }) => `Reordering cancelled. ${nameOf(active.id)} returned.`,
  };

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(false);
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    reorder.mutate(moveDeckId(ids, from, to));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={() => setDragging(true)}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(false)}
      accessibility={{ announcements }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        {decks.map((deck) => (
          <SortableDeckPanel key={deck.id} deck={deck} onOpen={() => onOpen(deck)} />
        ))}
      </SortableContext>
    </DndContext>
  );
}
