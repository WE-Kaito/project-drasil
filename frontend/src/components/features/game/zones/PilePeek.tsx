import { cn } from '@/lib/utils';
import { showCardBackOnError } from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { GameCard } from '../../../atoms/GameCard';
import { useCardFace } from '../cardFace';
import { usePilePeek, type PeekPile } from '../pilePeek';

/**
 * One peeked top card ("Look at top card", divergence #120): face up, read-only (no draggable, not
 * in the card registry), only on this client. The wrapper carries the board's delegated hooks
 * (`data-uid` / `data-card-id` / `data-visible`: a click selects it for the details, hover feeds
 * them through the bridge; `data-menu`: right-click opens its pile's menu with "Stop looking").
 *
 * Outside compact: a box over the pile's own grid cell (`[grid-area:deck]` / `egg`, one pile cell
 * high, the card centred like the pile's), the card slid up by one card height + 5 px
 * (`pile-peek`, game.css), so it sits right above the pile. Compact: the box is `contents`, the
 * card a flex item of `PilePeekLayer`.
 */
function PeekSlot({ pile }: { pile: PeekPile }) {
  const uid = usePilePeek((s) => s[pile]);
  const card = useGameStore((s) => (uid ? (s[pile].find((c) => c.uid === uid) ?? null) : null));
  const face = useCardFace();
  if (!card) return null;
  const f = face(card);
  return (
    <div
      className={cn(
        'pointer-events-none relative z-20 grid h-[calc(var(--card-h)+0.875rem)] min-h-0 place-items-center self-end compact:contents',
        pile === 'deck' ? '[grid-area:deck]' : '[grid-area:egg]',
      )}
    >
      <div
        data-testid={`${pile}-peek`}
        data-menu={pile}
        data-uid={card.uid}
        data-card-id={card.cardId}
        data-visible="true"
        aria-label={f.name}
        className="pile-peek pointer-events-auto relative shrink-0 cursor-pointer rounded-[5px]"
      >
        <GameCard
          uid={card.uid}
          register={false}
          src={f.src}
          backSrc={f.back}
          faceUp
          alt={`${f.name} ${card.cardId}`}
          onError={showCardBackOnError}
          className="field-card"
        />
      </div>
    </div>
  );
}

/**
 * The own half's peeked deck / egg deck top cards. Outside compact `display: contents` (each card
 * lies in its pile's grid cell, `PeekSlot`). Compact landscape: flat (not in the tilted table
 * plane, so the cards stay readable) in the bottom-left corner of the own battle area — its left
 * edge is `--table-side` + the left column (`--col-w`) + the 4 px gap; the plane turns about the
 * own field's bottom edge (`--pivot-bottom`), so that corner keeps its place on screen — egg deck
 * left of deck, side by side, above the hand arch.
 */
export function PilePeekLayer() {
  return (
    <div
      data-testid="pile-peek-layer"
      className="contents compact:pointer-events-none compact:absolute compact:bottom-[calc(var(--pivot-bottom)+4px)] compact:left-[calc(var(--table-side)+var(--col-w)+8px)] compact:z-40 compact:flex compact:items-end compact:gap-1"
    >
      <PeekSlot pile="eggDeck" />
      <PeekSlot pile="deck" />
    </div>
  );
}
