import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../../../state/gameStore';
import { GlassTile } from '../../../atoms/GlassTile';
import { DropZone } from '../dnd/DropZone';
import { StackView } from './StackView';

/**
 * The one battle area (approved: no slots): stacks auto-arranged left → right (index 0 leftmost)
 * in one row that starts from the centre and spreads outward. The cell scrolls on both axes
 * (human 2026-10-23): the row (`battle-row`) is at least as big as the cell and grows with its
 * content — wider than the cell for many stacks (scrolls from the left, snap), taller for long
 * fans. The cell is a `column-reverse` flex box, so its scroll origin is the bottom: the stacks
 * stay anchored to the bottom edge and a growing fan extends upward into scrollable space.
 * Re-renders only when the stack order changes; each stack subscribes to its own content.
 */
export function BattleArea() {
  const ids = useGameStore(useShallow((s) => s.battleArea.map((x) => x.id)));
  return (
    <GlassTile tone="neutral" className="h-full min-w-0">
      <DropZone
        target={{ kind: 'battle' }}
        role="region"
        aria-label="Battle area"
        data-testid="battle-area"
        data-menu="battle"
        className="drop-hint battle-scroll flex h-full min-h-0 snap-x flex-col-reverse overflow-auto overscroll-contain rounded-lg"
      >
        <div
          data-testid="battle-row"
          className="tilt-pad hand-clear flex w-max min-w-full shrink-0 grow flex-nowrap items-end justify-center gap-x-[calc(var(--card-w)*0.3)] self-start"
        >
          {ids.length === 0 && (
            <p className="pointer-events-none m-auto self-center text-sm text-white/40">
              Drag cards here
            </p>
          )}
          {ids.map((id) => (
            <StackView key={id} stackId={id} zone="battleArea" />
          ))}
        </div>
      </DropZone>
    </GlassTile>
  );
}

/** Legacy BreedingArea: one stack or empty; a drop goes onto the breeding stack. */
export function BreedingArea() {
  const id = useGameStore((s) => s.breedingArea?.id ?? null);
  return (
    <GlassTile tone="neutral" className="h-full overflow-visible">
      <DropZone
        target={{ kind: 'breeding' }}
        role="region"
        aria-label="Breeding area"
        data-testid="breeding-area"
        className="drop-hint fan-fit flex h-full min-h-0 min-w-0 flex-col items-center justify-end-safe overflow-visible rounded-lg p-1.5"
      >
        {id ? (
          <StackView stackId={id} zone="breedingArea" />
        ) : (
          <span className="pointer-events-none my-auto text-xs text-white/40">Breeding</span>
        )}
      </DropZone>
    </GlassTile>
  );
}
