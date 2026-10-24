import { deckReadiness, type DeckStatistics } from '@drasil/shared';
import { faPen, faPlay, faSprout } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { useCards } from '../../../data/useCards';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassPanel } from '../../atoms/GlassPanel';
import { LoadingView } from '../../molecules/LoadingView';
import { ViewToggle } from '../../molecules/ViewToggle';
import { DeckPanel } from '../decks/DeckPanel';
import { useGameRelay, type SessionDeck } from './useGameRelay';

interface PlayableDeck extends SessionDeck {
  id: string;
  coverCardNumber: string | null;
  statistics: DeckStatistics;
}

/**
 * Training start: pick one of your decks or a starter deck (the decks page's panels), the board
 * starts with it. Incomplete decks cannot start (legacy ready chip: "Must be full to play").
 */
export function StartScreen() {
  const [starter, setStarter] = useState(false);
  const myDecks = useMyDecks();
  const starters = useStarterDecks();
  const cards = useCards();
  const { startGame } = useGameRelay();
  const query = starter ? starters : myDecks;

  if (cards.isError)
    return (
      <p role="alert" className="text-center text-red-200">
        Card data is unavailable right now.
      </p>
    );
  if (cards.isPending || query.isPending) return <LoadingView label="Loading decks…" />;

  const decks: PlayableDeck[] = (query.data ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    main: d.main,
    egg: d.egg,
    mainSleeveId: d.mainSleeveId,
    eggSleeveId: d.eggSleeveId,
    coverCardNumber: d.coverCardNumber,
    statistics: d.statistics,
  }));

  return (
    <section aria-label="Choose a deck" className="flex flex-col items-center gap-4">
      <GlassPanel
        tone="neutral"
        glare={false}
        blur={false}
        className="flex items-center gap-3 rounded-full px-3 py-1.5"
      >
        <span className="text-sm text-white/75">Choose a deck</span>
        <ViewToggle
          checked={starter}
          onCheckedChange={setStarter}
          offLabel="My decks"
          onLabel="Starter decks"
          offIcon={faPen}
          onIcon={faSprout}
          compact
          blur={false}
        />
      </GlassPanel>
      {query.isError ? (
        <p role="alert" className="text-red-200">
          Decks are unavailable right now.
        </p>
      ) : decks.length === 0 ? (
        <p className="text-white/60">No decks yet. Try a starter deck.</p>
      ) : (
        <div className="flex flex-wrap justify-center gap-4">
          {decks.map((deck) => {
            const playable = deckReadiness(deck.main, deck.egg) !== 'incomplete';
            return (
              <DeckPanel
                key={deck.id}
                name={deck.name}
                main={deck.main}
                egg={deck.egg}
                coverCardNumber={deck.coverCardNumber}
                mainSleeveId={deck.mainSleeveId}
                eggSleeveId={deck.eggSleeveId}
                statistics={deck.statistics}
                actionIcon={faPlay}
                actionLabel={playable ? `Play ${deck.name}` : `${deck.name} is incomplete`}
                onAction={() => playable && cards.data && startGame(deck, cards.data)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
