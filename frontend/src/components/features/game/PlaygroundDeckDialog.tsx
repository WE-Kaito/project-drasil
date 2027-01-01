import { deckHasCustomCards, type DeckDto, type StarterDeckDto } from '@drasil/shared';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { GlassDialog } from '../../atoms/GlassDialog';
import { DECK_TAG, DeckChoiceCard } from '../decks/DeckChoiceCard';
import { deckGlowColor } from '../decks/deckGlowColor';

export interface PlaygroundDeck {
  /** `mine:<id>` / `starter:<id>`. */
  value: string;
  deck: DeckDto | StarterDeckDto;
  /** Legacy ready chip: an incomplete deck cannot be played ("Must be full to play"). */
  playable: boolean;
}

/**
 * "Choose a deck" of `/playground` (human 2027-01-01): my decks and the starter decks as the
 * deck-pick stage's cards (`DeckChoiceCard`). The current deck is lit and gets the focus on
 * opening; an incomplete deck is dimmed, tagged and cannot be chosen. A click reports the deck,
 * the owner closes the dialog. Rendered into the body: as a child of the page bar its touches
 * would count as swipes on the bar.
 */
export function PlaygroundDeckDialog({
  open,
  onClose,
  groups,
  value,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  groups: readonly { label: string; decks: readonly PlaygroundDeck[] }[];
  /** The current deck's `value`. */
  value: string;
  onChoose: (value: string) => void;
}) {
  const titleId = useId();
  const current = useRef<HTMLButtonElement>(null);
  // Runs after the dialog's own effect (children first), i.e. once it is shown; the browser
  // scrolls the focused card into view.
  useEffect(() => {
    if (open) current.current?.focus();
  }, [open]);

  return createPortal(
    <GlassDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      size="xl"
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Choose a deck
        </h2>
      }
    >
      {open && (
        <div data-testid="deck-dialog" className="flex flex-col gap-5 pb-2">
          {groups
            .filter((group) => group.decks.length > 0)
            .map((group, g) => (
              <section
                key={group.label}
                aria-labelledby={`${titleId}-${g}`}
                className="grid grid-cols-[repeat(auto-fill,286px)] justify-center gap-4"
              >
                <h3
                  id={`${titleId}-${g}`}
                  className="col-span-full -mb-1 text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase"
                >
                  {group.label}
                </h3>
                {group.decks.map(({ value: key, deck, playable }) => (
                  <DeckChoiceCard
                    key={key}
                    deckId={key}
                    deck={{
                      name: deck.name,
                      main: deck.main,
                      egg: deck.egg,
                      coverCardNumber: deck.coverCardNumber,
                      mainSleeveId: deck.mainSleeveId,
                      eggSleeveId: deck.eggSleeveId,
                      statistics: deck.statistics,
                    }}
                    color={deckGlowColor(deck.statistics)}
                    label={`Choose ${deck.name}${playable ? '' : ' (incomplete)'}${
                      deckHasCustomCards(deck) ? ', contains custom cards' : ''
                    }`}
                    chosen={key === value}
                    pressed={key === value}
                    dim={!playable}
                    disabled={!playable}
                    onChoose={() => onChoose(key)}
                    corner={
                      playable ? undefined : (
                        <span className={cn(DECK_TAG, 'm-[5px] text-amber-200')}>Incomplete</span>
                      )
                    }
                    buttonRef={key === value ? current : undefined}
                    cardTestId="deck-dialog-card"
                    buttonTestId="deck-dialog-choose"
                  />
                ))}
              </section>
            ))}
        </div>
      )}
    </GlassDialog>,
    document.body,
  );
}
