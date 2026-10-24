import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { registerCardRef } from '../../state/cardRegistry';
import { hoverStore } from '../../state/hoverStore';

export type GameCardProps = Omit<ComponentProps<'img'>, 'src' | 'ref'> & {
  /** Card instance uid: registry key and hover id. */
  uid: string;
  /** Face image. */
  src: string;
  /** Sleeve shown while face down. */
  backSrc: string;
  faceUp: boolean;
  selected?: boolean;
  /** Single-pile cards only; stacks rotate their wrapper instead. */
  suspended?: boolean;
  /** `false` for clones (drag overlay, dialogs): they must not take over the board card's registry entry. */
  register?: boolean;
};

// Dev-only render counter for the perf gate (zero Card commits on hover / indicators).
const renderCounts = new Map<string, number>();

/**
 * One card image on the board. Dumb: no store hooks, no game knowledge; every native prop spreads
 * onto the `<img>`. It registers its element in `cardRegistry` (indicators read positions from it)
 * and reports hover to `hoverStore` from the event handlers; the hover look is CSS only. Size comes
 * from the board's `--card-w` / `--card-h` tokens; state is exposed as `data-*` attributes.
 */
export function GameCard({
  uid,
  src,
  backSrc,
  faceUp,
  selected = false,
  suspended,
  register = true,
  className,
  onPointerEnter,
  onPointerLeave,
  ...props
}: GameCardProps) {
  let renders: number | undefined;
  if (import.meta.env.DEV && register) {
    renders = (renderCounts.get(uid) ?? 0) + 1;
    renderCounts.set(uid, renders);
  }
  return (
    <img
      ref={register ? registerCardRef(uid) : undefined}
      src={faceUp ? src : backSrc}
      draggable={false}
      data-card-uid={register ? uid : undefined}
      data-face-up={faceUp}
      data-selected={selected}
      data-suspended={suspended}
      data-render-count={renders}
      onPointerEnter={(event) => {
        hoverStore.setHovered(uid);
        onPointerEnter?.(event);
      }}
      onPointerLeave={(event) => {
        if (hoverStore.getSnapshot().hoveredId === uid) hoverStore.setHovered(null);
        onPointerLeave?.(event);
      }}
      className={cn(
        'block h-(--card-h) w-(--card-w) max-w-none rounded-[5px] object-cover select-none',
        'drop-shadow-[0_0_1.5px_#004567] [-webkit-touch-callout:none]',
        'outline-offset-1 hover:outline-2 hover:outline-sky-300/80',
        'data-[selected=true]:outline-2 data-[selected=true]:outline-amber-300',
        'data-[suspended=true]:rotate-[30deg] data-[suspended=true]:brightness-75',
        className,
      )}
      {...props}
    />
  );
}
