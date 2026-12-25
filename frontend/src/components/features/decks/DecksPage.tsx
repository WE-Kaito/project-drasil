import { faGlobe, faPen, faScroll } from '@fortawesome/free-solid-svg-icons';
import { useNavigate, useSearchParams } from 'react-router';
import { clearDraft } from '../../../data/deckDraft';
import { useDeckQuota } from '../../../data/useDeckQuota';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { LoadingView } from '../../molecules/LoadingView';
import { SegmentedSwitch } from '../../molecules/SegmentedSwitch';
import { PageBar } from '../shell/PageBar';
import { BrowseDecksView } from './browse/BrowseDecksView';
import { DeckPanel } from './DeckPanel';
import { OwnDecksSlider } from './OwnDecksSlider';
import { NewDeckTile } from './NewDeckTile';
import { SortableDeckList } from './SortableDeckList';
import { playSfx } from '../../../sound/sfx';

type View = 'own' | 'browse';

function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <GlassPanel tone="neutral" className="flex items-center justify-between gap-4 rounded-2xl p-4">
      <p role="alert" className="text-sm text-red-200">
        {text}
      </p>
      <GlassButton size="sm" blur={false} onClick={onRetry}>
        Retry
      </GlassButton>
    </GlassPanel>
  );
}

const TILES = 'flex flex-wrap justify-center gap-4';

/** The own decks (sortable, ADR-074) and the new-deck tile. */
function MyDecksSection() {
  const myDecks = useMyDecks();
  const quota = useDeckQuota();
  const navigate = useNavigate();
  if (myDecks.isError) {
    return (
      <LoadError
        text="Your decks are unavailable right now."
        onRetry={() => void myDecks.refetch()}
      />
    );
  }
  if (myDecks.isPending) return <LoadingView label="Loading decks…" />;
  return (
    <div className={TILES} data-testid="my-deck-tiles">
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

/** The starter decks (`GET /api/decks/starters`), read-only. */
function StarterDecksSection() {
  const starters = useStarterDecks();
  const navigate = useNavigate();
  if (starters.isError) {
    return (
      <LoadError
        text="Starter decks are unavailable right now."
        onRetry={() => void starters.refetch()}
      />
    );
  }
  if (starters.isPending) return <LoadingView label="Loading decks…" />;
  return (
    <div className={TILES}>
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
              void navigate(`/decks/${deck.id}`);
            },
          }}
        />
      ))}
    </div>
  );
}

/**
 * `/decks` (human 2026-11-11): "My Decks" — the own decks (in the user's order, reorderable by
 * dragging the tile — ADR-074 — with the publish toggle, plus the new-deck tile) with the starter
 * decks one slide to the right (`OwnDecksSlider`: slim side handle, swipe on mobile; My Decks by
 * default, not persisted) — or "Browse" (`?view=browse`, ADR-082): the published decks of every user. Panels
 * render from the stored statistics, so this page never loads the card list (ADR-034). The old
 * `?view=starter` shows My Decks.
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
          <OwnDecksSlider mine={<MyDecksSection />} starters={<StarterDecksSection />} />
        ) : (
          <BrowseDecksView
            onError={(retry) => (
              <LoadError text="Published decks are unavailable right now." onRetry={retry} />
            )}
          />
        )}
      </main>
    </>
  );
}
