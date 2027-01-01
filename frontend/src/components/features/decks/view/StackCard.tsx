import type { Card } from '@drasil/shared';
import { showCardBackOnError } from '../../../../data/sleeves';
import { cardSelectionStore } from '../../../../state/cardSelectionStore';

/**
 * One card image in a deck stack (old DeckbuilderCard, location "deck"). Hover and click write to
 * the selection store from the event handlers only; the card never subscribes. A broken image
 * swaps to the card back in the DOM (no state). Neon select cursor instead of the old `help`
 * (divergence #14). Fixed size per breakpoint, 5:7 (divergence #6):
 * 61×85 up to 390px, 70×98 from 391px, 80×112 from 500px, 90×126 from 768px, 100×140 from 1000px.
 * In the deck editor's three-column layout (from xl, `DeckView` marks itself `data-editor`) it is
 * 110×154, so exactly 7 stacks fill a row of the deck window at its full width (human 2027-01-01).
 */
export function StackCard({ card }: { card: Card }) {
  return (
    <img
      src={card.imgUrl}
      alt={`${card.name} ${card.uniqueCardNumber}`}
      draggable={false}
      onError={showCardBackOnError}
      onMouseEnter={() => cardSelectionStore.setHovered(card.uniqueCardNumber)}
      onMouseLeave={() => cardSelectionStore.setHovered(null)}
      onClick={(event) => {
        event.stopPropagation();
        cardSelectionStore.setSelected(card.uniqueCardNumber);
      }}
      className="block h-[85px] w-[61px] cursor-select rounded-[5px] object-cover drop-shadow-[0_0_1.5px_#004567] transition-all duration-150 ease-out hover:drop-shadow-[0_0_1.5px_ghostwhite] min-[391px]:h-[98px] min-[391px]:w-[70px] min-[500px]:h-[112px] min-[500px]:w-[80px] min-[768px]:h-[126px] min-[768px]:w-[90px] min-[1000px]:h-[140px] min-[1000px]:w-[100px] xl:group-data-[editor=true]/deckview:h-[154px] xl:group-data-[editor=true]/deckview:w-[110px]"
    />
  );
}
