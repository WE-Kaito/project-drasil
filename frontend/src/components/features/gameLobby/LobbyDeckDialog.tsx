import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { LoadingView } from '../../molecules/LoadingView';
import { WindowCloseButton } from '../../molecules/WindowCloseButton';
import { GlassWindow } from '../../organisms/GlassWindow';
import { CardDetailsDialog } from '../cards/CardDetailsDialog';
import { DeckWindow } from '../decks/view/DeckWindow';

export interface LobbyDeckDialogProps {
  /** The deck shown; `null` keeps the dialog closed. */
  deck: { name: string; main: readonly string[]; egg: readonly string[] } | null;
  open: boolean;
  onClose: () => void;
}

const SIZE = 'h-[min(80dvh,680px)]';

/**
 * Game lobby "View deck": the deck editor's deck window (stats bar, sort buttons, stacks),
 * read-only, as the dialog itself (human 2027-01-01; before: the window inside a dialog panel, a
 * dialog in a dialog by its looks). The window is the one glass layer; its red close button stands
 * right of the sort buttons. The deck's name is the dialog's accessible name. The card list loads
 * on first open (cached for the session). A tapped card opens the card details dialog on top, at
 * every width (the lobby has no details column).
 */
export function LobbyDeckDialog({ deck, open, onClose }: LobbyDeckDialogProps) {
  const shown = open && deck !== null;
  const cards = useCards({ enabled: shown });
  const close = () => {
    cardSelectionStore.setSelected(null);
    onClose();
  };

  return (
    <>
      <GlassDialog open={shown} onClose={close} label={deck?.name} size="lg" bare>
        {shown &&
          (cards.data ? (
            <DeckWindow
              main={deck.main}
              egg={deck.egg}
              index={cards.data}
              wrapControls
              onClose={close}
              className={SIZE}
            />
          ) : (
            // The same window while the card list is not there yet.
            <GlassWindow
              data-testid="deck-window"
              className={SIZE}
              contentClassName="items-center justify-center"
              title={<span className="block truncate px-1 text-sm font-semibold">{deck.name}</span>}
              controls={<WindowCloseButton onClick={close} />}
            >
              {cards.isError ? (
                <div className="flex flex-col items-center gap-3 p-6">
                  <p role="alert" className="text-sm text-red-200">
                    The card list could not be loaded right now.
                  </p>
                  <GlassButton size="sm" blur={false} onClick={() => void cards.refetch()}>
                    Retry
                  </GlassButton>
                </div>
              ) : (
                <LoadingView fill={false} label="Loading cards…" />
              )}
            </GlassWindow>
          ))}
      </GlassDialog>
      {/* A sibling, not a child: its native dialog events must not reach the deck dialog. */}
      <CardDetailsDialog query="all" cardsEnabled={shown} suppress={!shown} />
    </>
  );
}
