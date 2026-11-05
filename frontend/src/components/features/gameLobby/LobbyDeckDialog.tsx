import { useId } from 'react';
import { useCards } from '../../../data/useCards';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { LoadingView } from '../../molecules/LoadingView';
import { CardDetailsDialog } from '../cards/CardDetailsDialog';
import { DeckWindow } from '../decks/view/DeckWindow';

export interface LobbyDeckDialogProps {
  /** The deck shown; `null` keeps the dialog closed. */
  deck: { name: string; main: readonly string[]; egg: readonly string[] } | null;
  open: boolean;
  onClose: () => void;
}

/**
 * Game lobby "View deck": the deck editor's deck window (stats bar, sort buttons, stacks) read-only
 * in a glass dialog. The dialog panel is the glass layer, so the window inside drops its blur. The
 * card list loads on first open (cached for the session). A tapped card opens the card details
 * dialog on top, at every width (the lobby has no details column).
 */
export function LobbyDeckDialog({ deck, open, onClose }: LobbyDeckDialogProps) {
  const shown = open && deck !== null;
  const cards = useCards({ enabled: shown });
  const titleId = useId();
  const close = () => {
    cardSelectionStore.setSelected(null);
    onClose();
  };

  return (
    <>
      <GlassDialog
        open={shown}
        onClose={close}
        labelledBy={titleId}
        size="lg"
        tone="dark"
        header={
          <h2 id={titleId} className="truncate pl-2 text-base font-semibold">
            {deck?.name}
          </h2>
        }
      >
        {shown &&
          (cards.isError ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <p role="alert" className="text-sm text-red-200">
                The card list could not be loaded right now.
              </p>
              <GlassButton size="sm" blur={false} onClick={() => void cards.refetch()}>
                Retry
              </GlassButton>
            </div>
          ) : cards.isPending ? (
            <LoadingView fill={false} label="Loading cards…" />
          ) : (
            <DeckWindow
              main={deck.main}
              egg={deck.egg}
              index={cards.data}
              blur={false}
              wrapControls
              className="h-[min(70dvh,640px)]"
            />
          ))}
      </GlassDialog>
      {/* A sibling, not a child: its native dialog events must not reach the deck dialog. */}
      <CardDetailsDialog query="all" cardsEnabled={shown} suppress={!shown} />
    </>
  );
}
