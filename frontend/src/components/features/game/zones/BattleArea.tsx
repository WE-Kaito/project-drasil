import type { CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { resolveGameCard } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { isTamerStack } from '../../../../state/topCardInfo';
import { GlassTile } from '../../../atoms/GlassTile';
import { DropZone } from '../dnd/DropZone';
import { StackView } from './StackView';

/**
 * The one battle area (approved: no slots): stacks auto-arranged left → right (index 0 leftmost)
 * in one row that starts from the centre and spreads outward, standing on the bottom edge. The
 * cell never scrolls (human 2026-12-25, divergence #150; before it scrolled on both axes, human
 * 2026-10-23): when the stacks no longer fit its width the row's cards shrink, and a fan too
 * tall for it tightens its step (`.battle-fit` / `.battle-fit-row`, `game.css`; `--m` = stacks,
 * `--l` = stacks with linked cards, `--t` = stacks with a Tamer on top, which stand against the
 * right edge, experimental, #156). Re-renders only when the stack order or one of these counts
 * changes; each stack subscribes to its own content.
 */
export function BattleArea() {
  const ids = useGameStore(useShallow((s) => s.battleArea.map((x) => x.id)));
  const linked = useGameStore((s) => s.battleArea.filter((x) => x.linked.length > 0).length);
  // Experimental (human 2026-12-25, #156): the tamer stacks' count, for the row's layout (`--t`).
  const tamers = useGameStore((s) => {
    const ctx = s.ctx;
    return ctx
      ? s.battleArea.filter((x) => isTamerStack(x, (id) => resolveGameCard(ctx, id))).length
      : 0;
  });
  return (
    <GlassTile tone="neutral" className="battle-pane h-full min-w-0">
      <DropZone
        target={{ kind: 'battle' }}
        role="region"
        aria-label="Battle area"
        data-testid="battle-area"
        data-menu="battle"
        // compact: the halved row padding lets a turned card's corners reach past the cell, so it
        // does not clip there (human 2026-12-25)
        className="drop-hint battle-fit flex h-full min-h-0 overflow-clip rounded-lg compact:overflow-visible"
      >
        <div
          data-testid="battle-row"
          style={{ '--m': ids.length, '--l': linked, '--t': tamers } as CSSProperties}
          className="battle-fit-row tilt-pad flex size-full min-w-0 flex-nowrap items-end justify-center gap-x-[calc(var(--card-w)*0.3)]"
        >
          {ids.length === 0 && (
            <p className="pointer-events-none m-auto self-center loose-label text-sm text-white/40 nature:text-white/80">
              Battle Area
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
    <GlassTile tone="neutral" className="breeding-pane h-full overflow-visible">
      <DropZone
        target={{ kind: 'breeding' }}
        role="region"
        aria-label="Breeding area"
        data-testid="breeding-area"
        className="drop-hint fan-fit flex h-full min-h-0 min-w-0 flex-col items-center justify-end-safe overflow-visible rounded-lg p-1.5"
      >
        {id && <StackView stackId={id} zone="breedingArea" />}
      </DropZone>
    </GlassTile>
  );
}
