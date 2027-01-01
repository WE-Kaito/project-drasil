import { starterDeckSlug } from '@drasil/shared';
import { faScroll } from '@fortawesome/free-solid-svg-icons';
import { useNavigate } from 'react-router';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { playSfx } from '../../../sound/sfx';
import { LoadingView } from '../../molecules/LoadingView';
import { DECK_TILES, DeckListError } from '../decks/DeckListParts';
import { DeckPanel } from '../decks/DeckPanel';
import { PageBar } from '../shell/PageBar';

function StarterDeckTiles() {
  const starters = useStarterDecks();
  const navigate = useNavigate();
  if (starters.isError) {
    return (
      <DeckListError
        text="Starter decks are unavailable right now."
        onRetry={() => void starters.refetch()}
      />
    );
  }
  if (starters.isPending) return <LoadingView label="Loading decks…" />;
  return (
    <div className={DECK_TILES} data-testid="starter-deck-tiles">
      {starters.data.map((deck) => (
        <DeckPanel
          key={deck.id}
          name={deck.name}
          main={deck.main}
          egg={deck.egg}
          coverCardNumber={deck.coverCardNumber}
          mainSleeveId={deck.mainSleeveId}
          eggSleeveId={deck.eggSleeveId}
          statistics={deck.statistics}
          allowedFormats={deck.allowedFormats}
          action={{
            text: 'SEE',
            label: `See ${deck.name}`,
            icon: faScroll,
            onClick: () => {
              // Legacy deck panel: opening a deck played the draw sound.
              playSfx('draw-card');
              void navigate(`/starter-decks/${starterDeckSlug(deck.id)}`);
            },
          }}
        />
      ))}
    </div>
  );
}

/**
 * `/starter-decks` (human 2027-01-01): every starter deck (`GET /api/decks/starters`) as a
 * read-only tile, in the look of `/decks`. The tiles render from the served statistics, so this
 * page never loads the card list (ADR-034).
 */
export function StarterDecksPage() {
  return (
    <>
      <PageBar title="Starter Decks" />
      <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col gap-4 p-4">
        <StarterDeckTiles />
      </main>
    </>
  );
}
