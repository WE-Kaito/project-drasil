import { STARTER_DECKS, expandDeck } from '@drasil/shared';
import { faPen, faScroll, faSprout } from '@fortawesome/free-solid-svg-icons';
import { useNavigate, useSearchParams } from 'react-router';
import { useCards } from '../../../data/useCards';
import { useMyDecks } from '../../../data/useMyDecks';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { LoadingView } from '../../molecules/LoadingView';
import { ViewToggle } from '../../molecules/ViewToggle';
import { PageBar } from '../shell/PageBar';
import { DeckPanel } from './DeckPanel';

type View = 'own' | 'starter';

/** Starter decks with their expanded id lists, computed once. */
const STARTERS = STARTER_DECKS.map((deck) => ({
  ...deck,
  mainIds: expandDeck(deck.main),
  eggIds: expandDeck(deck.egg),
}));

function CardsError({ onRetry }: { onRetry: () => void }) {
  return (
    <GlassPanel tone="neutral" className="flex items-center justify-between gap-4 rounded-2xl p-4">
      <p role="alert" className="text-sm text-red-200">
        Card data is unavailable right now.
      </p>
      <GlassButton size="sm" blur={false} onClick={onRetry}>
        Retry
      </GlassButton>
    </GlassPanel>
  );
}

/** `/decks`: own decks (`GET /api/decks`) or the four starter decks; a panel's action opens the deck. */
export function DecksPage() {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'starter' ? 'starter' : 'own';
  const cards = useCards();
  const myDecks = useMyDecks();
  const navigate = useNavigate();
  const own = myDecks.data ?? [];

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
        {cards.isError && <CardsError onRetry={() => void cards.refetch()} />}

        {/* Until the card data has arrived the panels would show unresolved cards: loader instead. */}
        {cards.isPending ? (
          <LoadingView label="Loading cards…" />
        ) : view === 'own' ? (
          own.length > 0 ? (
            <section aria-label="My decks" className="flex flex-wrap justify-center gap-4">
              {own.map((deck) => (
                <DeckPanel
                  key={deck.id}
                  name={deck.name}
                  main={deck.main}
                  egg={deck.egg}
                  coverCardNumber={deck.coverCardNumber}
                  mainSleeveId={deck.mainSleeveId}
                  eggSleeveId={deck.eggSleeveId}
                  cards={cards.data}
                  actionIcon={faPen}
                  actionLabel={`Open ${deck.name}`}
                  onAction={() => void navigate(`/decks/${deck.id}`)}
                />
              ))}
            </section>
          ) : (
            <div className="flex justify-center">
              <GlassPanel
                tone="neutral"
                className="h-[180px] w-[280px] rounded-[12px] text-neutral-300"
              >
                <p className="m-auto">No decks yet</p>
              </GlassPanel>
            </div>
          )
        ) : (
          <section aria-label="Starter decks" className="flex flex-wrap justify-center gap-4">
            {STARTERS.map((deck) => (
              <DeckPanel
                key={deck.id}
                name={deck.name}
                main={deck.mainIds}
                egg={deck.eggIds}
                coverCardNumber={deck.coverCardNumber}
                mainSleeveId={deck.mainSleeveId}
                eggSleeveId={deck.eggSleeveId}
                cards={cards.data}
                actionIcon={faScroll}
                actionLabel={`Use ${deck.name}`}
                onAction={() => void navigate(`/decks/${deck.id}`)}
              />
            ))}
          </section>
        )}
      </main>
    </>
  );
}
