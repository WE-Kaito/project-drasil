import type { CardInstance } from '@drasil/shared';
import { useId, useState, type MouseEvent } from 'react';
import { showCardBackOnError } from '../../../../data/sleeves';
import { cardSelectionStore } from '../../../../state/cardSelectionStore';
import { GameCard } from '../../../atoms/GameCard';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useBoardDialogHost } from '../boardDialogHost';
import { GlassMenu, type GlassMenuEntry } from '../../../atoms/GlassMenu';
import { useCardFace } from '../cardFace';

export interface CardListDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  cards: readonly CardInstance[];
  /** Show every card face up (owner's view of trash / security / stack). */
  faceUp?: boolean;
  entriesFor: (card: CardInstance) => GlassMenuEntry[];
  testId?: string;
}

/**
 * Modal list of a zone's cards (legacy CardDialog / StackDialog / opened security). A click on a
 * card opens its menu inside the dialog (the menu portals into the `<dialog>` top layer).
 */
export function CardListDialog({
  open,
  onClose,
  title,
  cards,
  faceUp = true,
  entriesFor,
  testId,
}: CardListDialogProps) {
  const face = useCardFace();
  const titleId = useId();
  const host = useBoardDialogHost();
  const [menu, setMenu] = useState<{
    card: CardInstance;
    x: number;
    y: number;
    root: HTMLElement | null;
  } | null>(null);
  const openMenu = (card: CardInstance, event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    cardSelectionStore.setHovered(card.cardId);
    setMenu({
      card,
      x: event.clientX,
      y: event.clientY,
      root: event.currentTarget.closest('dialog'),
    });
  };
  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={() => {
        setMenu(null);
        onClose();
      }}
      labelledBy={titleId}
      size="lg"
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          {title} <span className="text-white/60">({cards.length})</span>
        </h2>
      }
    >
      <ul
        data-testid={testId}
        className="flex flex-wrap justify-center gap-2 py-1 [--card-h:112px] [--card-w:80px]"
      >
        {cards.map((card) => {
          const f = face(card);
          const shown = faceUp || card.faceUp;
          return (
            <li key={card.uid}>
              <button
                type="button"
                aria-label={shown ? f.name : 'Face-down card'}
                className="cursor-pointer rounded-[5px]"
                onClick={(e) => openMenu(card, e)}
                onContextMenu={(e) => openMenu(card, e)}
              >
                <GameCard
                  uid={card.uid}
                  register={false}
                  src={f.src}
                  backSrc={f.back}
                  faceUp={shown}
                  alt={shown ? f.name : 'Card back'}
                  onError={showCardBackOnError}
                />
              </button>
            </li>
          );
        })}
      </ul>
      {menu && (
        <GlassMenu
          open
          x={menu.x}
          y={menu.y}
          root={menu.root}
          label="Card actions"
          scope="board"
          onClose={() => setMenu(null)}
          entries={entriesFor(menu.card)}
        />
      )}
    </GlassDialog>
  );
}
