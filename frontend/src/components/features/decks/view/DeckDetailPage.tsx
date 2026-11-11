import { isStarterDeckId } from '@drasil/shared';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useCards } from '../../../../data/useCards';
import { useDeck } from '../../../../data/useDeck';
import { useMe } from '../../../../data/useMe';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassPanel } from '../../../atoms/GlassPanel';
import { LoadingView } from '../../../molecules/LoadingView';
import { PageBar } from '../../shell/PageBar';
import { DeckEditor } from '../editor/DeckEditor';
import { DeckIoButton } from '../io/DeckIoButton';
import { DeckView } from './DeckView';

function Notice({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col items-center p-4">
      <GlassPanel tone="neutral" className="w-fit rounded-2xl">
        <div className="flex flex-col items-center gap-3 p-6">{children}</div>
      </GlassPanel>
    </main>
  );
}

// Every branch renders `<PageBar>` as the first child of its fragment, so React keeps the bar
// (and its title decode) mounted while the page moves from loading to the deck.

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice>
      <p role="alert" className="text-sm text-red-200">
        The deck could not be loaded right now.
      </p>
      <GlassButton size="sm" blur={false} onClick={onRetry}>
        Retry
      </GlassButton>
    </Notice>
  );
}

function Loading() {
  return (
    <main className="flex flex-1 flex-col">
      <LoadingView label="Loading deck…" />
    </main>
  );
}

/** `/decks/new`: the editor on an empty deck (or the stored draft). */
function NewDeckPage() {
  const cards = useCards();
  if (cards.isError || cards.isPending) {
    return (
      <>
        <PageBar title="New Deck" to="/decks" />
        {cards.isError ? <LoadFailed onRetry={() => void cards.refetch()} /> : <Loading />}
      </>
    );
  }
  return <DeckEditor mode="new" index={cards.data} />;
}

/**
 * `/decks/:id`: starter ids come from code, other ids from `GET /api/decks/:id`; unknown ids and
 * other users' unpublished (or blocked) decks are "not found". Own decks open in the editor,
 * starter decks and other users' published decks (ADR-082) view-only, with the import / add path.
 * Back: a foreign deck returns to Browse, any other to My Decks (the starter decks live there now).
 */
function ExistingDeckPage({ id }: { id: string }) {
  const starter = isStarterDeckId(id);
  const result = useDeck(id);
  const cards = useCards();
  const { data: me } = useMe();
  const foreign =
    !starter && result.status === 'ok' && !!me && !me.banned && result.deck.ownerId !== me.id;
  const back = foreign ? '/decks?view=browse' : '/decks';

  if (result.status === 'notFound') {
    return (
      <>
        <PageBar title="Deck" to={back} />
        <Notice>
          <p role="alert" className="text-lg">
            Deck not found
          </p>
          <Link to={back} className="text-sm text-sky-200 underline underline-offset-4">
            Back to decks
          </Link>
        </Notice>
      </>
    );
  }

  if (result.status === 'error' || cards.isError) {
    const retry = result.status === 'error' ? result.retry : () => void cards.refetch();
    return (
      <>
        <PageBar title="Deck" to={back} />
        <LoadFailed onRetry={retry} />
      </>
    );
  }

  if (result.status === 'loading' || cards.isPending) {
    return (
      <>
        <PageBar title={result.status === 'ok' ? result.deck.name : 'Deck'} to={back} />
        <Loading />
      </>
    );
  }

  const { deck } = result;
  const editable = !starter && !!me && !me.banned && deck.ownerId === me.id;
  if (editable) return <DeckEditor mode="edit" deck={deck} index={cards.data} />;
  return (
    <>
      <PageBar title={deck.name} to={back}>
        <DeckIoButton mode="view" deck={deck} index={cards.data} />
      </PageBar>
      <DeckView
        main={deck.main}
        egg={deck.egg}
        index={cards.data}
        allowedFormats={deck.allowedFormats}
      />
    </>
  );
}

/** `/decks/new` (no id) and `/decks/:id`. */
export function DeckDetailPage() {
  const { id } = useParams();
  if (id === undefined) return <NewDeckPage />;
  return <ExistingDeckPage key={id} id={id} />;
}
