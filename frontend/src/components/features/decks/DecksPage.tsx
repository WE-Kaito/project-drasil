import { faPen, faScroll, faSprout } from '@fortawesome/free-solid-svg-icons';
import { useNavigate, useSearchParams } from 'react-router';
import { useDeckQuota } from '../../../data/useDeckQuota';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { LoadingView } from '../../molecules/LoadingView';
import { ViewToggle } from '../../molecules/ViewToggle';
import { PageBar } from '../shell/PageBar';
import { DeckPanel } from './DeckPanel';
import { NewDeckTile } from './NewDeckTile';
import { playSfx } from '../../../sound/sfx';

type View = 'own' | 'starter';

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

/**
 * `/decks`: own decks (`GET /api/decks`) plus the new-deck tile, or the four starter decks
 * (`GET /api/decks/starters`); a panel's action opens the deck. Panels render from the stored
 * statistics, so this page never loads the card list (ADR-034).
 */
export function DecksPage() {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'starter' ? 'starter' : 'own';
  const myDecks = useMyDecks();
  const starters = useStarterDecks();
  const quota = useDeckQuota();
  const navigate = useNavigate();
  const query = view === 'own' ? myDecks : starters;

  return (
    <>
      <PageBar title="Decks">
        <ViewToggle
          checked={view === 'starter'}
          onCheckedChange={(starter) => setParams({ view: starter ? 'starter' : 'own' })}
          offLabel="My decks"
          onLabel="Starter decks"
          offIcon={faPen}
          onIcon={faSprout}
          compact
          blur={false}
        />
      </PageBar>
      <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col gap-4 p-4">
        {query.isError ? (
          <LoadError
            text={
              view === 'own'
                ? 'Your decks are unavailable right now.'
                : 'Starter decks are unavailable right now.'
            }
            onRetry={() => void query.refetch()}
          />
        ) : query.isPending ? (
          <LoadingView label="Loading decks…" />
        ) : view === 'own' ? (
          <section aria-label="My decks" className="flex flex-wrap justify-center gap-4">
            {myDecks.data?.map((deck) => (
              <DeckPanel
                key={deck.id}
                name={deck.name}
                main={deck.main}
                egg={deck.egg}
                coverCardNumber={deck.coverCardNumber}
                mainSleeveId={deck.mainSleeveId}
                eggSleeveId={deck.eggSleeveId}
                statistics={deck.statistics}
                actionIcon={faPen}
                actionLabel={`Open ${deck.name}`}
                onAction={() => {
                  // Legacy deck panel: opening a deck played the draw sound.
                  playSfx('draw-card');
                  void navigate(`/decks/${deck.id}`);
                }}
              />
            ))}
            <NewDeckTile quota={quota.data} onClick={() => void navigate('/decks/new')} />
          </section>
        ) : (
          <section aria-label="Starter decks" className="flex flex-wrap justify-center gap-4">
            {starters.data?.map((deck) => (
              <DeckPanel
                key={deck.id}
                name={deck.name}
                main={deck.main}
                egg={deck.egg}
                coverCardNumber={deck.coverCardNumber}
                mainSleeveId={deck.mainSleeveId}
                eggSleeveId={deck.eggSleeveId}
                statistics={deck.statistics}
                actionIcon={faScroll}
                actionLabel={`Use ${deck.name}`}
                onAction={() => {
                  // Legacy deck panel: opening a deck played the draw sound.
                  playSfx('draw-card');
                  void navigate(`/decks/${deck.id}`);
                }}
              />
            ))}
          </section>
        )}
      </main>
    </>
  );
}
