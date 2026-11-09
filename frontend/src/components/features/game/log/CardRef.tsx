import { isHiddenCardId, resolveGameCard, type LogCard, type Seat } from '@drasil/shared';
import { faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { PointerEvent } from 'react';
import { cardPreview } from '../../../../state/cardPreviewStore';
import { cardSelectionStore } from '../../../../state/cardSelectionStore';
import { useGameStore } from '../../../../state/gameStore';

const imageOf = (cardId: string) => {
  const ctx = useGameStore.getState().ctx;
  return ctx ? resolveGameCard(ctx, cardId)?.imgUrl : undefined;
};

const isMouse = (event: PointerEvent) =>
  event.pointerType === 'mouse' || event.pointerType === 'pen';

/**
 * A card named in a log entry. Hover (mouse / pen): the floating preview beside the pointer and
 * the card details show it, like hovering a board card; click / tap: it becomes the selected card
 * of the details (the open details column shows it; otherwise the details dialog opens).
 * Hidden cards (face down for the other seat, ADR-046): their owner sees them like any other,
 * marked "hidden from your opponent" (eye-slash, dashed); the other seat gets plain "❔" with no
 * preview, no details and no card id in the DOM. Spectators (ADR-081) receive hidden cards
 * without identity (`HIDDEN`): "❔" for every seat. All handlers write external stores only.
 */
export function CardRef({ card, viewer }: { card: LogCard; viewer: Seat }) {
  const { cardId, name, hidden } = card;
  if (hidden && (card.owner !== viewer || isHiddenCardId(cardId)))
    return (
      <span
        data-testid="log-card-hidden"
        title="Hidden card"
        className="rounded bg-white/5 px-1 text-white/50"
      >
        ❔<span className="sr-only">Hidden card</span>
      </span>
    );

  const enter = (event: PointerEvent<HTMLButtonElement>) => {
    if (!isMouse(event)) return;
    cardSelectionStore.setHovered(cardId);
    const src = imageOf(cardId);
    if (src) cardPreview.show(src, name, event.clientX, event.clientY);
  };
  const leave = () => {
    if (cardSelectionStore.getSnapshot().hoveredId === cardId) cardSelectionStore.setHovered(null);
    cardPreview.hide();
  };

  return (
    <button
      type="button"
      data-log-card={cardId}
      data-hidden={hidden}
      title={hidden ? 'Hidden from your opponent' : undefined}
      onPointerEnter={enter}
      onPointerMove={(event) => isMouse(event) && cardPreview.move(event.clientX, event.clientY)}
      onPointerLeave={leave}
      onFocus={() => cardSelectionStore.setHovered(cardId)}
      onBlur={leave}
      onClick={() => {
        cardPreview.hide();
        cardSelectionStore.setSelected(cardId);
      }}
      className="cursor-pointer rounded bg-sky-300/10 px-1 font-semibold text-sky-100 underline decoration-sky-300/40 underline-offset-2 outline-none hover:bg-sky-300/25 focus-visible:ring-2 focus-visible:ring-sky-300 data-[hidden=true]:bg-transparent data-[hidden=true]:text-sky-100/75 data-[hidden=true]:outline-1 data-[hidden=true]:outline-sky-300/40 data-[hidden=true]:outline-dashed"
    >
      {hidden && (
        <>
          <FontAwesomeIcon icon={faEyeSlash} className="mr-1 text-[10px] opacity-70" />
          <span className="sr-only">Hidden from your opponent: </span>
        </>
      )}
      {name}
    </button>
  );
}
