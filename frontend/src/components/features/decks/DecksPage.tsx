import { faGlobe, faPen } from '@fortawesome/free-solid-svg-icons';
import { useNavigate, useSearchParams } from 'react-router';
import { clearDraft } from '../../../data/deckDraft';
import { useDeckQuota } from '../../../data/useDeckQuota';
import { useMyDecks } from '../../../data/useMyDecks';
import { LoadingView } from '../../molecules/LoadingView';
import { SegmentedSwitch } from '../../molecules/SegmentedSwitch';
import { PageBar } from '../shell/PageBar';
import { BrowseDecksView } from './browse/BrowseDecksView';
import { DECK_TILES, DeckListError } from './DeckListParts';
import { NewDeckTile } from './NewDeckTile';
import { SortableDeckList } from './SortableDeckList';
import { playSfx } from '../../../sound/sfx';

type View = 'own' | 'browse';

/** The own decks (sortable, ADR-074) and the new-deck tile. */
function MyDecksSection() {
  const myDecks = useMyDecks();
  const quota = useDeckQuota();
  const navigate = useNavigate();
  if (myDecks.isError) {
    return (
      <DeckListError
        text="Your decks are unavailable right now."
        onRetry={() => void myDecks.refetch()}
      />
    );
  }
  if (myDecks.isPending) return <LoadingView label="Loading decks…" />;
  return (
    <div className={DECK_TILES} data-testid="my-deck-tiles">
      <SortableDeckList
        decks={myDecks.data}
        onOpen={(deck) => {
          // Legacy deck panel: opening a deck played the draw sound.
          playSfx('draw-card');
          void navigate(`/decks/${deck.id}`);
        }}
      />
      <NewDeckTile
        quota={quota.data}
        onClick={() => {
          // The plus tile starts an empty deck (human 2026-12-25): the stored draft is dropped.
          clearDraft();
          void navigate('/decks/new');
        }}
      />
    </div>
  );
}

/**
 * `/decks` (human 2026-11-11): "My Decks" — the own decks (in the user's order, reorderable by
 * dragging the tile — ADR-074 — with the publish toggle, plus the new-deck tile) — or "Browse"
 * (`?view=browse`, ADR-082): the published decks of every user. The starter decks have their own
 * page, `/starter-decks` (human 2027-01-01). Panels render from the stored statistics, so this page
 * never loads the card list (ADR-034). The old `?view=starter` shows My Decks.
 */
export function DecksPage() {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'browse' ? 'browse' : 'own';

  return (
    <>
      <PageBar title="Decks">
        <SegmentedSwitch
          checked={view === 'browse'}
          onCheckedChange={(browse) => setParams({ view: browse ? 'browse' : 'own' })}
          offLabel="My Decks"
          onLabel="Browse"
          offIcon={faPen}
          onIcon={faGlobe}
          compact
        />
      </PageBar>
      <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col gap-4 p-4">
        {view === 'own' ? (
          <section aria-label="My decks" className="flex flex-1 flex-col">
            <MyDecksSection />
          </section>
        ) : (
          <BrowseDecksView
            onError={(retry) => (
              <DeckListError text="Published decks are unavailable right now." onRetry={retry} />
            )}
          />
        )}
      </main>
    </>
  );
}
