import type { Card } from '@drasil/shared';
import { fa1, faCircleMinus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { MouseEvent, SyntheticEvent } from 'react';
import { CARD_BACK_URL } from '../../../../data/sleeves';
import { cardSelectionStore } from '../../../../state/cardSelectionStore';

/** Unique card number of the result under the event target, if any. */
const cardIdOf = (event: { target: EventTarget }) =>
  (event.target as Element).closest<HTMLElement>('[data-card]')?.dataset.card ?? null;

/**
 * Broken image (old FetchCard): an alt art disappears, a base art shows the card back. DOM only,
 * no state.
 */
function onImageError(event: SyntheticEvent<HTMLImageElement>) {
  const img = event.currentTarget;
  const tile = img.closest<HTMLElement>('[data-card]');
  if (tile?.dataset.alt === 'true') tile.hidden = true;
  else if (!img.src.endsWith(CARD_BACK_URL)) img.src = CARD_BACK_URL;
}

// MUI's default `warning` / `error` palette colours of the old badges.
const badgeColor = (card: Card) =>
  card.color.includes('Red') ? 'text-[#ed6c02]' : 'text-[#d32f2f]';

/**
 * Result grid (old FetchedCards / FetchCard): one delegated listener set on the grid. Hover writes
 * the hovered card to the selection store, left click adds the card to the deck, right click pins
 * it in the details (the context menu is suppressed in the whole grid). Each tile skips rendering
 * off-screen (`content-visibility: auto`). Below md one row, scrolled horizontally. Badges: "Restricted to 1" and "Banned"/"Unreleased".
 * The old place-card sound (played even for rejected clicks) is deferred with the sound feature.
 */
export function SearchResults({
  cards,
  byId,
  onAdd,
}: {
  cards: readonly Card[];
  byId: ReadonlyMap<string, Card>;
  onAdd: (card: Card) => void;
}) {
  const handle = (event: MouseEvent, action: (card: Card) => void) => {
    const id = cardIdOf(event);
    const card = id === null ? undefined : byId.get(id);
    if (card) action(card);
  };

  return (
    <div
      data-testid="search-results"
      onMouseOver={(event) => cardSelectionStore.setHovered(cardIdOf(event))}
      onMouseLeave={() => cardSelectionStore.setHovered(null)}
      onClick={(event) => handle(event, onAdd)}
      onContextMenu={(event) => {
        event.preventDefault();
        handle(event, (card) => cardSelectionStore.setSelected(card.uniqueCardNumber));
      }}
      className="deck-stacks-scroll flex min-h-0 flex-1 flex-row flex-wrap place-content-start gap-4 overflow-x-hidden overflow-y-auto pt-2 pr-0 pb-[10px] pl-3 max-md:snap-x max-md:flex-nowrap max-md:overflow-x-auto max-md:overflow-y-hidden max-md:overscroll-x-contain max-md:pr-3"
    >
      {cards.map((card) => (
        <div
          key={card.uniqueCardNumber}
          data-card={card.uniqueCardNumber}
          data-alt={card.cardNumber !== card.uniqueCardNumber}
          className="relative h-fit shrink-0 snap-start [contain-intrinsic-size:auto_126px] [content-visibility:auto]"
        >
          <img
            src={card.imgUrl}
            alt={`${card.name} ${card.uniqueCardNumber}`}
            draggable={false}
            loading="lazy"
            onError={onImageError}
            className="block w-[90px] cursor-select rounded-[5px] drop-shadow-[0_0_1.5px_#004567] transition-all duration-150 ease-out hover:drop-shadow-[0_0_1.5px_ghostwhite] max-[390px]:w-[61px] min-[768px]:w-[95px] min-[1000px]:w-[105px]"
          />
          {card.restrictions?.english === 'Restricted to 1' && (
            <span
              aria-label="Restricted to 1"
              role="img"
              className={`pointer-events-none absolute right-[3px] bottom-[8px] flex size-[30px] items-center justify-center rounded-[5px] bg-[rgba(8,8,8,0.5)] text-[20px] ${badgeColor(card)}`}
            >
              <FontAwesomeIcon icon={fa1} />
            </span>
          )}
          {['Banned', 'Unreleased'].includes(card.restrictions?.english ?? '') && (
            <span
              aria-label={card.restrictions!.english}
              role="img"
              className={`pointer-events-none absolute right-[5px] bottom-[8px] text-[28px] ${badgeColor(card)}`}
            >
              <FontAwesomeIcon icon={faCircleMinus} />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
