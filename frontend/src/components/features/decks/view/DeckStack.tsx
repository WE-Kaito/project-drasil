import type { Stack } from '@drasil/shared';
import { faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassTile } from '../../../atoms/GlassTile';
import { StackCard } from './StackCard';

// Copy i sits 5·i px above the front card and behind it, same x. The fan box has 4px padding plus
// 15px extra on top for three copies; the front card is in flow at the bottom.
const COPY_POSITIONS = [
  'relative z-[4]',
  'absolute top-[14px] left-[4px] z-[3]',
  'absolute top-[9px] left-[4px] z-[2]',
  'absolute top-[4px] left-[4px] z-[1]',
];

/** Editing controls of a stack (deck editor only). */
export interface StackEditing {
  /** The deck rules allow one more copy. */
  canAdd: boolean;
  onAdd: () => void;
  onRemove: () => void;
}

const STEP =
  'flex h-[18px] w-[32px] cursor-pointer items-center justify-center rounded-[4px] text-[11px] text-[ghostwhite] opacity-75 hover:opacity-100 active:scale-95 max-[499px]:w-[20px] disabled:cursor-not-allowed disabled:opacity-50 disabled:grayscale disabled:hover:opacity-50 disabled:active:scale-100';

/**
 * One stack of identical cards: a small glass tile (`GlassTile`, no framer-motion) that frames up
 * to four fanned cards (front card at the bottom edge, up to three copies 5px higher each behind
 * it; copies beyond 4 are not drawn) and the copy count in a glass pill attached flush to the
 * tile's bottom edge (divergence #9). With `editing` the pill holds − / count / + (divergence #20).
 * A stack over the copy limit (`warn`) gets a yellow glow around tile and pill instead of the old
 * yellow count (divergence #20).
 */
export function DeckStack({
  stack,
  warn = false,
  editing,
}: {
  stack: Stack;
  warn?: boolean;
  editing?: StackEditing;
}) {
  const shown = Math.min(stack.count, 4);
  const glow = warn && 'shadow-[0_0_0_1px_rgba(255,207,0,.6),0_0_10px_rgba(255,207,0,.35)]';
  const { name } = stack.card;
  return (
    <div
      data-testid="deck-stack"
      data-card={stack.key}
      data-warn={warn}
      className={cn('flex h-fit shrink-0 snap-start flex-col rounded-lg', glow)}
    >
      <GlassTile data-testid="stack-fan" className="rounded-b-none p-[4px] pt-[19px]">
        {COPY_POSITIONS.slice(0, shown).map((position, i) => (
          <div key={i} data-copy={i} className={position}>
            <StackCard card={stack.card} />
          </div>
        ))}
      </GlassTile>
      <GlassTile
        data-testid="stack-pill"
        className={cn(
          '-mt-px flex h-[27px] items-center justify-center gap-[5px] rounded-t-none rounded-b-lg pb-px text-[18px] text-[ghostwhite] [text-shadow:0_0_2px_black]',
          editing && 'justify-between px-[4px]',
        )}
      >
        {editing && (
          <button
            type="button"
            aria-label={`Remove ${name}`}
            data-sfx="own"
            onClick={editing.onRemove}
            className={cn(STEP, 'bg-[#721b39]')}
          >
            <FontAwesomeIcon icon={faMinus} />
          </button>
        )}
        <span data-testid="stack-count" className="translate-y-[1px]">
          {stack.count}
        </span>
        {editing && (
          <button
            type="button"
            aria-label={`Add ${name}`}
            disabled={!editing.canAdd}
            data-sfx="own"
            onClick={editing.onAdd}
            className={cn(STEP, 'bg-[#1d6c63]')}
          >
            <FontAwesomeIcon icon={faPlus} />
          </button>
        )}
      </GlassTile>
    </div>
  );
}
