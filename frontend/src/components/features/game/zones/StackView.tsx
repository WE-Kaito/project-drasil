import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import {
  isLinkableCard,
  resolveGameCard,
  type BoardStack,
  type CardInstance,
} from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { isTamerStack } from '../../../../state/topCardInfo';
import { catalogCard } from '../cardFace';
import { DropZone } from '../dnd/DropZone';
import type { DragSource } from '../dnd/dropModel';
import { AceLabel } from './AceLabel';
import { BoardCard } from './BoardCard';
import { StackCount, StackCountTab } from './StackCount';
import { StackName } from './StackName';
import { TopBadges } from './TopBadges';

type Zone = 'battleArea' | 'breedingArea';

/** Linkable = a card with a link effect; drives the drop hint of the right-edge zone. */
export function isLinkableSource(source: DragSource): boolean {
  if (source.kind !== 'card') return false;
  return isLinkableCard(catalogCard(source.uid));
}

function StackCard({
  card,
  stack,
  zone,
  tilted,
  under,
  children,
}: {
  card: CardInstance;
  /** At least one card of the stack lies under it. */
  under: boolean;
  /** Top card of a suspended stack. */
  tilted: boolean;
  stack: BoardStack;
  zone: Zone;
  children?: React.ReactNode;
}) {
  // Always a card drag; holding it over its own stack picks up the slice (BoardDnd).
  const source: DragSource = { kind: 'card', uid: card.uid, zone, stackId: stack.id };
  return (
    <BoardCard
      card={card}
      source={source}
      menu="field"
      stackId={stack.id}
      field
      under={under}
      className={cn(
        'stack-card transition-[rotate,scale,filter] duration-200 motion-reduce:transition-none',
        // Legacy: only the top card tilts (30°, brightness .7), never shrinks (#53 rejected): in
        // the breeding area it may paint over the neighbouring cells.
        tilted && 'stack-tilted rotate-[30deg] brightness-70',
      )}
    >
      {children}
    </BoardCard>
  );
}

/**
 * Target highlight on any card of the stack (legacy target pulse, now a short CSS glow). The
 * effect highlight is the border beam on the card itself (`effectBeams.ts`, human 2026-10-26).
 */
function highlightOf(stack: BoardStack | null, highlights: { cardId: string; kind: string }[]) {
  if (!stack || highlights.length === 0) return null;
  const has = (uid: string) =>
    stack.cards.some((c) => c.uid === uid) || stack.linked.some((c) => c.uid === uid);
  return highlights.findLast((h) => h.kind === 'target' && has(h.cardId))?.kind ?? null;
}

/**
 * One stack (battle area or breeding): cards bottom → top fanned upwards (flex column-reverse with
 * negative margins; the top card paints last) at an offset that shrinks only as far as needed so
 * the stack fits its cell (battle area and breeding, `game.css`), linked cards rotated −90°
 * under the main stack so a quarter of their width peeks out right (a third on the compact
 * table; `.linked-col`, human 2026-10-26), badges on the top card, suspension as a 30° turn + brightness .7 of the top card
 * only (legacy). Its three drop zones are separate small components so a drag re-renders only
 * them, and all three are derived from the main stack alone (one card wide from its left edge,
 * as tall as the fan): onto = the main stack, under = its lowest 22 %, link = a strip 0.35 card
 * widths wide centred on its right edge. Linked cards never widen or shift them (human 2026-10-26).
 */
export function StackView({ stackId, zone }: { stackId: string; zone: Zone }) {
  const stack = useGameStore((s) =>
    zone === 'breedingArea'
      ? s.breedingArea?.id === stackId
        ? s.breedingArea
        : null
      : (s.battleArea.find((x) => x.id === stackId) ?? null),
  );
  const info = useGameStore((s) => s.stackInfo[stackId] ?? null);
  const highlight = useGameStore((s) => highlightOf(stack, s.highlights));
  // Experimental (human 2026-12-25, #156): the battle row stands tamer stacks at its right end.
  const tamer = useGameStore((s) => {
    const ctx = s.ctx;
    return !!ctx && isTamerStack(stack, (id) => resolveGameCard(ctx, id));
  });
  if (!stack) return null;
  const n = stack.cards.length;
  return (
    <div
      data-stack-id={stack.id}
      data-testid="board-stack"
      data-count={n}
      data-suspended={stack.suspended}
      data-linked={stack.linked.length > 0}
      data-tamer={tamer || undefined}
      data-highlight={highlight ?? undefined}
      // `--n`: card count, for the fan fit (`game.css`).
      style={{ '--n': Math.max(n, 1) } as CSSProperties}
      className="board-stack relative isolate flex shrink-0 flex-col-reverse items-start data-[linked=true]:pr-(--link-peek)"
    >
      {n === 0 && (
        <div
          aria-label="Empty stack"
          className="h-(--card-h) w-(--card-w) rounded-[5px] border border-dashed border-sky-200/30"
        />
      )}
      {stack.cards.map((card, i) => (
        <StackCard
          key={card.uid}
          card={card}
          stack={stack}
          zone={zone}
          tilted={stack.suspended && i === n - 1}
          under={i > 0}
        >
          {/* the count first and a layer lower: everything on the card paints over it */}
          {i === n - 1 && card.faceUp && <StackName cardId={card.cardId} />}
          {i === n - 1 && <StackCount under={n - 1} />}
          {/* compact: the count hangs under the top card, on the card below it */}
          {i === n - 2 && (
            <StackCountTab
              under={n - 1}
              cardId={stack.cards[n - 1]!.cardId}
              faceUp={stack.cards[n - 1]!.faceUp}
            />
          )}
          {card.faceUp && <AceLabel cardId={card.cardId} />}
          {i === n - 1 && info && <TopBadges info={info} />}
        </StackCard>
      ))}
      {stack.linked.length > 0 && (
        <div className="linked-col">
          {stack.linked.map((card) => (
            <div
              key={card.uid}
              data-testid="linked-card"
              className="linked-slot relative h-(--card-w) w-(--card-h)"
            >
              <BoardCard
                card={card}
                source={{ kind: 'card', uid: card.uid, zone, stackId: stack.id, linked: true }}
                menu="linked"
                stackId={stack.id}
                field
                className="absolute top-1/2 left-1/2 -translate-1/2 -rotate-90"
              />
            </div>
          ))}
        </div>
      )}
      <DropZone
        target={{ kind: 'stack', stackId: stack.id, position: 'top' }}
        data-testid="drop-onto"
        className="drop-hint pointer-events-none absolute inset-y-0 left-0 z-40 w-(--card-w) rounded-md"
      />
      <DropZone
        target={{ kind: 'stack', stackId: stack.id, position: 'bottom' }}
        data-testid="drop-under"
        className="drop-hint pointer-events-none absolute bottom-0 left-0 z-40 h-[calc(var(--card-h)*0.22)] w-(--card-w) rounded-md"
      />
      {zone === 'battleArea' && (
        <DropZone
          target={{ kind: 'link', stackId: stack.id }}
          accepts={isLinkableSource}
          data-testid="drop-link"
          className="drop-hint pointer-events-none absolute inset-y-[10%] left-[calc(var(--card-w)*0.825)] z-40 w-[calc(var(--card-w)*0.35)] rounded-md"
        />
      )}
    </div>
  );
}
